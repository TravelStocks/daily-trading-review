const {rows,market,leaders,ladder,brief,prior,previousDate}=window.edition;
const el=id=>document.getElementById(id);
const fmt=(v,n=0)=>Number.isFinite(v)?v.toLocaleString('zh-CN',{minimumFractionDigits:n,maximumFractionDigits:n}):'待核';
const pct=v=>Number.isFinite(v)?(v>0?'+':'')+fmt(v,2)+'%':'待核';
const make=(tag,t,cl='')=>{const x=document.createElement(tag);x.textContent=t;x.className=cl;return x};
const last=rows[0],date=last.date_iso;
function followOldBookmark(){
 const hash=location.hash;
 if(/^#(?:topic-\d+|daily-knowledge-summary|frontline-divergence|frontline-differentiation|weak-market-crowding)$/.test(hash))location.replace('./library.html'+hash);
 if(/^#(?:coachDailyCalendar|boardHeat|recentTimeline|calendarGrid|recordGrid|searchInput|riskCloud|recentAdded|pinnedSummary)$/.test(hash))location.replace('./archive-tools.html'+hash);
}
followOldBookmark();addEventListener('hashchange',followOldBookmark);
const day=market.find(x=>x.date===date)||{};
const url=(r,hash='')=>'./'+r.page_path+hash;
const params={read:'',tomorrow:'#plan',rankSource:'#c3',openSummary:'#summary',openStocks:'#c13',evidence:'#before'};
for(const [id,hash] of Object.entries(params))el(id).href=url(last,hash);
document.querySelector('.desk-link').href+='?date='+date;
el('stamp').textContent=date.replaceAll('-','.')+'　'+new Date(date+'T12:00:00').toLocaleDateString('zh-CN',{weekday:'long'});
const [a,...b]=last.summary_headline.split('，');
el('lead').append(a+(b.length?'，':''),make('span',b.join('，')));
el('deck').textContent=last.emotion_summary+last.tomorrow_focus_note;
el('quote').textContent=fmt(day.close,2);
el('move').textContent=pct(day.change);
el('move').className=day.change<0?'minus':'plus';
const entries=[['沪深成交额',fmt(day.amount,2),'亿'],['非 ST 涨停',fmt(day.limit),'家','plus'],['非 ST 跌停',fmt(day.down),'家','minus'],['连板高度',fmt(day.height),'板'],['昨日涨停表现',pct(day.premium),'',day.premium<0?'minus':'plus'],['昨日连板表现',pct(day.multi),'',day.multi<0?'minus':'plus']];
for(const [k,v,unit,cl] of entries){const box=make('div',''),value=make('dd',v,v==='待核'?'':cl);if(v!=='待核')value.append(make('small',unit));box.append(make('dt',k),value);el('numbers').append(box)}
const icons=['M3 12h4l3-8 4 16 3-8h4','M12 3 2 8l10 5 10-5-10-5ZM3 13l9 4 9-4M3 17l9 4 9-4','M3 20v-2a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v2M9.5 3a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7M17 5a3 3 0 0 1 0 6M19 14q3 1 3 6','M4 4h16v16H4ZM8 12l3 3 6-6'];
const summaries=[
 ['天时','#c2',[[brief.timing || last.emotion_summary]]],
 ['地利','#c3',[[brief.themes[0]], ...brief.themes.slice(1).map(t=>['',t])]],
 ['人和','#c12',brief.watch.length ? brief.watch : [['',last.core_focus_note]]],
 ['交易','#plan',brief.trading.map((t,i)=>i?['',t]:[t])]
];
for(const [i,[title,h,lines]] of summaries.entries()){
 const link=make('a','');link.href=url(last,h);
 const badge=make('i','');badge.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.65"><path d="'+icons[i]+'"/></svg>';
 const copy=make('div','','decision-copy');
 if(h==='#plan')copy.classList.add('plan-brief');
 for(const [heading,detail] of lines){
   const line=make('p','');
   if(heading)line.append(make('strong',heading));
   if(detail)line.append(document.createTextNode(detail));
   copy.append(line);
 }
 link.append(badge,make('b',title),copy,make('em','›'));el('decisions').append(link);
}
el('rankDate').textContent=date.slice(5).replace('-','/')+' 排名';
el('priorDate').textContent=previousDate?previousDate.slice(5).replace('-','/')+' 排名':'前日排名';
leaders.forEach(({name,strength},i)=>{
 const li=make('li',''),bar=make('div','');bar.style.setProperty('--length',100*strength/leaders[0].strength+'%');
 const prev=prior.find(t=>t.name===name);
 const position=make('small',prev?'第 '+prev.rank:prior.length?'榜外':'待核','prior-rank');
 if(!prev&&prior.length)position.title='未列入前一交易日可核对的前 '+prior.length+' 名';
 if(prev?.rank<=3&&i<3)li.className='held-rank';
 li.append(make('small',String(i+1).padStart(2,'0')),make('span',name),bar,make('b',fmt(strength)),position);
 el('ranks').append(li);
});
if(!leaders.length)el('ranks').after(make('p','本期没有可核对的完整五强。'));
el('rankNote').textContent=prior.length?'榜外：未进入上一交易日可核对的前 '+prior.length+' 名。':'上一交易日的收盘排名待核。';
for(const [name,sector,height,volume] of ladder.filter(row=>parseInt(row[2],10)>=3)){
 const link=make('a','');link.href=url(last,'#c13');link.append(make('strong',name),make('span',height),make('small',sector),make('p',volume));el('stocks').append(link);
}
const plot=document.querySelector('.plot'),svg=plot.querySelector('svg');
let series=[],pointer=0;
function draw(n){
 series=market.filter(x=>x.date<=date&&Number.isFinite(x.close)).slice(-n);pointer=series.length-1;
 if(!series.length){svg.replaceWith('没有同日指数资料');return}
 const values=series.map(x=>x.close),lo=Math.floor(Math.min(...values)/10)*10-5,hi=Math.ceil(Math.max(...values)/10)*10+5;
 const coords=series.map((r,i)=>[6+475*i/Math.max(1,pointer),157-(r.close-lo)/(hi-lo)*140]);
 const line=coords.map(([x,y])=>x+','+y).join(' '),[x,y]=coords.at(-1);
 let grid='';
 for(let i=0;i<=3;i++){let y=17+140*i/3;grid+='<path d="M6 '+y+'H487" stroke="#dae4e0" stroke-dasharray="3 4"/><text x="539" y="'+(y+4)+'" text-anchor="end">'+fmt(hi-(hi-lo)*i/3)+'</text>'}
 const ticks=[0,.25,.5,.75,1].map(v=>Math.round(pointer*v));
 for(const i of new Set(ticks))grid+='<text x="'+Math.max(24,coords[i][0])+'" y="187" text-anchor="middle">'+series[i].date.slice(5).replace('-','/')+'</text>';
 svg.innerHTML='<defs><linearGradient id="mist" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#0d7961" stop-opacity=".21"/><stop offset="1" stop-color="#0d7961" stop-opacity=".01"/></linearGradient></defs>'+grid+'<polygon points="6,157 '+line+' '+x+',157" fill="url(#mist)"/><polyline fill="none" points="'+line+'" stroke="#08634f" stroke-linejoin="round" stroke-width="2.8"/><circle cx="'+x+'" cy="'+y+'" r="9" fill="#0a6751" opacity=".13"/><circle cx="'+x+'" cy="'+y+'" r="5" fill="#08634f" stroke="white" stroke-width="2"/><path id="cursor" stroke="#406f62" stroke-dasharray="3 4"/>';
 el('pop').hidden=true;plot.setAttribute('aria-label','上证指数，'+series[0].date+' 至 '+series.at(-1).date+'，收盘 '+fmt(day.close,2)+'。方向键逐日查看。');
 document.querySelectorAll('[data-count]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.count===n)));
}
function point(i){
 pointer=Math.max(0,Math.min(series.length-1,i));const item=series[pointer];if(!item)return;
 const x=6+475*pointer/Math.max(1,series.length-1);
 el('cursor').setAttribute('d','M'+x+' 8V158');el('pop').textContent=item.date.slice(5)+'　'+fmt(item.close,2);
 el('pop').style.left=Math.min(80,Math.max(20,x/5.4))+'%';el('pop').hidden=false;
}
function hide(){el('pop').hidden=true;el('cursor')?.removeAttribute('d')}
plot.onpointermove=e=>point(Math.round(((e.clientX-plot.getBoundingClientRect().left)/plot.clientWidth*540-6)/475*(series.length-1)));
plot.onpointerleave=plot.onblur=hide;
plot.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();point(pointer+(e.key==='ArrowLeft'?-1:1))}if(e.key==='Escape')hide()};
document.querySelectorAll('[data-count]').forEach(b=>b.onclick=()=>draw(+b.dataset.count));draw(20);

let calendar=false,only=false,limit=10,pins=[];
const pinKey='a-share-recap-pins-v1';
try{const stored=JSON.parse(localStorage.getItem(pinKey));if(Array.isArray(stored))pins=stored}catch{}
for(const m of new Set(rows.map(r=>r.date_iso.slice(0,7))))el('month').add(new Option(m.replace('-',' 年 ')+' 月',m));
function render(){
 const month=el('month').value,query=el('find').value.trim().toLowerCase();
 const set=rows.filter(r=>(!only||pins.includes(r.date_iso))&&r.date_iso.startsWith(month)&&Object.values(r).join(' ').toLowerCase().includes(query));
 const panel=el('entries');panel.replaceChildren();panel.className=calendar?'calendar':'';
 el('record-count').textContent=set.length+' 篇';el('more').hidden=calendar||set.length<=limit;
 el('pinned').setAttribute('aria-pressed',String(only));el('listMode').setAttribute('aria-pressed',String(!calendar));el('monthMode').setAttribute('aria-pressed',String(calendar));
 if(!set.length){panel.append(make('p','没有匹配记录，请调整筛选条件。'));return}
 if(calendar){
  for(const m of new Set(set.map(r=>r.date_iso.slice(0,7)))){
   const box=make('div','');panel.append(make('h3',m),box);
   for(const wd of '一二三四五六日')box.append(make('small',wd));
   const [year,mo]=m.split('-').map(Number),end=new Date(year,mo,0).getDate();
   for(let i=1;i<=end;i++){
    const r=set.find(v=>v.date_iso===m+'-'+String(i).padStart(2,'0'));
    const item=make(r?'a':'span',i);if(i===1)item.style.gridColumn=String((new Date(year,mo-1,1).getDay()+6)%7+1);
    if(r){item.href=url(r);item.title=r.summary_headline||r.title;item.append(make('small',r.emotion_label||'复盘'))}box.append(item)
   }
  }return;
 }
 for(const r of set.slice(0,limit)){
  const row=make('div',''),link=make('a',''),pin=make('button',pins.includes(r.date_iso)?'已置顶':'置顶');link.href=url(r);
  link.append(make('time',r.date_iso.replaceAll('-','.')),make('b',r.summary_headline||r.title),make('span',r.emotion_label||'复盘'));
  pin.setAttribute('aria-label',pin.textContent+' '+r.date_iso);pin.setAttribute('aria-pressed',String(pins.includes(r.date_iso)));
  pin.onclick=()=>{const next=pins.includes(r.date_iso)?pins.filter(v=>v!==r.date_iso):[r.date_iso,...pins];try{localStorage.setItem(pinKey,JSON.stringify(next));pins=next;render()}catch{pin.textContent='未保存'}};
  row.append(link,pin);panel.append(row)
 }
}
el('month').onchange=el('find').oninput=()=>{limit=10;render()};
el('pinned').onclick=()=>{only=!only;render()};el('more').onclick=()=>{limit+=10;render()};
el('listMode').onclick=()=>{calendar=false;render()};el('monthMode').onclick=()=>{calendar=true;render()};
render();
function active(){
 const archive=el('all-records').getBoundingClientRect().top<175;
 document.querySelectorAll('.mast a[href^="#"]').forEach(a=>{if(a.hash===(archive?'#all-records':'#closing'))a.setAttribute('aria-current','location');else a.removeAttribute('aria-current')})
}
addEventListener('scroll',active,{passive:true});active();
