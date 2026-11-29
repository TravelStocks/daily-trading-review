"""Install daily risk questions and effective-budget hooks without changing drafts."""
import argparse
import json
import re
import shutil
from datetime import date
from html import escape
from pathlib import Path
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[1]
START = '<!-- DAILY_PREFLIGHT_START -->'
END = '<!-- DAILY_PREFLIGHT_END -->'
ASSET_VERSION = '20261129-nav-hwm-v2'
POLICY = 'nav-hwm-v2'
RISK_RULE = '当周单位净值高点回撤达到5%，暂停常规试错与计划外新开仓；仅盘前明确定义的冰点转暖强信号允许1至2成极小仓验证，全部例外合计不超过20%，不是每票20%；其他更严风控优先。单位净值须来自已剔除出入金影响、扣除费用的台账，周初净值计入高点，不能用账户余额或周初权益收益代替。周内回升不自动恢复常规预算。月亏15%保持谨慎，账户/退潮15%独立红线不能被例外豁免。旧v1保留但须按新口径复核，不推定历史净值或触发日期；新周重新核验，已有持仓按原退出计划管理。'
QUESTIONS = [
    ('weekly', '当周单位净值高点回撤有没有达到5%？', [('','待核'),('clear','旧口径未触线'),('hit','旧口径已触线')]),
    ('mindset', '我是不是急着回本，才想买得更早、买得更重？', [('','待核'),('steady','本人确认：不以回本驱动'),('urgent','有急于回本的心态')]),
    ('context', '天时和题材，是否支持这个买点及仓位？', [('','待核'),('supported','已核对：当前支持'),('unsupported','当前不支持')]),
]
DISCIPLINE_LISTS = """<section class="trading-discipline" id="trading-discipline" data-trading-discipline>
<h2>三份交易清单</h2>
<p class="discipline-date">个人执行纪律 · 2026-11-22更新 · 先过风控三问，再逐票归类</p>
<div class="discipline-grid">
<section class="discipline-column discipline-forbidden" data-trading-category="forbidden"><h3>禁忌清单</h3><p class="discipline-action">不新增开仓</p><ul>
<li><strong>抢反弹、抄底、切换</strong></li><li><strong>同身位PK</strong></li><li><strong>低身位卡高身位PK</strong></li>
</ul><ol class="discipline-four-stops"><li>不抢未定龙</li><li>不做被动跟风</li><li>不在弱天时左侧重仓</li><li>不为回本放宽纪律</li></ol><p>切换不再保留旧版“半成仓试错”例外。</p></section>
<section class="discipline-column discipline-limited" data-trading-category="limited"><h3>少做清单</h3><p class="discipline-action">严格筛选，条件写清</p><ul>
<li><strong>普通补涨</strong><span>仅确认地位的“补涨三板龙”列入主做，其余仍少做。</span></li>
<li><strong>监管反核</strong><span>若做，仅限首日，最多两成仓；更严限仓和周风控优先。</span></li>
<li><strong>绕异动</strong></li>
</ul></section>
<section class="discipline-column discipline-primary" data-trading-category="primary"><h3>主做清单</h3><p class="discipline-action">模式内确认，不自动放行</p><ol class="primary-mode-priority">
<li><span class="mode-priority-label">第一优先级 · 核心主攻 <b>80%</b></span><strong>题材第一波主升二阶段连板龙</strong><span>竞价超预期缺口；回封大单半路；板上连续大单进攻。</span></li>
<li><span class="mode-priority-label">第二优先级 · 重点关注 <b>12%</b></span><strong>龙头二波</strong><span>突破平台或反包板。</span></li>
<li><span class="mode-priority-label">第三优先级 · 次要关注 <b>6%</b></span><strong>抱团龙</strong><span>反包或突破平台，只做主动核心。</span></li>
<li><span class="mode-priority-label">第四优先级 · 严格择机 <b>2%</b></span><strong>补涨三板龙</strong><span>确认地位的三板买点，不延伸为四板盲接。</span></li>
</ol><p>主模式与次模式为8:2；次模式内部二波、抱团、补涨为6:3:1。80%、12%、6%、2%是模式侧重与重要程度，不是单笔仓位比例或开仓指令；风控与确认条件始终优先。</p></section>
</div>
<p class="discipline-threshold"><strong>1/4口径：</strong>连续进攻大单金额 ≥ 上方压单金额 × 1/4，仅作为准备排单信号；仍须同时核对题材、龙头地位、量能与失效条件，不是自动买入。</p>
<p class="discipline-check"><strong>逐票核对：</strong>标的 → 清单归类 → 依据与时点 → 买点及失效条件 → 新增预算。禁忌票新增预算0；少做须写清参与条件；未确认标待核。主做不等于无条件做。</p>
<p class="discipline-stop"><strong>当周单位净值高点回撤达到5%，暂停常规试错与计划外新开仓；仅严格核验的盘前冰点转暖强信号可合计1至2成验证，更严风控优先。</strong></p>
</section>
"""

