(()=>{
 const host=document.getElementById('old-leaders');
 if(!host||host.shadowRoot)return;
 const initial=JSON.parse(host.querySelector('script').textContent);
 const home=host.hasAttribute('data-latest');
 const root=host.attachShadow({mode:'open'});
 const node=(tag,text,cls='')=>{
  const el=document.createElement(tag);el.className=cls;
  if(text!=null)el.textContent=text;
  return el;
 };
 const css=node('link');css.rel='stylesheet';css.href=new URL('old-leaders.css?v=2',document.currentScript.src);
 const num=n=>Number.isFinite(n)?n.toFixed(2):'待核';
 const time=t=>t?new Date(Date.parse(t)+28800000).toISOString().slice(11,16):'';
 const rank=(name,r,prev,complete)=>name+' '+(r?'#'+r+(prev&&prev!==r?(prev>r?' ↑':' ↓')+Math.abs(prev-r):''):complete?'榜外':'待核');
 const wrap=(...items)=>{const div=node('div');div.append(...items);return div};
 function plot(trend){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 112 52');svg.setAttribute('role','img');
  const description=trend.map(([p,v])=>p.toFixed(2)+' 元 / '+v.toLocaleString('zh-CN')+' 手').join('，');
  svg.setAttribute('aria-label',description);
  function add(tag,attrs){
   const el=document.createElementNS(svg.namespaceURI,tag);
   for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
   svg.append(el);return el;
  }
  add('title',{}).textContent=description;
  const lo=Math.min(...trend.map(r=>r[0])),hi=Math.max(...trend.map(r=>r[0])),max=Math.max(...trend.map(r=>r[1]));
  const points=trend.map(([p,v],i)=>{
   const x=8+i*24,y=hi===lo?16:28-24*(p-lo)/(hi-lo),h=Math.max(1,16*v/max);
   add('rect',{x:x-6,y:51-h,width:12,height:h,rx:1,fill:'#adccc2'});
   return [x,y];
  });
  add('polyline',{points:points.join(' '),fill:'none',stroke:'#0b6653','stroke-width':2,'stroke-linejoin':'round'});
  for(const [cx,cy] of points)add('circle',{cx,cy,r:2.3,fill:'#0b6653'});
  return svg;
 }
 const columns=['观察顺位','类型与识别信号','原题材持续性与轮动','量价与人气','当前题材最有辨识度新个股','上方异动空间'];
 const small=t=>node('small',t),bold=t=>node('strong',t);
 const breadth=o=>o.points.map(p=>p.count??'缺').join(' → ');
 const promotion=p=>p.base>0?p.promoted+'/'+p.base:p.base===0?'无样本':'待核';
 const signed=n=>(n>0?'+':'')+num(n)+'%';
 function verdict(data){
  const all=[...data.rows,...data.long],top=all.filter(r=>data.leaders.includes(r.code));
  const box=node('div',null,'verdict');
  const heading=top.length?(top.length>1?'并列优先':'优先观察'):'暂不选首位';
  const names=top.map(r=>r.name+(r.long?'（长期）':'')).join('、');
  const label=wrap(small('综合顺位 · 近期与长期合排'),bold(heading+(names?'　'+names:'')));
  const limit=data.kpl<10||data.total<20||data.gap||data.pending.length?'仅比较已核样本，资料未齐。':'';
  const r=top[0],o=r?.evidence.original;
  const next=all.filter(t=>t.priority===2);
  const compare=next.length===1?next[0].name+'：'+next[0].reason+'，'+next[0].check+'。':'';
  const reason=top.length===1?r.reason+'，'+(r.ratio==null?'量能待核':'成交量为前五日均量的 '+num(r.ratio)+' 倍')+'。'+
   o.name+'涨停由 '+o.points.at(-2).count+' 只变为 '+o.today+' 只，'+r.check+'。':
   top.length?top.map(t=>t.name+'：'+t.reason).join('；')+'。':'已核样本中，没有同时满足形态与题材条件的标的。';
  box.append(label,wrap(node('span',reason),...(compare?[node('span',compare)]:[]),small(limit+'顺位比较的是信号证据，不是上涨概率。')));
  return box;
 }
 function timeline(r){
  const e=r.evidence,o=e.original,block=node('div',null,'timeline');
  function line(label,values){
   block.append(node('span',label));
   for(const value of values)block.append(node('span',value??'待核'));
  }
  line('交易日',e.history.map(h=>h.date.slice(5).replace('-','/')));
  line('原题材涨停',o.points.map(p=>p.count));
  line('其他首板',o.points.map(p=>p.first));
  line('其他连板',o.points.map(p=>p.continuing));
  line('首板晋级',o.points.map(promotion));
  line('原题材强度',o.points.map(p=>p.strength));
  line('强度排名',o.points.map(p=>p.rank?'#'+p.rank:null));
  if(e.current)line('现题材涨停',e.current.points.map(p=>p.count));
  line('同花顺',e.history.map(h=>h.ths?'#'+h.ths:null));
  line('开盘啦',e.history.map(h=>h.kpl?'#'+h.kpl:null));
  line('个股涨跌',e.history.map(h=>signed(h.pct)));
  line('日内低点',e.history.map(h=>num(h.low)));
  line('收盘',r.trend.map(t=>num(t[0])));
  line('较前五日量',e.history.map(h=>h.volumeRatio?num(h.volumeRatio)+'×':null));
  return block;
 }
 function breakdown(r){
  const e=r.evidence,o=e.original;
  const out=node('div',null,'breakdown');
  const right=node('div');
  const line=(name,text)=>{const p=node('p');p.append(bold(name+'　'),document.createTextNode(text));right.append(p)};
  const pass=o.pass?'达标，最近一次 '+o.lastHit.slice(5):o.pass===false?'未达标':'待核';
  line('原题材',(o.name||'待核')+' · '+o.source.split(':')[0]+'。近三日单日三只门槛'+pass+'。'+
   (o.lastSeen?'最近出现 '+o.lastSeen.slice(5)+'。':'')+(o.absent?'最近连续缺席 '+o.absent+' 日。':'')+
   (o.full?'近三日有 '+o.refills+' 天出现其他首板。':'分组缺测，不跨日推断。'));
  line('股与题材', (e.weakDays?'断板以来近五日内，原题材收窄 '+e.weakDays+' 次，'+(e.held?'个股低点均未下移。':'并非每次都守住前低。'):'近期分歧承接待核。')+
    (e.response?e.response+'。':'')+(e.current?'当日涨停分组为'+r.theme+'，不替代原题材。':''));
  line('价格与量能','断板日 '+r.entry+'。MA5 / MA10：'+num(r.ma5)+' / '+num(r.ma10)+'。'+
    (e.upLows?'近三日低点抬高。':'')+(e.volumeRun?'近五日有连续两日高于各自前五日均量。':'')+
    (r.bounds?'平台 '+num(r.bounds.low)+' 至 '+num(r.bounds.high)+'（'+r.bounds.from+' 至 '+r.bounds.to+'）。':'平台待核。')+
    (r.previousReversal?'反包记录 '+r.previousReversal+'。':''));
  line('反证与核验',(e.risk?e.risk+'。':'')+e.invalid+'，或原题材回流而个股未跟随，重新评估。核对主动性、后排晋级及其他方向分流。');
  const list=node('details');list.append(node('summary','查看近三日原题材涨停名单'));
  for(const p of o.points.slice(-3))list.append(node('p',p.date+'　'+(p.count===null?'待核':p.names.join('、')||'无')));
  right.append(list);
  out.append(timeline(r),right);
  return out;
 }
 function table(rows,data){
  const el=node('table'),thead=el.createTHead().insertRow(),body=el.createTBody();
  for(const label of columns){const th=node('th',label);th.scope='col';thead.append(th)}
  for(const r of rows){
   const tr=body.insertRow(),e=r.evidence,o=e?.original;
   function cell(...items){
    const td=tr.insertCell();td.dataset.label=columns[td.cellIndex];td.append(wrap(...items));
   }
   const badge=node('span',r.priority?'#'+r.priority+' · '+e.level:e?.level||'旧版记录','badge'+(e?.tier<=1?' active':''));
   cell(badge,bold(r.name),small(r.code+' · '+r.height+'板'),small(r.peak.slice(5)+' 末板'),small(r.days?'断板后 '+r.days+' 日':'今日断板'));
   cell(bold(r.type),...(r.mode==='等待确认'?[]:[node('span',r.mode,'mode')]),node('span',r.reason),small('收盘 '+num(r.trend.at(-1)[0])+' 元'));
   const theme=[bold(r.original||'首波待核')];
   if(o){
    theme.push(node('span',breadth(o),'breadth'),node('span',o.label+(e.response?' · '+e.response:'')),
     small(o.full?'近三日出现 '+o.active+' 天 · '+(o.sustained?'每日 ≥3 只':o.pass?'单日达标':'未达标'):'三日覆盖待核'),
     small('昨日首板晋级 '+promotion(o.points.at(-1))));
    if(e.current)theme.push(small('现属 '+r.theme+' · '+(e.current.today??'待核')+' 只'));
   }
   cell(...theme);
   cell(plot(r.trend),small(r.ratio==null?'量能待核':'前五日均量 × '+num(r.ratio)),
    ...(e?[node('span',e.attention),small('近五日 '+e.hits+' 次前20')]:[]),
    small(rank('同花顺',r.ths,r.prevThs,data.total===20)),small(rank('开盘啦',r.kpl,r.prevKpl,data.kpl===10)));
   cell(bold(r.fresh.join('、')||'待核'),small(r.theme||'题材待核'),small(r.fresh.length>1?'同组并列前排':r.fresh.length?'同题材前排':'未核到新前排'));
   const distance=(label,n,k)=>node('span',label+' · '+(n==null?'待核':n<=0?'已达':num(n)),r.space.near===k?'near':'');
   cell(distance('10日 100%',r.space.ten,10),distance('30日 200%',r.space.thirty,30),small((r.space.index||'指数待核')+' · 百分点'),
    small(r.loss.days?'连跌 '+r.loss.days+' 日 '+num(r.loss.pct)+'%':'近五日无连跌'));
   const note=body.insertRow();note.className='note';
   const td=note.insertCell();td.colSpan=columns.length;
   const details=node('details'),summary=node('summary');
   summary.append(bold('下一步'),document.createTextNode(r.check+(e?'　/　复核条件：'+e.invalid:'')),node('span','五日明细','expand'));
   details.append(summary,e?breakdown(r):node('p',r.reason));
   td.append(details);
  }
  return el;
 }
 function ladder(data){
  const stocks=document.getElementById('stocks');
  if(!stocks||!data.ladder)return;
  stocks.replaceChildren();
  const heading=stocks.previousElementSibling.querySelector('h2');
  heading.textContent='三板及以上';heading.append(small('　'+data.date));
  const more=document.getElementById('openStocks');
  more.href='../daily-trading-workbench/?date='+data.date+'#recap';
  for(const r of data.ladder){
   const link=node('a');link.href=more.href;
   link.append(bold(r.name),node('span',r.boards+'板'),small(r.theme||'题材待核'),
    node('p',(r.ratio==null?'量比待核':'较前日 '+num(r.ratio)+' 倍')+(r.amount?'，'+num(r.amount/1e8)+' 亿':'')));
   stocks.append(link);
  }
  if(!data.ladder.length)stocks.append(node('p','当日无三板及以上个股。'));
 }
 function render(data){
  const container=node('div',null,'sheet');
  const title=node('div',null,'heading');
  title.append(node(home?'h2':'h3','老龙头观察'),node('span',data.date,'date'));
  const tabs=node('div',null,'tabs'),content=node('div');
  const buttons=[node('button','近期 '+data.rows.length),node('button','长期档案 '+data.tracking)];
  function show(i){
   buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
   const rows=i?data.long:data.rows;
   const empty=i?'长期档案 '+data.tracking+' 只，今天没有符合重看条件的个股。':data.gap||data.total<20||data.kpl<10?'已核资料暂未筛出符合条件的个股，仍有来源待核。':'两榜内暂无符合条件的个股。';
   content.replaceChildren(rows.length?table(rows,data):node('p',empty,'empty'));
   if(i&&data.tracked?.length){
    const list=node('div',null,'tracked');
    for(const r of data.tracked){
     list.append(wrap(bold(r.name+' · '+r.height+'板'),small(r.peak+'　'+(r.original||'题材待核')),node('span',r.status)));
    }
    content.append(list);
   }
  }
  buttons.forEach((b,i)=>{b.type='button';b.onclick=()=>show(i);tabs.append(b)});
  title.append(tabs);show(data.long.some(r=>data.leaders?.includes(r.code))&&!data.rows.some(r=>data.leaders?.includes(r.code))?1:0);
  const subtitle=node('div',null,'meta');
  const status=(label,n,max,t)=>node('span',label+' '+(n?n+'/'+max+(t?' · '+t:''):'待核'),n<max?'pending':'');
  subtitle.append(status('同花顺',data.total,20,time(data.thsTime)),status('开盘啦',data.kpl,10,data.kplTime?.slice(0,5)),
   node('span','近 30 个交易日曾连封四板及以上，断板后观察。'));
  const notes=node('details',null,'rules');
  notes.append(node('summary','筛选与计算口径'+(data.excluded.length?' · 连跌剔除 '+data.excluded.length+' 只':'')),
   node('p','同花顺前 20 与开盘啦前 10 按代码去重。近五日连续至少两天收跌，复合跌幅超过 11% 剔除。三板及以上仍连板的不重复列出。'+
    (data.excluded.length?'本日剔除：'+data.excluded.join('、')+'。':'')+(data.pending.length?'行情待核：'+data.pending.join('、')+'。':'')+(data.gap?'涨停池有缺日。':'')),
   node('p','长期档案 '+data.tracking+' 只。入选后，前波末板移出 30 日窗口即转长期观察，重回榜单、靠近或突破平台、题材回流时再展示。新前排须晚于老龙首波启动，按同题材板数优先，平级参考人气，排除自身。'),
   node('p','异动空间为截至当日各窗口内最大累计收盘偏离值距阈值的差额，深色为更近的一档。未模拟公告重置及特殊交易日处理，不代表还可上涨的幅度。'),
   node('p','日线与涨停池：工作台同日行情。题材：短线侠及市场雷达。开盘啦取 ReadHot 盘后转载，缺榜不推断未入榜。折线为收盘价，柱为成交量。候选仅供复盘，不代表交易信号。'));
  if(data.version===2){
   notes.append(node('p','顺位：先看破位、回流未跟涨、连续低点下移和异动风险；有反证或缺关键数据不排名。再看放量触发、突破后守稳、题材跟随与新首板、低点承接和人气持续性。相同证据并列，只有等待触发的样本不选首位。'),
    node('p','原题材数字是五个交易日的收盘涨停家数，按同口径涨停池、题材分组或标签去重。复合题材取并集，不等于单一分支。首板和连板补充均剔除自身。首板晋级为昨日同题材首板中今日仍属该题材且封二板的家数 / 昨日首板家数。强度和排名只用短线侠原值，未收录不填零。'),
    node('p','近三日至少一天有三只涨停是数量门槛。看涨停家数收窄或低于三只后，恢复到至少三只且其他个股同步增加，一次记修复，两次记反复轮动。这是广度信号，不等于主升或资金流向。近五日同花顺前20至少三次且今日在列记持续，未核到不视作掉榜。量能比较前五日均量。'));
  }
  container.append(title,subtitle);
  if(data.version===2&&(data.rows.length||data.long.length))container.append(verdict(data));
  container.append(content,notes);
  root.replaceChildren(css,container);
  if(home)ladder(data);
 }
 render(initial);
 if(home&&location.protocol!=='file:'){
  fetch('../daily-trading-workbench/data/old-leaders.json',{cache:'no-cache',signal:AbortSignal.timeout(5000)})
   .then(r=>r.ok?r.json():null).then(d=>{
    if(d?.date>=initial.date&&Array.isArray(d.rows)&&Array.isArray(d.long)&&
      (d.date>initial.date||d.version===2&&d.total>=initial.total&&d.kpl>=initial.kpl&&JSON.stringify(d)!==JSON.stringify(initial)))render(d);
   }).catch(()=>{}); // Keep the dated, embedded snapshot offline.
 }
})();
