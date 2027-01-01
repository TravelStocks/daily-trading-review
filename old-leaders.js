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
 const css=node('link');css.rel='stylesheet';css.href=new URL('old-leaders.css',document.currentScript.src);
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
 const columns=['个股 / 所属题材','双榜人气','前波高度 / 断板天数','上方异动空间','当前题材最有辨识度新个股','近 5 日走势 / 量能与承接','龙头类型 / 当前模式'];
 const small=t=>node('small',t),bold=t=>node('strong',t);
 function table(rows,data){
  const el=node('table'),thead=el.createTHead().insertRow(),body=el.createTBody();
  for(const label of columns){const th=node('th',label);th.scope='col';thead.append(th)}
  for(const r of rows){
   const tr=body.insertRow();
   function cell(...items){
    const td=tr.insertCell();td.dataset.label=columns[td.cellIndex];td.append(wrap(...items));
   }
   cell(bold(r.name),small(r.code),node('span',r.theme||'题材待核'),...(r.original&&r.original!==r.theme?[small('首波 '+r.original)]:[]));
   cell(node('span',rank('同花顺',r.ths,r.prevThs,data.total===20)),node('span',rank('开盘啦',r.kpl,r.prevKpl,data.kpl===10)));
   cell(bold(r.height+' 板'),small(r.peak.slice(5)+' 封板'),node('span',r.days?'断板后 '+r.days+' 日':'今日断板'),small(r.loss.days?'连跌 '+r.loss.days+' 日 '+num(r.loss.pct)+'%':'近五日无连跌'));
   const distance=(label,n,k)=>node('span',label+' · '+(n===null?'待核':n<=0?'已达':num(n)),r.space.near===k?'near':'');
   cell(distance('10日 100%',r.space.ten,10),distance('30日 200%',r.space.thirty,30),small((r.space.index||'指数待核')+' · 百分点'));
   cell(bold(r.fresh.join('、')||'待核'),small(r.fresh.length>1?'同组并列前排':r.fresh.length?'同题材前排':'缺少同组新前排证据'));
   cell(plot(r.trend),small(r.ratio==null?'量比待核':'前五日均量的 '+num(r.ratio)+' 倍'),small(r.ma5==null?'均线待核':r.trend.at(-1)[0]>=r.ma5?'守住五日线':'低于五日线'));
   cell(bold(r.type),node('span',r.mode==='等待确认'&&r.type===r.mode?'模式未定':r.mode,r.mode==='等待确认'?'':'mode'));
   const note=body.insertRow();note.className='note';
   const td=note.insertCell();td.colSpan=columns.length;
   const details=node('details'),summary=node('summary');
   summary.append(bold('核心判断'),document.createTextNode(r.reason+'。'+r.check+'。'));
   const evidence=['断板日 '+r.entry,'近五日'+(r.loss.days?'最大连跌 '+r.loss.days+' 日，累计 '+num(r.loss.pct)+'%':'无连续两日收跌'),
    '收盘 '+num(r.trend.at(-1)[0])+' 元','MA5 / MA10 '+num(r.ma5)+' / '+num(r.ma10),
    r.bounds?'参考平台 '+num(r.bounds.low)+' 至 '+num(r.bounds.high)+' 元（'+r.bounds.from+' 至 '+r.bounds.to+'）':'平台边界待核',
    r.previousReversal?'反包记录 '+r.previousReversal:''].filter(Boolean);
   details.append(summary,node('p',evidence.join('　·　')),node('p','近五日收盘价 / 成交量（手）：'+r.trend.map(([p,v])=>num(p)+' / '+v.toLocaleString('zh-CN')).join('，')));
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
  title.append(tabs);show(0);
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
  container.append(title,subtitle,content,notes);
  root.replaceChildren(css,container);
  if(home)ladder(data);
 }
 render(initial);
 if(home&&location.protocol!=='file:'){
  fetch('../daily-trading-workbench/data/old-leaders.json',{cache:'no-cache',signal:AbortSignal.timeout(5000)})
   .then(r=>r.ok?r.json():null).then(d=>{
    if(d?.date>=initial.date&&Array.isArray(d.rows)&&Array.isArray(d.long)&&
      (d.date>initial.date||d.total+d.kpl>initial.total+initial.kpl))render(d);
   }).catch(()=>{}); // Keep the dated, embedded snapshot offline.
 }
})();
