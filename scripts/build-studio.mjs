import fs from 'node:fs';
import {closingRanks, dailyBrief} from './brief.mjs';
import {buildOldLeaders} from './build-old-leaders.mjs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const wb=path.resolve(process.argv[2]||path.join(repo,'../daily-trading-workbench'));

if(!fs.existsSync(path.join(wb,'app/recap-source.ts')))throw Error('Pass the path to the workbench checkout');
const require=createRequire(path.join(wb,'package.json'));
const ts=require('typescript');
const read=f=>fs.readFileSync(path.join(repo,f),'utf8');
const put=(f,v)=>{
 const out=path.resolve(repo,f);
 if(!out.startsWith(repo+path.sep))throw Error('Invalid destination '+f);
 const data=typeof v==='string'?v:JSON.stringify(v);
 if(!fs.existsSync(out)||fs.readFileSync(out,'utf8')!==data)fs.writeFileSync(out,data);
};
const markup=read('index.html');
const oldHome=markup.includes('<!-- HOME_FIXED_MODULES_START -->');
const indexed=JSON.parse(read('site-data.json')).sort((a,b)=>b.date_iso.localeCompare(a.date_iso));
const basis=JSON.parse(fs.readFileSync(path.join(wb,'public/data/daily-baseline.json'))), days=basis.days;
const source=fs.readFileSync(path.join(wb,'app/recap-source.ts'),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {recapSections,recapMetrics,recapPoints,plain,tables}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
for(const r of indexed)r.page_path=r.page_path.replaceAll('\\','/');
const last=indexed[0],date=last.date_iso, latest=read(last.page_path), reports=fs.readdirSync(path.join(repo,'pages')).filter(f=>f.endsWith('.html'));
const audit={review:reports.length,records:indexed.length,latest:date,baseline:Object.keys(days).sort().at(-1),corrected:[],missing:[],unindexed:[],dateGaps:{},coverage:{}};
const history=JSON.parse(read('assets/cycle-history.json'));
const byDate=new Map(history.days.map(d=>[d.date,d]));
const rankByDate=new Map();
const urlFor=r=>'https://travelstocks.github.io/daily-trading-review/'+r.page_path.split('/').map(encodeURIComponent).join('/');
const points=new Map(history.points.map(p=>[p.date+'|'+p.name,p]));
// Resolve the shared April link using the dated original rather than guessing from the generic file name.
for(const r of indexed){
 if(r.date_iso==='2026-04-16'&&r.page_path.includes('主线板块详细复盘')){
  const candidate=reports.find(p=>p.includes('2026年4月16日'));
  if(candidate&&read('pages/'+candidate).includes('2026-04-16')){
   audit.corrected.push({date:r.date_iso,from:r.page_path,to:'pages/'+candidate});
   r.page_path='pages/'+candidate;r.title=candidate.slice(0,-5);
  }
 }
 if(!fs.existsSync(path.join(repo,r.page_path))){audit.missing.push(r.page_path);continue}
 const html=read(r.page_path), day=r.date_iso, prior=byDate.get(day);
 const url=urlFor(r);
 rankByDate.set(day,closingRanks(plain(html),tables(html),days[day]));
 const parts=recapSections(html);
 const changed=audit.corrected.some(x=>x.date===day);
 const sections=parts.length?parts:!changed&&prior?.sections?.length?prior.sections:[{title:'复盘原文',text:plain(html.split(/<body[^>]*>/i).at(-1).split('</body>')[0])}];
 byDate.set(day,{...(!changed&&prior),date:day,title:r.title,url,label:r.emotion_label,summary:r.emotion_summary,updatedAt:r.updated_at,sections,metrics:{...(!changed&&prior?.metrics),...recapMetrics(html,day)}});
 for(const p of recapPoints(html,day,url)){
  const id=p.date+'|'+p.name, prev=points.get(id);
  if(p.date===day||!prev)points.set(id,p)
 }
}
audit.unindexed=reports.filter(f=>!indexed.some(r=>r.page_path==='pages/'+f));
const previousDate=days[date]?.previousDate;
if(audit.missing.length)throw Error('Missing archive pages: '+audit.missing.join(', '));
const latestTables=tables(latest);
const existing=fs.existsSync(path.join(repo,'edition.js'))?read('edition.js').match(/^window\.edition=(.*?);?\s*$/s):null;
const saved=existing?JSON.parse(existing[1]):null;
const approved=saved?.rows?.[0]?.date_iso===date?saved:null;
const prior=rankByDate.get(previousDate)?.length?rankByDate.get(previousDate):approved?.prior||closingRanks('',[],days[previousDate]);
const leaders=(rankByDate.get(date)?.length?rankByDate.get(date):approved?.leaders||[]).slice(0,5);
// Only reconcile complete rankings sourced on that date. Never infer a rank from the fixed sector sheet.
for(const [day,ranks] of rankByDate){
 if(ranks.length<5)continue;
 for(const [short,full] of [['电池','锂电池'],['稀土','稀土永磁']]){
  const match=ranks.find(t=>t.name===full);
  if(match&&points.get(day+'|'+short)?.strength===match.strength)points.delete(day+'|'+short);
 }
 for(const t of ranks.slice(0,5)){
   const key=day+'|'+t.name,old=points.get(key);
   points.set(key,{...(old?.sourceDate===day?old:{}),...t,date:day,raw:String(t.strength),state:old?.state||'',sourceDate:day,url:byDate.get(day).url});
 }
}
const market=Object.keys(days).sort().map(d=>{
 const day=days[d], data=Object.fromEntries(day.sections.find(x=>x.id==='market')?.rows.map(([k,v])=>[k,v])||[]);
 const index=day.sections.find(x=>x.id==='indices')?.rows.find(row=>row[0]==='沪指');
 const row={date:d,close:index?.[1],change:index?.[2],amount:data['沪深成交额'],limit:data['涨停家数'],down:data['跌停家数'],ratio:data['封板率'],premium:data['昨日涨停表现'],multi:data['昨日连板表现'],height:day.highest?.count};
 const gaps=Object.keys(row).filter(k=>row[k]==null);
 if(gaps.length)audit.dateGaps[d]=gaps;
 return row
});
const ladder=basis.oldLeaders?.[date]?.ladder?.map(r=>[r.name,r.theme||'题材待核',r.boards+'板',r.ratio==null?'量比待核':r.ratio.toFixed(2)+'倍'])||
 (latestTables.find(t=>t[0]?.includes('连板放量情况'))?.slice(1).map(r=>[r[1],r[0],r[2],r[5]])||[]).filter(r=>parseInt(r[2],10)>=3);
const stockPlan=latestTables.find(t=>t[0]?.includes('仓位')&&t[0].includes('个股')&&t[0].includes('地位'));
if(!stockPlan&&!approved?.brief&&!latest.includes('id="stock-pool"'))throw Error('未识别新复盘版式，保留现有首页并检查个股表。');
const brief=(!stockPlan&&approved?.brief)||dailyBrief({last,sections:byDate.get(date).sections,today:leaders,prior,plan:stockPlan,
 expectations:latestTables.find(([h])=>h?.[0]==='标的'&&h[3]?.includes('转强确定'))});
const sheets=JSON.parse(latest.match(/const sheets=(\[.*?\]);<\/script>/s)?.[1]||'[]');
if(!sheets.length)for(const img of latest.matchAll(/<img\b[^>]*\bsrc="(\.\.\/assets\/review-images\/[^"]+)"/g))sheets.push({src:img[1]});
for(const s of sheets)if(!fs.existsSync(path.join(repo,'pages',s.src)))throw Error(s.src);
audit.coverage={sheets:sheets.length,stocks:stockPlan?.length-1,top:leaders,ladder:ladder.length,objective:market.length,history:byDate.size};
if(audit.corrected.length){
 const source=read('site-data.json');
 const original=JSON.parse(source);
 for(const change of audit.corrected){
  const target=original.find(r=>r.date_iso===change.date);
  const record=indexed.find(r=>r.date_iso===change.date);
  target.page_path=record.page_path.replaceAll('/','\\');target.title=record.title;
 }
 put('site-data.json',JSON.stringify(original,null,2).replaceAll('\n',source.includes('\r\n')?'\r\n':'\n')+source.match(/\s*$/)[0]);
}
put('assets/cycle-history.json',{...history,latest:date,days:[...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date)),points:[...points.values()]});
const keys=['date_iso','summary_headline','title','page_path','intro','emotion_label','emotion_summary','main_line_focus','core_focus_note','tomorrow_focus_note','risk_focus_note','board_tags','core_stock_list','status_tags','has_reflection'];
const rows=indexed.map(r=>Object.fromEntries(keys.map(k=>[k,r[k]])));
put('edition.js','window.edition='+JSON.stringify({rows,market,leaders,ladder,brief,previousDate,prior,updated:basis.updatedAt})+';');