CONTEXT_CHOICES = {
    'marketStage': [('', '待核'), ('falling', '下跌'), ('stabilizing', '企稳'), ('strengthening', '转强')],
    'themeContinuity': [('', '待核'), ('sustained', '有持续性'), ('broken', '持续性不足 / 已中断')],
    'themeReflow': [('', '待核'), ('confirmed', '回流已确认'), ('expected', '仅预期回流'), ('none', '未见回流'), ('ongoing', '持续走强，非回流节点')],
}

def select_field(key, label, choices):
    options = ''.join(f'<option value="{value}">{text}</option>' for value, text in choices)
    return f'<label>{label}<select data-preflight-field="{key}">{options}</select></label>'

def context_steps():
    return (
        '<p class="preflight-order">先分别判断大盘与短线情绪是在下跌、企稳还是转强，再核题材持续性与实际回流，最后决定龙头买点和仓位。指数与情绪共振下行时，不新开中高位连板接力仓；等待共同企稳或转强，不能因为看好龙头就忽略天时。医药、电力仅为防御观察方向，行业名称不能自动放行。净值回撤触发后常规预算0，例外须单独核准且总额不超过20%。</p>'
        '<div class="preflight-context-step"><h5>3.1 大盘：下跌、企稳还是转强？</h5>'
        '<p class="preflight-conclusion">结论：<span data-preflight-answer="market">待核</span></p>'
        '<p class="preflight-basis">依据：<span data-preflight-basis="market">待核</span></p></div>'
        '<div class="preflight-context-step"><h5>3.2 题材：有没有持续性和实际回流？</h5>'
        '<p class="preflight-conclusion">持续性：<span data-preflight-answer="themeContinuity">待核</span><br>回流：<span data-preflight-answer="themeReflow">待核</span></p>'
        '<p class="preflight-basis">依据：<span data-preflight-basis="theme">待核</span></p></div>'
        '<h5 class="preflight-decision-title">3.3 个股：以上证据是否支持龙头买点及仓位？</h5>'
    )

def context_editor():
    return (
        select_field('marketStage', '大盘状态', CONTEXT_CHOICES['marketStage'])
        + '<label>大盘与情绪依据 / 日期（分别写指数走势、量能；高标反馈、晋级与炸板、赚钱与亏钱效应。未确认标待核）<textarea data-preflight-field="marketBasis" rows="3"></textarea></label>'
        + select_field('themeContinuity', '题材持续性', CONTEXT_CHOICES['themeContinuity'])
        + select_field('themeReflow', '题材回流状态', CONTEXT_CHOICES['themeReflow'])
        + '<label>题材依据 / 日期（题材名称、逐日强弱、实际回流或未确认信号）<textarea data-preflight-field="themeBasis" rows="3"></textarea></label>'
    )

def discipline_review():
    return (DISCIPLINE_LISTS
        + '<article class="preflight-checklist-review"><header><h4>今日逐票清单核对</h4><button type="button" data-preflight-edit aria-expanded="false">编辑</button></header>'
        '<p class="preflight-conclusion">结论：<span data-preflight-answer="checklist">待核</span></p>'
        '<p class="preflight-basis">依据：<span data-preflight-basis="checklist">待核：逐票记录清单归类、依据与时点、买点及失效条件、预算；禁忌票预算0。</span></p>'
        '<div class="preflight-editor" hidden>'
        + select_field('checklistStatus', '核对结论', [('', '待核'), ('reviewed', '已逐票核对，禁忌票已剔除 / 仅零预算观察')])
        + '<label>逐票依据 / 日期（少做写条件，主做写买点，禁忌预算0；无计划时写明继续空仓）<textarea data-preflight-field="checklistBasis" rows="5"></textarea></label></div></article>')

