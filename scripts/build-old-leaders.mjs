import {readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=p=>readFileSync(path.join(root,p),'utf8');
const strip=html=>html.replace(/<!--leaders:start-->[\s\S]*?<!--leaders:end-->/g,'');
const write=(p,html)=>{if(html!==read(p))writeFileSync(path.join(root,p),html)};
const tag=(s)=>'<!--leaders:start-->'+s+'<!--leaders:end-->';
const safe=value=>JSON.stringify(value).replaceAll('<','\\u003c');

function block(snapshot,detail){
 const prefix=detail?'../':'./';
 const {archive,...data}=snapshot;
 return tag('<section class="ol-watch" id="old-leaders" aria-label="老龙头观察"'+(detail?'':' data-latest')+'>'+
  '<script type="application/json">'+safe(data)+'</script></section>'+
  '<link rel="stylesheet" href="'+prefix+'old-leaders.css?v=2"><script defer src="'+prefix+'old-leaders.js?v=2"></script>');
}

export function buildOldLeaders(base,record){
 const latest=Object.keys(base.days).sort().at(-1);
 if(!base.oldLeaders?.[latest])throw Error('先运行工作台 node scripts/refresh-old-leaders.mjs，缺少 '+latest+' 老龙头快照');
 const home=strip(read('index.html'));
 if(!home.includes('<section id="all-records"')||!home.includes('id="stocks"'))throw Error('找不到三板与档案之间的插入位置');
 write('index.html',home.replace('<section id="all-records"',()=>block(base.oldLeaders[latest],false)+'<section id="all-records"'));
 const snapshot=base.oldLeaders[record.date_iso];
 if(!snapshot)throw Error('日期页的同日观察数据缺失：'+record.date_iso);
 const html=strip(read(record.page_path));
 const pool=html.match(/<section\b[^>]*\bid="stock-pool"[^>]*>[\s\S]*?<\/section>/)?.[0];
 const table=html.match(/<table\b[^>]*>(?:(?!<\/table>)[\s\S])*?连板放量情况[\s\S]*?<\/table>(?:\s*<\/div>)?/i)?.[0];
 const anchor=pool||table;
 if(!anchor)throw Error('未识别同日个股表，请核对当日页面后再生成。');
 write(record.page_path,html.replace(anchor,()=>anchor+block(snapshot,true)));
 console.log('老龙头观察：首页 '+latest+'，完整复盘 '+record.date_iso);
}

if(path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const wb=path.resolve(process.argv[2]||path.join(root,'../daily-trading-workbench'));
 const base=JSON.parse(readFileSync(path.join(wb,'public/data/daily-baseline.json'),'utf8'));
 const record=JSON.parse(read('site-data.json')).sort((a,b)=>b.date_iso.localeCompare(a.date_iso))[0];
 buildOldLeaders(base,record);
}