// The old generator may have written another full portal. Retain its knowledge modules
// but keep the published home and user preference keys independent of its layout.
const portal=oldHome?markup:read('archive-tools.html');
const library=oldHome?markup:read('library.html');
const features=library.split('<!-- HOME_FIXED_MODULES_START -->')[1]?.split('<!-- HOME_FIXED_MODULES_END -->')[0];
const calcStart=library.indexOf('<section class="limit-up-calculator-panel"');
const calcEnd=library.indexOf('</script>',calcStart)+9;
const notice=library.match(/<aside data-nav-policy-notice[\s\S]*?<\/aside>/)?.[0];
if(!features||!notice||calcStart<0||calcEnd<9)throw Error('Knowledge source is incomplete');
const lib=read('templates/studio-library.html').replace('<!--NOTICE-->',()=>notice)
 .replace('<!--FIXED-->',()=>'<!-- HOME_FIXED_MODULES_START -->'+features+'<!-- HOME_FIXED_MODULES_END -->')
 .replace('<!--CALC-->',()=>library.slice(calcStart,calcEnd));
put('library.html',lib.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,''));
let advanced=oldHome?portal.slice(0,portal.indexOf('<!-- HOME_FIXED_MODULES_START -->'))+
 portal.slice(portal.indexOf('<!-- HOME_FIXED_MODULES_END -->')+'<!-- HOME_FIXED_MODULES_END -->'.length,calcStart)+portal.slice(calcEnd):portal;