def validate(values):
    if not isinstance(values, dict) or any(not isinstance(v,str) for v in values.values()):
        raise ValueError('Daily preflight must be a flat string dictionary')
    if values.get('policyVersion'):
        if values['policyVersion'] != POLICY or set(values) - {'targetDate', 'policyVersion', 'legacyV1'}:
            raise ValueError('Public NAV-v2 seeds may contain only targetDate, policyVersion and preserved legacyV1')
    if any(key in values for key in ('openingNav', 'peakNav', 'currentNav', 'navTriggeredOn', 'exceptionRecord')):
        raise ValueError('Private NAV and exception confirmations belong only in local browser storage')
    for prefix, _, choices in QUESTIONS:
        if values.get(prefix + 'Status','') not in dict(choices):
            raise ValueError('Invalid preflight status: ' + prefix)
    for key, choices in CONTEXT_CHOICES.items():
        if values.get(key, '') not in dict(choices):
            raise ValueError('Invalid preflight context field: ' + key)
    for key in ['targetDate', 'weeklyTriggeredOn']:
        if values.get(key):
            date.fromisoformat(values[key])
    if values.get('checklistStatus', '') not in ['', 'reviewed']:
        raise ValueError('Invalid checklist status')
    return values


def risk_editor():
    verified = [('', '待核'), ('verified', '已核验')]
    parts = ['<div class="preflight-risk-grid">']
    for key, label in [('openingNav', '周初单位净值（计入高点）'), ('peakNav', '截至核验时点周内最高单位净值'), ('currentNav', '当前单位净值（非账户余额）')]:
        parts.append(f'<label>{label}<input inputmode="decimal" data-preflight-field="{key}" autocomplete="off"></label>')
    parts.append('<label>净值核验日（与执行日一致）<input type="date" data-preflight-field="navAsOf"></label>')
    for key, label in [('cashflowStatus', '出入金已按份额法剔除影响'), ('feeStatus', '费用已计入净值，未重复扣除'), ('weekHistoryStatus', '完整周内净值及此前回撤记录已核'), ('navStatus', '以上净值数据已核验')]:
        parts.append(select_field(key, label, verified))
    parts.append('<label class="preflight-span-full">净值台账来源、时点及现金流/费用核对依据<textarea rows="3" data-preflight-field="navBasis"></textarea></label>')
    parts.append(select_field('historyTriggerStatus', '此前是否已按NAV触发（不能只看当前回撤）', [('', '待核'), ('clear', '完整台账确认此前未触发'), ('hit', '此前已触发，补充下列实际证据')]))
    parts.append('<label>新口径已核触发日（不得复制旧v1日期）<input type="date" data-preflight-field="navTriggeredOn"></label>')
    for key, label in [('historyPeakNav', '触发时周内高点NAV'), ('historyLowNav', '触发时NAV')]:
        parts.append(f'<label>{label}<input inputmode="decimal" data-preflight-field="{key}"></label>')
    parts.append('<label class="preflight-span-full">已核历史触发的台账来源和时点<textarea rows="2" data-preflight-field="historyTriggerBasis"></textarea></label>')
    parts.append(select_field('legacyStatus', '旧v1复核（有旧记录时必填）', [('', '旧口径未复核'), ('reviewed', '已另核完整NAV台账，未沿用旧收益/触发日期')]))
    parts.append(select_field('monthStatus', '月亏15%谨慎状态', [('', '待核'), ('clear', '未达15%'), ('caution', '已达15%，谨慎降档')]))
    for key, label in [('accountStatus', '账户15%独立红线'), ('retreatStatus', '退潮15%独立红线')]:
        parts.append(select_field(key, label, [('', '待核'), ('clear', '已核未触发'), ('hit', '已触发，新增预算0')]))
    parts.append('<label>扣除已有持仓/已占用风险后的可新增总上限（%）<input inputmode="decimal" data-preflight-field="stricterCap"></label>')
    parts.append(select_field('stricterStatus', '更严风控与总预算核验', [('', '待核'), ('reviewed', '已核验全部更严限制')]))
    parts.append('<label class="preflight-span-full">月度、账户、退潮及更严限仓依据<textarea rows="3" data-preflight-field="riskBasis"></textarea></label></div>')
    return ''.join(parts)


