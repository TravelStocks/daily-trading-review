/* NAV inputs must come from a cash-flow-adjusted, after-fee unit ledger. */
(function (host) {
  'use strict';
  const POLICY = 'nav-hwm-v2';
  const text = value => typeof value === 'string' ? value.trim() : '';
  const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') &&
    Number.isFinite(Date.parse(value)) && new Date(value + 'T00:00:00Z').toISOString().slice(0,10) === value;
  const weekOf = value => {
    if (!validDate(value)) return '';
    const date = new Date(value + 'T00:00:00Z');
    date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
    return date.toISOString().slice(0,10);
  };
  const decimal = value => {
    if (!/^\d{1,12}(?:\.\d{1,12})?$/.test(text(value))) return null;
    const [a,b=''] = text(value).split('.');
    const n = BigInt(a) * 1000000000000n + BigInt(b.padEnd(12,'0'));
    return n > 0n ? n : null;
  };
  const percent = value => {
    const s = text(value).replace(/%$/, '');
    return /^(?:\d{1,3})(?:\.\d{1,2})?$/.test(s) && Number(s) <= 100 ? Math.round(Number(s)*100) : null;
  };
  const stockKey = row => text(row?.stock).match(/(?:^|[^\d])(\d{6})(?!\d)/)?.[1] || text(row?.stock).replace(/\s/g,'');
  const signature = row => JSON.stringify([stockKey(row),text(row?.theme),text(row?.mode)]);
  const validRecord = (r,week) => r && validDate(r.date) && weekOf(r.date) === week &&
    decimal(r.openingNav) && decimal(r.peakNav) && decimal(r.currentNav) && text(r.basis) &&
    decimal(r.peakNav) >= decimal(r.openingNav) && decimal(r.peakNav) >= decimal(r.currentNav);
  const validWeek = (value,week) => value && value.policy === POLICY && value.week === week &&
    Array.isArray(value.records) && value.records.every(r => validRecord(r,week));
  const hit = r => decimal(r.currentNav) * 100n <= decimal(r.peakNav) * 95n;
  const historyRecord = s => {
    if(s.historyTriggerStatus!=='hit')return null;
    if(s.navAsOf!==s.targetDate || !text(s.navBasis) || ['navStatus','cashflowStatus','feeStatus','weekHistoryStatus'].some(k=>s[k]!=='verified'))return null;
    const r={date:s.navTriggeredOn,openingNav:s.openingNav,peakNav:s.historyPeakNav,currentNav:s.historyLowNav,basis:s.historyTriggerBasis};
    return validRecord(r,weekOf(s.targetDate)) && r.date<=s.targetDate && hit(r)?r:null;
  };
  const numberString = n => { const s=String(n).padStart(13,'0'); return (s.slice(0,-12)+'.'+s.slice(-12)).replace(/\.?0+$/,''); };
  const navCandidate = (s, records=[]) => {
    const week=weekOf(s.targetDate), a=decimal(s.openingNav), p=decimal(s.peakNav), n=decimal(s.currentNav);
    if (!week || s.navAsOf !== s.targetDate || !a || !p || !n || p<a || p<n) return null;
    if (['navStatus','cashflowStatus','feeStatus','weekHistoryStatus'].some(k=>s[k]!=='verified') || !text(s.navBasis)) return null;
    if(s.historyTriggerStatus!=='clear' && !historyRecord(s))return null;
    const prior=records.filter(r=>r.date<=s.targetDate);
    const peak=prior.reduce((max,r)=>decimal(r.peakNav)>max?decimal(r.peakNav):max,p);
    return {date:s.targetDate,openingNav:s.openingNav,peakNav:numberString(peak),currentNav:s.currentNav,basis:s.navBasis};
  };
  const navCheck = (s, records=[]) => records.some(r=>r.date<=s.targetDate && decimal(r.openingNav)!==decimal(s.openingNav))
    ? null : navCandidate(s,records);
  const contextReady = s => ['falling','stabilizing','strengthening'].includes(s.marketStage) && text(s.marketBasis) &&
    ['sustained','broken'].includes(s.themeContinuity) && ['confirmed','expected','none','ongoing'].includes(s.themeReflow) && text(s.themeBasis) &&
    s.mindsetStatus==='steady' && text(s.mindsetBasis) && s.contextStatus==='supported' && text(s.contextBasis) &&
    s.checklistStatus==='reviewed' && text(s.checklistBasis);
  const evaluate = (s, {records=[],legacy=false,storageFailed=false,plans=[],now=Date.now()}={}) => {
    const date=s.targetDate,week=weekOf(date), applicable=records.filter(r=>r.date<=date && weekOf(r.date)===week);
    const nav=navCheck(s,applicable), candidate=navCandidate(s,applicable), historic=historyRecord(s);
    const trigger=applicable.find(hit) || historic || (candidate && hit(candidate) ? candidate:null);
    const redline=s.accountStatus==='hit' || s.retreatStatus==='hit';
    const result={mode:redline?'redline':trigger?'locked':'pending',trigger,nav,week,allocations:{},reason:'资料待核，新增预算不放行。'};
    if (redline) return {...result,reason:'账户或退潮15%独立红线已触发，所有新增预算0；周内例外也不能豁免。'};
    const cap=percent(s.stricterCap);
    const risks=s.accountStatus==='clear' && s.retreatStatus==='clear' && ['clear','caution'].includes(s.monthStatus) &&
      s.stricterStatus==='reviewed' && text(s.riskBasis) && cap!==null;
    if (storageFailed || !nav || (legacy && s.legacyStatus!=='reviewed') || !risks || !contextReady(s)) {
      result.reason=trigger?'本周净值回撤已触发：常规新增预算0；例外尚未核准。':'新口径、独立红线、心态及逐票核对未齐，新增预算待核。';
      return result;
    }
    const keys=plans.map(stockKey);
    if (!plans.length || keys.some(k=>!k) || new Set(keys).size!==keys.length) return {...result,reason:'计划名单为空或存在重复/未识别标的，预算不放行。'};
    const caution=s.monthStatus==='caution'?'月亏15%谨慎档；执行已核更严总上限。':'';
    if (!trigger) {
      const values=plans.map(r=>percent(r.budget));
      if (values.some(v=>v===null)) return {...result,editable:true,reason:caution+'预算草稿须逐票写明确百分比；模糊范围不作为执行额度。'};
      if (values.reduce((a,b)=>a+b,0)>cap) return {...result,editable:true,reason:caution+'计划新增预算合计超过已核总上限，全部暂不放行。'};
      return {...result,mode:'regular',editable:true,allocations:Object.fromEntries(keys.map((key,i)=>[key,values[i]])),reason:caution+'新口径及前置核对已完成；预算是上限，不代表买点已触发。'};
    }
    let ex;
    try { ex=JSON.parse(s.exceptionRecord || 'null'); } catch { return {...result,reason:'例外盘前记录损坏，常规和例外新增预算均为0。'}; }
    const open=Date.parse(date+'T09:30:00+08:00'), prepared=Date.parse(ex?.preparedAt);
    const confirmed=Date.parse(s.exceptionSignalConfirmedAt), reviewed=Date.parse(s.exceptionStrictConfirmedAt);
    const today=new Date(now+8*3600000).toISOString().slice(0,10);
    if (!ex || ex.policy!==POLICY || ex.targetDate!==date || !Number.isFinite(prepared) || prepared>=open || prepared>now ||
      !text(ex.definition) || !Array.isArray(ex.allocations) || !ex.allocations.length || today!==date || now<open ||
      !Number.isFinite(confirmed) || confirmed<open || confirmed>now || confirmed<=prepared ||
      !Number.isFinite(reviewed) || reviewed<confirmed || reviewed>now ||
      s.exceptionSignalStatus!=='confirmed' || s.exceptionSignalDate!==date || !text(s.exceptionSignalBasis) ||
      s.exceptionStrictStatus!=='reviewed' || !text(s.exceptionStrictBasis)) return {...result,reason:'常规预算0；例外须盘前已定义、当日强信号确认并完成更严风控核验。'};
    const occupied=percent(s.exceptionOccupied);
    if(occupied===null || occupied>2000)return {...result,reason:'全账户已有例外占用待核或超限，新增预算0。'};
    const amounts={}, seen=new Set(); let total=0;
    for (const item of ex.allocations) {
      const matches=plans.filter(r=>signature(r)===item.signature);
      const value=percent(item.percent), key=matches.length===1?stockKey(matches[0]):'';
      if (!key || seen.has(key) || value===null || value<=0) return {...result,reason:'例外标的、模式或额度已变更，原盘前许可失效；新增预算0。'};
      seen.add(key); amounts[key]=value; total+=value;
    }
    if (total+occupied>2000 || total>cap) return {...result,reason:'已有占用加本表例外合计超过20%或更严新增上限，全部新增预算0。'};
    return {...result,mode:'exception',allocations:amounts,reason:caution+'仅盘前列明的冰点转暖例外获准，新增'+total/100+'%，含已有占用合计'+(total+occupied)/100+'%；其余新增预算0。周内回升不解除常规锁定。'};
  };
  const effectiveBudget = (result,row) => ['regular','exception'].includes(result.mode)
    ? String((result.allocations[stockKey(row)] || 0)/100)+'%' : ['locked','redline'].includes(result.mode)?'0':'待核';
  const api={POLICY,validDate,weekOf,decimal,percent,stockKey,signature,validRecord,validWeek,navCandidate,navCheck,historyRecord,hit,evaluate,effectiveBudget};
  if (typeof module==='object' && module.exports) module.exports=api;
  if (!host.document) return;
  const root=document.querySelector('[data-daily-preflight]');
  if (!root || root.dataset.preflightPolicy!==POLICY) return;
  const fields=[...root.querySelectorAll('[data-preflight-field]')],allowed=fields.map(n=>n.dataset.preflightField);
  const pageDate=root.dataset.reviewDate, dayKey='a-share-daily-preflight-'+pageDate+'-v2';
  const oldDayKey='a-share-daily-preflight-'+pageDate+'-v1';
  let failed=false, plans=[], state={}, seed={}, snapshot={mode:'pending',allocations:{}};
  const memory=new Map();
  const read=key=>{try {const raw=localStorage.getItem(key);return raw===null?null:JSON.parse(raw);}catch{failed=true;return null;}};
  const write=(key,value)=>{try {const raw=JSON.stringify(value);localStorage.setItem(key,raw);if(localStorage.getItem(key)!==raw)failed=true;}catch{failed=true;}};
  const validDay=value=>value && !Array.isArray(value) && value.policy===POLICY && value.fields &&
    !Array.isArray(value.fields) && Object.values(value.fields).every(v=>typeof v==='string');
  try {seed=JSON.parse(root.querySelector('[data-daily-preflight-defaults]').textContent);}catch{failed=true;}
  state.targetDate=seed.targetDate || '';
  const saved=read(dayKey);
  if (saved!==null && !validDay(saved)) failed=true;
  if (validDay(saved)) for(const k of allowed) if(typeof saved.fields[k]==='string')state[k]=saved.fields[k];
  const oldDay=read(oldDayKey);
  const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
  const set=(selector,value)=>{const node=root.querySelector(selector);if(node)node.textContent=value;};
  const sync=()=>fields.forEach(n=>{n.value=state[n.dataset.preflightField] || '';});
  const persist=()=>{if(!failed)write(dayKey,{policy:POLICY,fields:state});};
  const readWeek=week=>{
    const key='a-share-weekly-nav-stop-'+week+'-v2', prior=read(key);
    if (prior!==null && !validWeek(prior,week)) failed=true;
    const records=[...(validWeek(prior,week)?prior.records:[]),...(memory.get(week)||[])];
    return {key,records:[...new Map(records.map(r=>[JSON.stringify(r),r])).values()].sort((a,b)=>a.date.localeCompare(b.date))};
  };
  const labels={marketStage:{falling:'下跌',stabilizing:'企稳',strengthening:'转强'},themeContinuity:{sustained:'有持续性',broken:'持续性不足 / 已中断'},themeReflow:{confirmed:'回流已确认',expected:'仅预期回流',none:'未见回流',ongoing:'持续走强'}};
  const refresh=(notify=true)=>{
    const week=weekOf(state.targetDate), data=readWeek(week);
    const oldWeek=read('a-share-weekly-loss-stop-'+week+'-v1');
    const legacy=Boolean(oldDay || oldWeek || seed.legacyV1);
    if(oldWeek!==null && (!Array.isArray(oldWeek) || oldWeek.some(r=>!r || !validDate(r.date) || weekOf(r.date)!==week)))failed=true;
    const nav=navCheck(state,data.records), candidate=navCandidate(state,data.records), historic=historyRecord(state);
    // Verified adverse evidence must latch even while other approval checks are pending.
    for(const record of [historic,nav,candidate && hit(candidate)?candidate:null])if(record && !failed && !data.records.some(r=>JSON.stringify(r)===JSON.stringify(record))){
      data.records.push(record);data.records.sort((a,b)=>a.date.localeCompare(b.date));memory.set(week,data.records);write(data.key,{policy:POLICY,week,records:data.records});
    }
    snapshot=evaluate(state,{records:data.records,legacy,storageFailed:failed,plans});
    const {trigger,mode}=snapshot;
    set('[data-preflight-answer="weekly"]',trigger?'周内已触发 · 常规预算锁定':snapshot.nav?'已计算净值回撤 · 仍须核对其他门禁':'新口径待核');
    set('[data-preflight-basis="weekly"]',state.navBasis || '仅接受已剔除出入金影响、扣费后的单位净值；不以账户余额代填。');
    set('[data-preflight-migration]',legacy?'检测到旧v1记录或历史种子。原值保留，未按NAV口径复核前不放行，也不推定新触发日期。':'');
    const navText=snapshot.nav?'周内高点 '+snapshot.nav.peakNav+' / 当前 '+snapshot.nav.currentNav+'；当前回撤 '+(100*(1-Number(snapshot.nav.currentNav)/Number(snapshot.nav.peakNav))).toFixed(2)+'%。':'';
    set('[data-preflight-risk-summary]',navText+(trigger?'本周已核触发记录：'+trigger.date+'；回升不自动解锁。':'')+' '+snapshot.reason);
    const summary=root.querySelector('[data-preflight-risk-summary]');if(summary)summary.dataset.state=mode;
    for(const prefix of ['mindset','context','checklist']){
      const expected={mindset:'steady',context:'supported',checklist:'reviewed'}[prefix];
      set('[data-preflight-answer="'+prefix+'"]',state[prefix+'Status']===expected && text(state[prefix+'Basis'])?'已记录，仍须满足全部门禁':'未通过 / 待核');
      set('[data-preflight-basis="'+prefix+'"]',state[prefix+'Basis'] || '待核');
    }
    set('[data-preflight-answer="market"]',labels.marketStage[state.marketStage] || '待核');
    set('[data-preflight-basis="market"]',state.marketBasis || '待核');
    for(const k of ['themeContinuity','themeReflow'])set('[data-preflight-answer="'+k+'"]',labels[k][state[k]] || '待核');
    set('[data-preflight-basis="theme"]',state.themeBasis || '待核');
    set('[data-preflight-result]',snapshot.reason);
    document.querySelectorAll('[data-preflight-plan-notice]').forEach(n=>{n.textContent=snapshot.reason;});
    set('[data-preflight-storage]',failed?'本地存储失败或记录损坏，未放行。请保留原记录并复核。':'仅保存在当前浏览器，不上传账户与私人核验。');
    let ex;try{ex=JSON.parse(state.exceptionRecord||'null');}catch{}
    set('[data-exception-record]',ex && Array.isArray(ex.allocations)?'盘前记录：'+ex.preparedAt+'；执行日 '+ex.targetDate+'；'+ex.definition+'；'+ex.allocations.map(a=>a.stock+' '+a.percent+'%').join(' / '):'尚无盘前例外记录。盘中不能补录为盘前许可。');
    if(notify)window.dispatchEvent(new CustomEvent('daily-preflight-change'));
  };
  const paintBudgets=()=>{
    document.querySelectorAll('[data-operation-plan] [data-field="budget"]').forEach(n=>{
      const row=plans[Number(n.dataset.index)];n.textContent=row?effectiveBudget(snapshot,row):'待核';
    });
    document.querySelectorAll('[data-preflight-budget-draft]').forEach(n=>{n.disabled=!snapshot.editable;});
  };
  const revokePlan=()=>{state.checklistStatus='';state.exceptionStrictStatus='';state.exceptionStrictConfirmedAt='';persist();sync();refresh(false);paintBudgets();};
  host.dailyPreflight={
    register(rows){plans=Array.isArray(rows)?rows:[];refresh(false);const list=root.querySelector('[data-exception-roster]');
      if(list && list.dataset.signature!==JSON.stringify(plans.map(signature))){list.dataset.signature=JSON.stringify(plans.map(signature));
        list.innerHTML=plans.map((r,i)=>'<label><input type="checkbox" data-exception-choice="'+i+'">'+esc(r.stock || '未命名')+'</label><label>例外上限（%）<input type="number" min="0" max="20" step="0.1" data-exception-percent="'+i+'" value="0"></label>').join('');}
    },
    budget(value,row){refresh(false);paintBudgets();return row?effectiveBudget(snapshot,row):(['locked','redline'].includes(snapshot.mode)?'0':'待核');},
    field(row,index,label,field){if(field!=='budget')return null;const editable=Boolean(snapshot.editable);
      return '<span class="plan-field-label">有效新增预算</span><div class="plan-field-value" data-field="budget" data-index="'+index+'" aria-readonly="true">'+esc(effectiveBudget(snapshot,row))+'</div><label class="preflight-budget-original">原预算草稿（明确百分比）<input data-preflight-budget-draft data-index="'+index+'" value="'+esc(row.budget || '')+'"'+(editable?'':' disabled')+'></label>';},
    planChanged:revokePlan,
    storageFailure(){failed=true;refresh(false);paintBudgets();}
  };
  const planRoot=document.querySelector('[data-operation-plan]');
  // Revoke before legacy editor handlers mutate rows; do not replace focused cells.
  planRoot?.addEventListener('input',event=>{
    if(event.target.closest('[contenteditable][data-field]'))revokePlan();
  },true);
  planRoot?.addEventListener('change',event=>{
    if(event.target.matches('[data-plan-mode], [data-plan-stage], [data-plan-weather], [data-plan-role]'))revokePlan();
  },true);
  planRoot?.addEventListener('click',event=>{
    if(event.target.closest('[data-add-row], [data-delete-row], [data-reset-plan], [data-option], [data-toggle-option], [data-add-option]'))revokePlan();
    if(event.target.closest('[data-export-plan]')){refresh(false);paintBudgets();}
  },true);
  root.addEventListener('click',event=>{
    const edit=event.target.closest('[data-preflight-edit]');
    if(edit){const panel=edit.closest('.preflight-question,.preflight-checklist-review').querySelector('.preflight-editor');panel.hidden=!panel.hidden;edit.setAttribute('aria-expanded',String(!panel.hidden));edit.textContent=panel.hidden?'编辑':'完成';}
    if(event.target.closest('[data-exception-prepare]')){
      const now=Date.now(),open=Date.parse(state.targetDate+'T09:30:00+08:00');
      if(!validDate(state.targetDate) || !Number.isFinite(open) || now>=open || !text(state.exceptionDefinition)){
        set('[data-exception-record]','未记录：必须在执行日开盘前写清强信号定义、标的与合计额度。');return;}
      const allocations=[...root.querySelectorAll('[data-exception-choice]:checked')].map(n=>{const i=Number(n.dataset.exceptionChoice);return {stock:plans[i].stock,signature:signature(plans[i]),percent:root.querySelector('[data-exception-percent="'+i+'"]').value};});
      const nums=allocations.map(a=>percent(a.percent));
      if(!allocations.length || nums.some(n=>n===null || n<=0) || nums.reduce((a,b)=>a+b,0)>2000 || new Set(allocations.map(a=>a.signature)).size!==allocations.length){set('[data-exception-record]','未记录：逐票额度须明确，所有例外合计不超过20%。');return;}
      state.exceptionRecord=JSON.stringify({policy:POLICY,targetDate:state.targetDate,preparedAt:new Date(now).toISOString(),definition:state.exceptionDefinition,allocations});
      state.exceptionSignalStatus='';state.exceptionSignalDate='';state.exceptionSignalConfirmedAt='';state.exceptionStrictStatus='';state.exceptionStrictConfirmedAt='';persist();sync();refresh();
    }
  });
  root.addEventListener('change',event=>{
    const node=event.target.closest('[data-preflight-field]');if(!node)return;
    const key=node.dataset.preflightField,old=state.targetDate;state[key]=node.value;
    if(key==='targetDate' && old!==node.value)state={targetDate:node.value};
    else {
      if(['openingNav','peakNav','currentNav','navAsOf','navBasis','historyTriggerStatus','navTriggeredOn','historyPeakNav','historyLowNav','historyTriggerBasis'].includes(key))state.navStatus='';
      if(['marketStage','marketBasis','themeContinuity','themeReflow','themeBasis'].includes(key))state.contextStatus='';
      if(['marketStage','marketBasis','themeContinuity','themeReflow','themeBasis','contextStatus','contextBasis','checklistBasis'].includes(key))state.checklistStatus='';
      if(key==='riskBasis' || key==='stricterCap')state.stricterStatus='';
      if(key==='exceptionDefinition'){state.exceptionRecord='';state.exceptionSignalStatus='';}
      if(key!=='exceptionStrictStatus'){state.exceptionStrictStatus='';state.exceptionStrictConfirmedAt='';}
      if(key==='exceptionSignalStatus'){
        const now=Date.now(),today=new Date(now+8*3600000).toISOString().slice(0,10);
        const valid=node.value==='confirmed' && today===state.targetDate && now>=Date.parse(today+'T09:30:00+08:00');
        state.exceptionSignalStatus=valid?'confirmed':'';state.exceptionSignalDate=valid?today:'';
        state.exceptionSignalConfirmedAt=valid?new Date(now).toISOString():'';
      }
      if(key==='exceptionStrictStatus'){
        const at=Date.parse(state.exceptionSignalConfirmedAt),now=Date.now();
        const valid=node.value==='reviewed' && state.exceptionSignalStatus==='confirmed' && Number.isFinite(at) && at<=now;
        state.exceptionStrictStatus=valid?'reviewed':'';state.exceptionStrictConfirmedAt=valid?new Date(now).toISOString():'';
      }
      if(key==='exceptionSignalBasis'){state.exceptionSignalStatus='';state.exceptionSignalConfirmedAt='';}
    }
    persist();sync();refresh();
  });
  window.addEventListener('storage',event=>{
    if(event.key===dayKey){const value=read(dayKey);if(!validDay(value))failed=true;else{state={...value.fields};sync();}}
    if(event.key===null || event.key===dayKey || event.key?.startsWith('a-share-weekly-'))refresh();
  });
  window.addEventListener('focus',()=>{refresh(false);paintBudgets();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){refresh(false);paintBudgets();}});
  sync();persist();refresh();
})(typeof window==='object'?window:globalThis);
