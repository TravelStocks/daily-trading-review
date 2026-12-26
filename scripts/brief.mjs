const score = value => typeof value === 'string' && /^-?[\d,]+$/.test(value.trim())
  ? Number(value.replaceAll(',', '')) : NaN;
const fmt = n => n.toLocaleString('zh-CN');
const complete = (items, n) => items.length >= n &&
  new Set(items.slice(0,n).map(t => t.name)).size === n &&
  items.slice(0,n).every((t,i) => t.rank === i+1 && t.name && Number.isFinite(t.strength));

// The fixed sector sheet is not the full closing leaderboard. It can omit a top-three theme.
export function closingRanks(text, tables, baseline) {
  const top = text.match(/短线侠前五依次为([^。]+)/)?.[1];
  const sentence = top?.split('、').map((s,i) => {
    const match = s.trim().match(/^(.+?)\s*([+-]?[\d,]+)$/);
    return {rank:i+1, name:match?.[1], strength:score(match?.[2])};
  }) || [];
  const rows = tables.find(([h]) => h?.includes('名次') && h.includes('短线侠题材') && h.includes('15:00 强度'));
  const board = rows?.slice(1).map(row => ({
    rank:Number(row[rows[0].indexOf('名次')]),
    name:row[rows[0].indexOf('短线侠题材')],
    strength:score(row[rows[0].indexOf('15:00 强度')])
  })).sort((a,b)=>a.rank-b.rank) || [];
  const sources = [board, sentence, baseline?.topThemes || []];
  return sources.find(r => complete(r,5)) || sources.find(r => complete(r,3))?.slice(0,3) || [];
}

export function continuity(today, prior) {
  if (!complete(today,3) || !complete(prior,3)) return ['连续两日排名待核', '缺少同口径的收盘前三，暂不判断持续性。'];
  const shared = today.slice(0,3).filter(t => prior.slice(0,3).some(p=>p.name===t.name));
  if (!shared.length) return ['两日前三无重合', '今日前三均为新进，题材持续性仍待观察。'];
  const trends = shared.map(t=>{
    const p = prior.find(item=>item.name===t.name);
    const rank = p.rank === t.rank ? '仍居第 '+t.rank+' 名' : '排名由第 '+p.rank+' 名'+(p.rank>t.rank?'升至':'降至')+'第 '+t.rank+' 名';
    const change = p.strength === t.strength ? '强度持平于 '+fmt(t.strength)
      : '强度从 '+fmt(p.strength)+(p.strength>t.strength?' 降至 ':' 升至 ')+fmt(t.strength);
    return (shared.length === 1 ? '' : t.name)+rank+'，'+change+'。';
  });
  return [shared.length===1 ? '仅'+shared[0].name+'连续两天位居前三' : '连续两天前三：'+shared.map(t=>t.name).join('、'), ...trends];
}

export function dailyBrief({last, sections, today, prior, plan, expectations}) {
  const style = sections.find(s=>s.title.includes('市场风格'))?.text || '';
  const execution = sections.find(s=>s.title.includes('操作计划'))?.text || '';
  const weather = (style+' '+execution).match(/天时(极弱|偏弱|弱|极强|偏强|强|中性)/)?.[0];
  const phase = style.match(/按(?:新一轮)?(?:暴力)?(退潮|修复|主升|混沌|冰点|分歧|高潮)(?:期)?第([一二三四五六七八九十\d]+)天/);
  const timing = [weather?.slice(2),phase && '情绪周期：'+phase[1]+'期第'+phase[2]+'天'].filter(Boolean).join('，');
  const watch = [], plans = new Map();
  for (const [label,stage,names,role,mode,allocation,trigger] of plan?.slice(1) || []) {
    const [id,theme] = label.split(/\s+/);
    if (!theme) continue;
    const target = expectations?.slice(1).find(row=>row[0]===names);
    if (target && !['观察','等待'].includes(mode) && watch.length<3) {
      const sector = theme==='安全' && execution.includes('网络安全') ? '网安' : theme;
      const reason = target[3]?.replace(/[。；]$/,'') || trigger;
      let note = sector+stage+'，'+role+'。看'+reason+'。';
      if (role==='趋势锚' && reason==='回踩后收复，前排跟进' && target[4]==='缩量下探，放量回收')
        note=sector+stage+'的趋势核心，看回踩后能否放量收复、带动前排。';
      if (stage==='补涨' && reason==='恒宝分歧时仍有同组相随' && target[5]==='二进三板上确认')
        note=sector+'二板补涨候选。恒宝分歧时，看它能否带队晋级三板。';
      if (role==='穿越候选' && reason==='龙蟠与前排共振' && execution.includes('龙蟠科技为中军参照'))
        note=sector+stage+'的穿越候选，看中军龙蟠科技和前排能否同步走强。';
      watch.push([names,note]);
    }
    if (role==='默认') {
      plans.set(id,id+' '+names+(execution.includes('新增预算当前为 0')?'，新增预算为 0':''));
    } else if (!plans.has(id)) {
      const note = {
        '安全':execution.includes('网络安全') && execution.includes('低位新补涨') && '网安看回踩与补涨',
        '锂电':execution.includes('锂电与大盘强共振') && '锂电等大盘共振',
        '新线':mode==='观察' && '新题材只观察',
        '双属性':execution.includes('机器人与稀土趋势观察') && names+'看机器人与稀土',
        '抱团':role.includes('分开跟踪') && names.split('、').length+' 只抱团股分开跟踪'
      }[theme];
      plans.set(id,id+' '+(note || theme+'看'+names));
    }
  }
  const defaultId = plan?.slice(1).find(row=>row[3]==='默认')?.[0].split(/\s+/)[0];
  const main = plans.get(defaultId);
  plans.delete(defaultId);
  return {
    timing:phase ? timing : [weather,last.emotion_summary].filter(Boolean).join('，'),
    themes:continuity(today,prior),
    watch,
    trading:[main ? '默认 '+main : last.risk_focus_note,...plans.values()].filter(Boolean)
  };
}