def exception_editor():
    return ('<section class="preflight-exception-grid"><h4>冰点转暖 · 受控例外</h4>'
        '<p>常规预算锁定不等于例外已获准。盘前记录冻结名单与额度，盘中逐项核验；全部例外合计不超过20%，已有占用与更严上限优先。</p>'
        '<label class="preflight-span-full">盘前强信号定义、失效条件与允许模式（不能只填标的名）<textarea rows="3" data-preflight-field="exceptionDefinition"></textarea></label>'
        '<div class="preflight-risk-grid preflight-span-full" data-exception-roster></div>'
        '<button type="button" data-exception-prepare>记录盘前定义与额度</button><p data-exception-record>尚无盘前记录；不得盘中补造。</p>'
        '<input type="hidden" data-preflight-field="exceptionRecord"><input type="hidden" data-preflight-field="exceptionSignalDate"><input type="hidden" data-preflight-field="exceptionSignalConfirmedAt"><input type="hidden" data-preflight-field="exceptionStrictConfirmedAt">'
        '<label>当日实际强信号及发生时点<textarea rows="3" data-preflight-field="exceptionSignalBasis"></textarea></label>'
        + select_field('exceptionSignalStatus', '当日冰点转暖强信号', [('', '未确认'), ('confirmed', '当日实际信号已确认')])
        + '<label>更严风控、已有占用与全账户例外总额依据<textarea rows="3" data-preflight-field="exceptionStrictBasis"></textarea></label>'
        + '<label>全账户已有例外占用（%，含其他计划；未知留空）<input inputmode="decimal" data-preflight-field="exceptionOccupied"></label>'
        + select_field('exceptionStrictStatus', '例外最终复核', [('', '未复核'), ('reviewed', '已核全部条件及总额，未绕过禁忌')])
        + '</section>')

def panel(day, values):
    blocks = []
    for i,(prefix,title,choices) in enumerate(QUESTIONS,1):
        options = ''.join(f'<option value="{key}">{label}</option>' for key,label in choices)
        if prefix == 'weekly':
            blocks.append('<article class="preflight-question"><header><h4>1. ' + title + '</h4><button type="button" data-preflight-edit aria-expanded="false">编辑</button></header><p data-preflight-answer="weekly">新口径待核</p><p data-preflight-basis="weekly">净值依据待核</p><div class="preflight-editor" hidden>' + risk_editor() + '</div></article>')
            continue
        blocks.append(
            f'<article class="preflight-question"><header><h4>{i}. {title}</h4><button type="button" data-preflight-edit aria-expanded="false">编辑</button></header>'
            + (context_steps() if prefix == 'context' else '')
            +
            f'<p class="preflight-conclusion">结论：<span data-preflight-answer="{prefix}">待核</span></p>'
            f'<p class="preflight-basis">依据：<span data-preflight-basis="{prefix}">待核</span></p>'
            '<div class="preflight-editor" hidden>'
            + (context_editor() if prefix == 'context' else '')
            + f'<label>{"买点及仓位综合结论" if prefix == "context" else "结论"}<select data-preflight-field="{prefix}Status">{options}</select></label>'
            + f'<label>{"龙头地位、买点、仓位上限、失效条件 / 日期" if prefix == "context" else "依据 / 核对日期"}<textarea data-preflight-field="{prefix}Basis" rows="3"></textarea></label></div></article>')
    seed = json.dumps(values,ensure_ascii=False).replace('<','\\u003c').replace('>','\\u003e').replace('&','\\u0026')
    return (START + f'<section class="daily-preflight" id="daily-preflight" data-daily-preflight data-preflight-policy="{POLICY}" data-review-date="{day}">'
            '<p class="preflight-motto" data-preflight-motto><strong>风控才是股市存活的生命线。</strong></p><p data-no-rebound-rule><strong>不要抢反弹，不要抄底。先问风控，再问心态，最后问买点与仓位；常规核验不能豁免周锁及独立红线。</strong></p>'
            '<h3>盘前必问 · 三项前置检查</h3><label class="preflight-date">预案执行日<input type="date" data-preflight-field="targetDate"></label>'
            + f'<p data-weekly-risk-rule>{RISK_RULE}</p>'
            + '<p class="preflight-migration-notice" data-preflight-migration></p><p class="preflight-risk-summary" data-preflight-risk-summary>待核：未加载新门禁或资料未核，不以原预算草稿开仓。</p>'
            + ''.join(blocks) + discipline_review() + exception_editor() + '<p class="preflight-result" data-preflight-result role="status">待核：常规及例外预算均未放行。</p>'
            '<p class="preflight-storage" data-preflight-storage></p>'
            f'<script type="application/json" data-daily-preflight-defaults>{seed}</script></section>' + END)

