(()=>{
 const q=(s,root=document)=>root.querySelector(s);
 const many=(s,root=document)=>[...root.querySelectorAll(s)];
 const make=(tag,cls,text)=>{const el=document.createElement(tag);el.className=cls||'';if(text!=null)el.textContent=text;return el};
 const bind=(label,action,cls='')=>{const el=make('button',cls,label);el.type='button';el.onclick=action;return el};
 const gallery=q('#review-image-gallery');
 if(!gallery||!sheets.length)return;
 const date=gallery.dataset.reviewDate;
 const home=q('.top .brand');home.href='../';home.querySelector('i').className='insignia';home.querySelector('i').replaceChildren();
 q('.top .archive').href='../#all-records';
 const wb=make('a','quick-desk','交易工作台 ↗');wb.href='../../daily-trading-workbench/?date='+date+'#recap';
 q('#print').before(wb);
 const toggles=[['天时','c2'],['地利与题材','c3'],['个股','c10'],['龙头预案','c13'],['交易计划','c15']];
 const groups=toggles.map(()=>[]);
 let group=0;
 sheets.forEach((sheet,index)=>{
   if(sheet.key)group=Number(sheet.key.split('-')[0])-1;
   groups[group].push({...sheet,index});
 });
 const table=q('#c15 .table:has([contenteditable])');
 const originals=Array.from({length:initial.length/8},(_,i)=>initial.slice(i*8,i*8+8));
 const riskRows=many('tbody tr',q('#risk').nextElementSibling.nextElementSibling).map(tr=>many('td',tr).map(t=>t.textContent.trim()));
 const signalHeads=many('#c15 h4').filter(h=>h.textContent.includes('·'));
 // Only fold a repeated signal when every grade, observation and invalidation matches.
 const leaderSignals=many('#c13 .signal');
 for(const signal of many('#c15 .signal')){
  const note=signal.previousElementSibling,head=note?.previousElementSibling;
  if(!head?.matches('h4')||!note.matches('p'))continue;
  head.id ||= 'signal-'+head.dataset.p;
  const leader=leaderSignals.find(item=>item.previousElementSibling?.previousElementSibling?.textContent===head.textContent);
  if(!leader)continue;
  const common=el=>JSON.stringify(many('tr',el).map(row=>[0,1,3].map(i=>row.cells[i]?.textContent)));
  if(common(leader)!==common(signal))continue;
  const source=leader.previousElementSibling.previousElementSibling;
  source.id ||= 'leader-'+source.dataset.p;
  const box=make('details','signal-fold'),caption=make('summary'),anchor=make('a','goto','对照龙头判断 ↗');
  anchor.href='#'+source.id;
  head.before(box);caption.append(head,make('span','','四档应对'));box.append(caption,note,signal,anchor);
 }
 const toPrint=[];
 addEventListener('beforeprint',()=>many('.signal-fold:not([open])').forEach(box=>{toPrint.push(box);box.open=true}));
 addEventListener('afterprint',()=>toPrint.splice(0).forEach(box=>box.open=false));
 const defaults=originals.findIndex(r=>r[0].startsWith('D '));
 let selected=Math.max(0,defaults),component=0,groupIndex=0,imageIndex=0;
 const planDate=q('#five-line-plan-title').textContent.match(/\d{4}-\d\d-\d\d/)?.[0];
 gallery.classList.add('folio');
 const tabs=make('div','folio-tabs');tabs.setAttribute('aria-label','五组图解');tabs.setAttribute('role','group');
 const surface=make('div','folio-body');
 const old=make('div','old-covers');old.hidden=true;
 for(const n of many(':scope>.covers,:scope>.extras',gallery))old.append(n);
 gallery.append(old,tabs,surface);
 q('#all').setAttribute('aria-label','查看全部 '+sheets.length+' 张图解');
 const caption=make('span','folio-sub',' · '+sheets.length+' 张');q('h2',gallery).append(caption);
 const cards=toggles.map(([label],i)=>{
   const btn=bind('',()=>{groupIndex=i;imageIndex=0;render();history.replaceState(null,'',i===4?'#plan':'#review-image-gallery');track()});
   btn.append(make('span','',String(i+1).padStart(2,'0')),make('b','',label),make('small','',groups[i].length+' 张'));
   if(i===1){
    const short=make('b','compact-tab','地利');
    btn.setAttribute('aria-label',label);btn.append(short)
   }
   tabs.append(btn);return btn;
 });
 const originalLink=(hash,label)=>{const a=make('a','goto',label+' ↗');a.href=hash;return a};
 const cover=make('div','folio-cover');
 const media=make('button','folio-open');
 const toolbar=make('div','folio-tools'),captionText=make('span','');
 const next=bind('›',()=>step(1)),prev=bind('‹',()=>step(-1));
 next.setAttribute('aria-label','组内下一张');prev.setAttribute('aria-label','组内上一张');
 toolbar.append(prev,captionText,next);cover.append(media,toolbar);
 function step(delta){
  imageIndex=(imageIndex+groups[groupIndex].length+delta)%groups[groupIndex].length;
  updateImage()
 }
 function updateImage(){
  const items=groups[groupIndex],item=items[imageIndex],img=make('img');
  img.src=item.src;img.alt=item.title;img.width=item.size[0];img.height=item.size[1];
  media.replaceChildren(img,make('span','enlarge','放大原图 ↗'));
  media.setAttribute('aria-label','放大：'+item.title);
  media.onclick=()=>show(item.index);
  captionText.textContent=(imageIndex+1)+' / '+items.length+'　'+item.title;
  prev.disabled=next.disabled=items.length===1;
  many('[data-shot]',surface).forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.shot===imageIndex)));
  many('[data-set]',surface).forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.set===category(item))));
  drawShots()
 }
 function category(item){
  if(!item.key||item.title.includes('仓位节奏'))return '仓位节奏';
  if(item.title.includes('风险核查'))return '逐股风险';
  if(item.title.includes('天时七项'))return '环境核对';
  return item.title.includes('四档信号')?'分档信号':'计划总览'
 }
 function drawShots(){
  const shots=q('.shots',surface);if(!shots)return;
  const items=groups[groupIndex],bucket=category(items[imageIndex]);
  shots.replaceChildren();
  items.forEach((item,i)=>{
   if(groupIndex===4&&category(item)!==bucket)return;
   const b=bind(item.title.replace('四档信号 · ',''),()=>{imageIndex=i;updateImage();q('[data-shot="'+i+'"]',surface)?.focus({preventScroll:true})});
   b.dataset.shot=i;b.setAttribute('aria-pressed',String(imageIndex===i));shots.append(b)
  });
  if(groupIndex===4&&shots.children.length===1)shots.hidden=true;else shots.hidden=false;
 }
 function imageSet(){
  const strip=make('div','image-set');
  for(const title of new Set(groups[4].map(category))){
   const btn=bind(title,()=>{imageIndex=groups[4].findIndex(item=>category(item)===title);updateImage()});
   btn.dataset.set=title;strip.append(btn);
  }
  return strip
 }
 function rowItem(label,value,cls=''){
  const item=make('div',cls);item.append(make('dt','',label),make('dd','',value));return item
 }
 function plan(){
  const box=make('div','plan-panel');
  box.innerHTML='<div class="plan-date"><b>原稿预案</b><span></span><a href="#risk">逐股核查 ↗</a></div><h3></h3><p class="guard"></p><div class="pick"><label>方案<select aria-label="切换交易方案"></select></label><label class="stock-choose">个股<select aria-label="切换方案内个股"></select></label></div><div class="brief" aria-live="polite"></div>';
  q('.plan-date span',box).textContent=planDate||'下一交易日';
  q('h3',box).textContent=groups[4][0].title;
  q('.guard',box).textContent=q('#c15 [data-p="294"]').textContent.split('。').slice(0,2).join('。')+'。';
  const rule=q('#c15 .discipline');
  if(rule)q('.guard',box).after(make('p','plan-rule',rule.textContent));
  const select=q('select',box),stock=q('.stock-choose select',box),brief=q('.brief',box);
  originals.forEach(([theme,,name],i)=>select.add(new Option(theme+' · '+name,i)));
  select.value=selected;
  function display(){
   const [theme,stage,names,role,mode,size,entry,exit]=originals[selected];
   const name=names.split('、')[component],id=theme[0];
   const statement=make('div','plan-title');
   statement.append(make('strong','',name),make('span','',stage+' · '+role+' · '+mode));
   const list=make('dl','conditions');
   list.append(rowItem('原稿仓位',size),rowItem('买入条件',entry),rowItem('卖出条件',exit));
   const stockRisk=riskRows.find(r=>r[0]?.startsWith(name+' '));
   const invalid=many('#c15 [data-table="73"] tbody tr,#c15 [data-table="74"] tbody tr').map(row=>many('td',row).map(t=>t.textContent.trim())).find(r=>r[0][0]===id&&(r[0].includes(name)||['C','D'].includes(id)));
   if(invalid)list.append(rowItem(id==='E'||id==='F'?'失效条件':'核对条件',invalid[id==='E'||id==='F'?3:2],'caution'));
   if(stockRisk)list.append(rowItem('个股风险',stockRisk[3],'caution'));
   const buttons=make('div','plan-paths');
   const signal=signalHeads.find(h=>h.textContent.trim()[0]===id&&(h.textContent.includes(name)||['C','D'].includes(id)));
   if(signal){
    signal.id ||= 'signal-'+signal.dataset.p;
    buttons.append(originalLink('#'+signal.id,'查看四档信号'));
   }
   const edit=originalLink('#plan-edit','编辑本机计划');
   edit.onclick=()=>{many('tr',table).forEach((tr,i)=>tr.classList.toggle('selected-plan',i===selected+1));setTimeout(()=>{many('tbody tr',table)[selected]?.scrollIntoView({block:'center'})},60)};
   buttons.append(edit);
   brief.replaceChildren(statement,list,buttons);
  }
  function choose(){
   const names=originals[selected][2].split('、');stock.replaceChildren();
   names.forEach((name,i)=>stock.add(new Option(name,i)));
   q('.stock-choose',box).hidden=names.length<2;
   stock.value=component;display()
  }
  choose();
  function revealChart(){
   const [theme,,names]=originals[selected],name=names.split('、')[component];
   const match=theme[0]==='E'||(theme[0]==='F'&&name==='英洛华')?'英洛华双路径':theme[0]==='F'?'消费与安全抱团':name==='龙蟠科技'||['C','D'].includes(theme[0])?'中军与市场':'安全与锂电';
   const index=groups[4].findIndex(g=>g.title.endsWith(match));imageIndex=Math.max(0,index);updateImage()
  }
  select.onchange=()=>{selected=+select.value;component=0;choose();revealChart()};
  stock.onchange=()=>{component=+stock.value;display();revealChart()};
  return box;
 }
 function render(){
  cards.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===groupIndex)));
  const active=cards[groupIndex];
  tabs.scrollLeft+=active.getBoundingClientRect().left-tabs.getBoundingClientRect().left-(tabs.clientWidth-active.offsetWidth)/2;
  planLink.hidden=groupIndex===4;
  const shots=make('div','shots');
  if(groupIndex===4){
   const row=make('div','plan-grid');row.append(plan(),cover);
   surface.replaceChildren(imageSet(),shots,row)
  }else{
   const row=make('div','folio-grid'),side=make('div','reading-guide');
   const block=q('#'+toggles[groupIndex][1]);
   const texts=groupIndex===0?[q('#summary p'),q('#c2 p')]:many('p',block).slice(0,2);
   side.append(make('h3','',groups[groupIndex][0].title));
   for(const t of texts.filter(Boolean))side.append(make('p','',t.textContent));
   if(groups[groupIndex].length>1)side.append(shots);
   side.append(originalLink('#'+block.id,'阅读'+toggles[groupIndex][0]+'原文'));
   row.append(side,cover);surface.replaceChildren(row)
  }
  updateImage();
 }
 const signalTitle=many('#c15 h3').find(el=>el.textContent.startsWith('交易计划四档'));
 if(signalTitle)signalTitle.id ||= 'signal-checks';
 const planTitle=q('#c15 [data-p="293"]');planTitle.id='plan-edit';
 const planLink=make('a','plan-entry','交易计划 ↗');planLink.href='#plan';
 q('.line',gallery).insertBefore(planLink,q('#all'));
 const marker=make('span','plan-marker');marker.id='plan';gallery.prepend(marker);
 function jump(){
  if(location.hash==='#plan'||location.hash==='#review-image-gallery'){
   groupIndex=location.hash==='#plan'?4:0;imageIndex=0;render();gallery.scrollIntoView({block:'start'});track()
  }
  const target=document.getElementById(location.hash.slice(1));
  if(target?.closest('details')){target.closest('details').open=true;target.scrollIntoView()}
 }
 planLink.onclick=()=>{if(location.hash==='#plan')jump()};
 addEventListener('hashchange',jump);
 // Keep the editable cells in their original order: existing local drafts are positional.
 const editLabel=make('p','editing-note','本机草稿 · 点击表内内容即可修改，图集始终展示原稿。');
 table.before(editLabel);
 for(const [i,row] of many('tbody tr',table).entries()){
  many('[contenteditable]',row).forEach(cell=>cell.setAttribute('aria-label',originals[i][0]+' '+originals[i][2]+' '+cell.dataset.key))
 }
 const chapters=[['天时',['c1','c2','c4','c5','c9']],['地利',['c3','review-ladders','wave-review']],['题材',['c6','c7']],['阶段',['c11']],['个股与地位',['c8','c10','c13']],['模式与买卖点',['before']],['预案推演',['c12','paths']],['执行计划',['c15','plan-edit','signal-checks','c14']]];
 const directory=q('aside .toc');
 // Group the existing links without changing the long-form text or IDs.
 const shortcuts=make('div','chapters-fast');
 for(const [id,label] of [['review-image-gallery','复盘图集'],['plan','明日交易计划'],['risk','逐股风险核查']]){
  const link=make('a','',label);link.href='#'+id;shortcuts.append(link)
 }
 const oldLinks=many('a',directory);
 window.removeEventListener('scroll',update);
 directory.replaceChildren(q('.tocHead',directory),shortcuts);
 for(const [i,[text,ids]] of chapters.entries()){
  const chapter=make('details','chapter-jump');const summary=make('summary','',text);
  summary.prepend(make('small','',String(i+1).padStart(2,'0')));chapter.append(summary);
  for(const id of ids){
   const target=q('#'+id);if(!target)continue;
   const old=oldLinks.find(a=>a.hash==='#'+id);
   const a=make('a','',old?.lastChild.textContent||({before:'盘前核对',paths:'分支推演','plan-edit':'编辑计划表','signal-checks':'四档应对',c14:'研究补充与待确认信息'})[id]||text);a.href='#'+id;
   chapter.append(a)
  }
  directory.append(chapter);
 }
 q('#drawer .toc').replaceChildren(...[...directory.children].map(el=>el.cloneNode(true)));
 many('#drawer a').forEach(link=>link.onclick=()=>q('#drawer').close());
 const toc=many('a',directory);
 let tracked=null;
 function track(){
  q('#progress').style.width=100*scrollY/Math.max(1,document.documentElement.scrollHeight-innerHeight)+'%';
  const positions=toc.map(a=>[a,q(a.hash).getBoundingClientRect().top]).filter(([,top])=>top<=120).sort((a,b)=>b[1]-a[1]);
  const nearest=positions[0]?.[0]||toc[0];
  const link=nearest.closest('.chapters-fast')&&nearest.hash!=='#risk'&&positions.length?toc[groupIndex===4?1:0]:nearest;
  if(tracked===link)return;
  tracked=link;
  for(const a of toc)a.classList.toggle('here',a===link);
  const current=link.closest('details');
  if(current)current.open=true;
  many('details',directory).forEach(d=>d.classList.toggle('current',d===current));
  const b=link.getBoundingClientRect(),rect=directory.getBoundingClientRect();
  if(b.top<rect.top||b.bottom>rect.bottom)directory.scrollTop+=b.top-rect.top-rect.height/2;
 }
 render();jump();track();window.addEventListener('scroll',track,{passive:true});
})();