advanced=advanced.replace(/<title>.*?<\/title>/,'<title>高级筛选与回顾 · 每日 A 股复盘</title>')
 .replace(/<h1>每日A股复盘<\/h1>/,'<h1>高级筛选与回顾</h1>')
 .replace(/<div class="hero-copy">[\s\S]*?<\/div>/,'<div class="hero-copy"><a href="./">收盘概览</a>　<a href="./library.html">知识与工具</a>　<a href="./operation-emotion.html">操作与情绪</a></div>')
 .replace(/const records = \[.*?\];\s*\n/,()=> 'const records = '+JSON.stringify(indexed)+';\n')
 .replace(/(<span>累计复盘<\/span><strong>)[^<]+/,(_,a)=>a+indexed.length)
 .replace(/(<span>最新日期<\/span><strong>)[^<]+/,(_,a)=>a+date.replaceAll('-','.'))
 .replace(/(<span>含反思复盘<\/span><strong>)[^<]+/,(_,a)=>a+indexed.filter(r=>r.has_reflection).length)
 .replace(/<script [^>]*src="assets\/trading-workspace.js"[^>]*><\/script>/g,'');
const assets=(prefix,kind)=>'<link rel="stylesheet" href="'+prefix+'studio.css"><link rel="stylesheet" data-studio="'+kind+'" href="'+prefix+kind+'.css">';
function attach(source,prefix,kind,js=true){
 if(source.includes('data-studio="'))return source;
 return source.replace('</head>',()=>assets(prefix,kind)+'</head>').replace('</body>',()=>
  (js?'<script src="'+prefix+kind+'.js"></script>':'')+'</body>');
}
put('archive-tools.html',attach(advanced,'./','archive',false));
put('operation-emotion.html',attach(read('operation-emotion.html'),'./','archive',false)
 .replace('href="index.html">返回首页','href="index.html">收盘概览</a><a class="btn" href="library.html">知识与工具'));
for(const page of reports){
 const path='pages/'+page,src=read(path);
 const enhanced=src.includes('const sheets=')&&src.includes('data-p="294"')&&src.includes('id="risk"')&&src.includes('data-table="75"');
 const html=attach(src,'../',enhanced?'detail':'archive');
 if(!html.includes('data-studio="'))throw Error('Unrecognized document: '+page);
 put(path,html);
}
const site=JSON.parse(read('site-audit.json'));
if(site.latest_date!==date){
 site.previous_validation={date:site.latest_date,result:site.latest_validation};
 site.latest_validation={detail_page_exists:true,missing_count:audit.missing.length,images:sheets.length,plan_rows:stockPlan?.length-1};
}
for(const r of indexed){
 const old=site.records[r.date_iso]||{};
 site.records[r.date_iso]={...old,title:r.title,source_docx:r.source_docx,page_path:r.page_path.replaceAll('/','\\')};
}
site.record_count=indexed.length;site.latest_date=date;
site.studio={pages:reports.length,archive:indexed.length,baseline:audit.baseline,reference:'library.html'};
if(JSON.stringify(JSON.parse(read('site-audit.json')))!==JSON.stringify(site)){
 site.generated_at=new Date().toISOString();
 put('site-audit.json',JSON.stringify(site,null,2));
}
put('index.html',read('templates/studio-home.html'));
buildOldLeaders(basis,last);
console.log(JSON.stringify({date,pages:reports.length,...audit.coverage,missing:audit.missing.length,corrected:audit.corrected}));