def harden_editor(script):
    if '// NAV_STORAGE_GUARD_V2' in script:
        return script
    marker = "  const root = document.querySelector('[data-operation-plan]');"
    if marker not in script:
        raise ValueError('Missing operation root for storage guard')
    before, plan = script.split(marker, 1)
    # Existing pages use a direct try/catch, older templates may use safeLocalSet.
    plan, count = re.subn(r"catch\s*\(error\)\s*\{\s*(?=if\s*\((?:hStatus|status)\)\s*(?:hStatus|status)\.textContent\s*=\s*'本地保存失败')", "catch (error) { window.dailyPreflight?.storageFailure(); ", plan)
    if count == 0 and 'dailyPreflight?.storageFailure()' not in plan:
        raise ValueError('No operation save failure handler was guarded')
    return before + marker + '\n  // NAV_STORAGE_GUARD_V2' + plan


def upgrade(script):
    if '// DAILY_PREFLIGHT_BUDGET_V2' in script:
        if 'dailyPreflight?.planChanged()' not in script:
            script = script.replace("    const input = event.target.closest('[data-preflight-budget-draft]');", "    if (event.target.matches('[data-plan-mode], [data-plan-stage], [data-plan-weather], [data-plan-role]')) window.dailyPreflight?.planChanged();\n    const input = event.target.closest('[data-preflight-budget-draft]');", 1)
            script = script.replace("if (cell.dataset.field === 'stock') render();", "if (['stock','theme','entry','failureAction'].includes(cell.dataset.field)) window.dailyPreflight?.planChanged();")
        return harden_editor(script)
    marker = 'const planField = (row, index, label, field) => '
    if script.count(marker) != 1:
        raise ValueError('Expected one plan field renderer')
    if '// DAILY_PREFLIGHT_BUDGET' not in script:
        line = next(line for line in script.splitlines() if marker in line)
        expression = line.split(marker,1)[1].rstrip().removesuffix(';')
        fallback = '<span class="plan-field-label">新增开仓预算</span><div class="plan-field-value" data-field="budget" aria-readonly="true">待核</div>'
        replacement = marker + "{ if (field === 'budget') return window.dailyPreflight?.field(row,index,label,field) ?? " + json.dumps(fallback,ensure_ascii=False) + "; return " + expression + "; };"
        script = script.replace(line, '  ' + replacement,1)
        script = script.replace("  root.addEventListener('input', event => {", "// DAILY_PREFLIGHT_BUDGET\n  window.addEventListener('daily-preflight-change', () => render());\n  root.addEventListener('input', event => {", 1)
    script = re.sub(r"window\.dailyPreflight\?\.budget\((r|row)\.budget\) \?\? '待核'", r'\1.budget', script)
    script, count = re.subn(r'\b(r|row)\.budget(?=,)', r"window.dailyPreflight?.budget(\1.budget,\1) ?? '待核'", script)
    if count != 1:
        raise ValueError(f'Expected one CSV budget value, got {count}')
    render_marker = 'const render = () => {'
    if script.count(render_marker) != 1:
        raise ValueError('Expected one plan renderer')
    script = script.replace(render_marker, render_marker + '\n    window.dailyPreflight?.register(rows);', 1)
    script = script.replace('// DAILY_PREFLIGHT_BUDGET', '''// DAILY_PREFLIGHT_BUDGET_V2
  root.addEventListener('change', event => {
    if (event.target.matches('[data-plan-mode], [data-plan-stage], [data-plan-weather], [data-plan-role]')) window.dailyPreflight?.planChanged();
    const input = event.target.closest('[data-preflight-budget-draft]');
    if (!input || input.disabled) return;
    const i = Number(input.dataset.index);
    if (!Number.isInteger(i) || !rows[i]) return;
    rows[i].budget = input.value; save(); render();
  });''', 1)
    script = script.replace("const ok = safeLocalSet(storageKey, JSON.stringify(rows));", "const ok = safeLocalSet(storageKey, JSON.stringify(rows));\n    if (!ok) window.dailyPreflight?.storageFailure();")
    # Changes to a stock or mode must immediately revoke stale effective budgets.
    script = script.replace('refreshPlanRhythm(cell);', "refreshPlanRhythm(cell);\n    window.dailyPreflight?.register(rows);\n    if (['stock','theme','entry','failureAction'].includes(cell.dataset.field)) window.dailyPreflight?.planChanged();")
    script = script.replace("selector.title = selector.value", "window.dailyPreflight?.register(rows);\n    selector.title = selector.value")
    return harden_editor(script)

