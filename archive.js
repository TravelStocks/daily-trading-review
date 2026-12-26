(()=>{
 const gallery=document.getElementById('review-image-gallery');
 if(!gallery)return;
 const labels=['天时','地利与题材','个股','龙头预案','交易计划'];
 let nav=gallery.querySelector('.rig-nav');
 const groups=[...gallery.querySelectorAll('.rig-module')];
 // The Dec 24 reader owns the zoom dialog and indexes its buttons positionally.
 if(!nav && gallery.querySelector('.covers') && typeof sheets!=='undefined' && typeof show==='function'){
  if(!sheets.length)return;
  nav=document.createElement('nav');nav.className='rig-nav';
  gallery.querySelector('.line').after(nav);
  const tray=document.createElement('div');tray.className='rig-groups';
  nav.after(tray);
  labels.forEach((title,i)=>{
   const block=document.createElement('div');
   block.id='gallery-'+(i+1);block.className='rig-module';
   const link=document.createElement('a');link.href='#'+block.id;link.textContent=title;nav.append(link);
   const images=document.createElement('div');images.className='rig-images';
   block.append(images);groups.push(block);tray.append(block);
  });
  let group=0;
  for(const [i,sheet] of sheets.entries()){
   if(sheet.key)group=Number(sheet.key.slice(0,2))-1;
   if(!groups[group])return;
   const button=document.createElement('button');button.type='button';button.className='rig-image';
   const img=document.createElement('img');img.alt=sheet.title;img.src=sheet.src;img.loading='lazy';
   const caption=document.createElement('span');caption.textContent=sheet.title;
   button.append(img,caption);button.onclick=()=>show(i);
   groups[group].firstElementChild.append(button);
  }
  gallery.querySelectorAll('.covers,.extras').forEach(n=>n.hidden=true);
 }
 if(!nav || groups.length!==5)return;
 const links=[...nav.querySelectorAll('a')];
 if(!groups.every(g=>links.some(a=>a.hash==='#'+g.id)))return;
 const selected=()=>groups.find(g=>location.hash==='#'+g.id);
 function display(active){
  for(const block of groups)block.hidden=active!==block;
  for(const a of links){
   if(a.hash==='#'+active.id)a.setAttribute('aria-current','true');
   else a.removeAttribute('aria-current');
  }
 }
 gallery.classList.add('archive-gallery');
 nav.setAttribute('aria-label','复盘图解分组');
 links.forEach(link=>link.addEventListener('click',event=>{
  if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  event.preventDefault();
  display(document.getElementById(link.hash.slice(1)));
  history.replaceState(null,'',link.hash);
 }));
 display(selected()||groups[0]);
 window.addEventListener('hashchange',()=>{const block=selected();if(block){display(block);nav.scrollIntoView()}});
 window.addEventListener('beforeprint',()=>groups.forEach(g=>g.hidden=false));
 window.addEventListener('afterprint',()=>display(selected()||groups[0]));
})();