def apply(page, values=None, source=None):
    page = Path(page)
    raw = source if source is not None else page.read_bytes().decode('utf-8-sig')
    soup = BeautifulSoup(raw,'html.parser')
    root = soup.select_one('[data-plan-preconditions]')
    if root is None:
        raise ValueError('Missing daily preconditions: ' + str(page))
    day = re.search(r'\d{4}-\d{2}-\d{2}',root.get('data-storage-key',''))
    if not day:
        raise ValueError('Missing dated prerequisite storage key')
    day = day[0]
    previous = soup.select_one('[data-daily-preflight-defaults]')
    if values is None:
        values = json.loads(previous.string) if previous else {}
    values = dict(validate(values))
    if values.get('policyVersion') != POLICY:
        legacy = {key: value for key, value in values.items() if key != 'targetDate'}
        values = {'targetDate': values.get('targetDate', ''), 'policyVersion': POLICY}
        if legacy:
            values['legacyV1'] = json.dumps(legacy, ensure_ascii=False)
    if not values.get('targetDate'):
        title = soup.title.get_text() if soup.title else ''
        target = re.search(r'\+\s*(\d{1,2})[./月](\d{1,2})',title)
        if target:
            month,daynum = map(int,target.groups())
            year = int(day[:4]) + (month < int(day[5:7]))
            values['targetDate'] = date(year,month,daynum).isoformat()
    scripts = [node for node in soup.select('script') if 'const planField = ' in (node.string or '')]
    if len(scripts) != 1:
        raise ValueError('Expected one operation-plan script')
    old = scripts[0].string
    new = upgrade(old)
    raw = raw.replace(old,new,1)
    raw = re.sub(re.escape(START)+r'.*?'+re.escape(END),'',raw,flags=re.S)
    raw = re.sub(r'<(?:link|script)\b[^>]*data-daily-preflight-asset[^>]*>(?:</script>)?','',raw)
    root_tag = re.search(r'<section\b[^>]*\bdata-plan-preconditions=[^>]*>',raw)
    if not root_tag:
        raise ValueError('Missing root insertion point')
    raw = raw[:root_tag.end()] + panel(day,values) + raw[root_tag.end():]
    asset_dir = page.parent.parent / 'assets'
    asset_dir.mkdir(exist_ok=True)
    for name in ['daily-preflight.js','daily-preflight.css','trading-discipline.css']:
        source = ROOT / 'assets' / name
        destination = asset_dir / name
        if source.resolve() != destination.resolve():
            shutil.copyfile(source,destination)
    link = f'<link rel="stylesheet" data-daily-preflight-asset href="../assets/daily-preflight.css?v={ASSET_VERSION}"><link rel="stylesheet" data-daily-preflight-asset href="../assets/trading-discipline.css?v={ASSET_VERSION}">'
    raw = raw.replace('</head>',link+'</head>',1)
    if 'data-daily-preflight-nav' not in raw:
        nav = re.search(r'<a\b[^>]*href="#plan-preconditions"[^>]*>',raw)
        if nav:
            raw = raw[:nav.start()] + '<a href="#daily-preflight" data-daily-preflight-nav>盘前必问 · 三项检查</a>' + raw[nav.start():]
    script_tag = f'<script data-daily-preflight-asset src="../assets/daily-preflight.js?v={ASSET_VERSION}"></script>'
    # Load after the forms exist, before the operation editor renders budgets.
    start = raw.rfind('<script',0,raw.index(new))
    raw = raw[:start] + script_tag + raw[start:]
    if 'data-preflight-plan-notice' not in raw:
        editor_tag = re.search(r'<div\b[^>]*data-operation-plan=[^>]*>',raw)
        if not editor_tag:
            editor_tag = re.search(r'<section\b[^>]*data-operation-plan=[^>]*>',raw)
        if not editor_tag:
            raise ValueError('Missing plan notice location')
        raw = raw[:editor_tag.end()] + '<p class="preflight-plan-notice" data-preflight-plan-notice>前置检查待核</p>' + raw[editor_tag.end():]
    page.write_bytes(raw.encode('utf-8'))
    return day


def sync_index_policy(site):
    """Update current index guidance while retaining old prose as attributed data."""
    site = Path(site)
    data_path = site / 'site-data.json'
    if not data_path.exists():
        return
    data = json.loads(data_path.read_text(encoding='utf-8-sig'))
    short_rule = '当周单位净值高点回撤达到5%，暂停常规试错与计划外新开仓；仅盘前定义且当日核准的冰点转暖强信号可合计1至2成验证，更严风控优先。'
    replacements = {
        '周亏5%触线当周新增预算为0；': short_rule,
        '周亏与心态须本人重新核对': '当周单位净值高点回撤与心态须本人重新核对',
    }
    def update(records):
        for record in records:
            record['risk_policy_version'] = POLICY
            for key in ('risk_summary', 'risk_focus_note'):
                old = record.get(key)
                if not isinstance(old, str):
                    continue
                new = old
                for a, b in replacements.items():
                    new = new.replace(a, b)
                if new != old:
                    record.setdefault(key + '_legacy_v1', old)
                    record[key] = new
    update(data)
    data_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    path = site / 'index.html'
    if path.exists():
        raw = path.read_text(encoding='utf-8-sig')
        marker = re.search(r'const records\s*=\s*', raw)
        if marker:
            records, end = json.JSONDecoder().raw_decode(raw[marker.end():])
            update(records)
            raw = raw[:marker.end()] + json.dumps(records, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c') + raw[marker.end()+end:]
        for a, b in replacements.items():
            # Existing static summary copies only; old JSON remains versioned above.
            before = raw[:raw.find('<script>', raw.find('<body'))]
            raw = before.replace(a, b) + raw[len(before):]
        notice = '<aside data-nav-policy-notice style="padding:14px 24px;border-block:1px solid #d4dfd9;background:#f1f7f4;color:#244d3e"><strong>风控口径更新 · 2026-11-29</strong><p>' + RISK_RULE + '</p><p>历史复盘及原预算仅为当时记录，不是现行开仓许可。</p></aside>'
        raw = re.sub(r'<aside\b[^>]*data-nav-policy-notice.*?</aside>', '', raw, flags=re.S)
        anchor = re.search(r'<main\b[^>]*>', raw) or re.search(r'<body\b[^>]*>', raw)
        if anchor:
            raw = raw[:anchor.end()] + notice + raw[anchor.end():]
        path.write_text(raw, encoding='utf-8')

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('pages',nargs='+',type=Path)
    parser.add_argument('--values',type=Path)
    args = parser.parse_args()
    values = json.loads(args.values.read_text(encoding='utf-8')) if args.values else None
    for page in args.pages:
        print(apply(page,values),page.name)
