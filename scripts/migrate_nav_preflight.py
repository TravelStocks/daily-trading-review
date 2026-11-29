"""Upgrade supported tools; explicitly disable unsupported historical editors."""
import hashlib
import json
import re
from pathlib import Path
from bs4 import BeautifulSoup
from daily_preflight import apply, sync_index_policy, POLICY, RISK_RULE

ROOT = Path(__file__).resolve().parents[1]


def projection(raw):
    soup = BeautifulSoup(raw, 'html.parser')
    for node in soup.select('script, style, [data-daily-preflight], [data-daily-preflight-nav], [data-preflight-plan-notice], [data-nav-policy-notice], [data-legacy-tools-notice]'):
        node.decompose()
    return re.sub(r'\s+', ' ', soup.get_text(' ', strip=True)).strip()


def main():
    results = []
    for page in sorted((ROOT / 'pages').glob('*.html')):
        raw = page.read_bytes().decode('utf-8-sig')
        soup = BeautifulSoup(raw, 'html.parser')
        tools = soup.select('[data-operation-plan], [data-plan-preconditions]')
        if not tools:
            continue
        before = projection(raw)
        if soup.select_one('[data-plan-preconditions]') and sum('const planField = ' in (s.string or '') for s in soup.select('script')) == 1:
            apply(page)
            raw = page.read_bytes().decode('utf-8-sig')
            status = 'upgraded'
        else:
            status = 'disabled-legacy-editor'
            raw = re.sub(r'<aside\b[^>]*data-legacy-tools-notice.*?</aside>', '', raw, flags=re.S)
            def disable(match):
                tag = match[0]
                if 'data-nav-legacy-disabled' not in tag:
                    tag = tag[:-1] + ' inert aria-disabled="true" data-nav-legacy-disabled="true">'
                notice = '<aside data-legacy-tools-notice style="padding:16px;border:1px solid #bd9b60;background:#fff8e9"><strong>旧版执行工具已停用</strong><p>本表仅保留历史草稿。编辑、重置及导出均不作为现行执行工具；原本地记录未删除。</p><p>' + RISK_RULE + '</p></aside>'
                return notice + tag
            raw = re.sub(r'<(?:div|section)\b(?=[^>]*\bdata-(?:operation-plan|plan-preconditions|holding-plan)(?=[\s=>]))[^>]*>', disable, raw)
            # Keep historical tables readable, but never let initialization rewrite drafts.
            parsed = BeautifulSoup(raw, 'html.parser')
            for script in parsed.select('script:not([src])'):
                old = script.string or ''
                if 'data-operation-plan' not in old or 'navReadOnlyStorage' in old:
                    continue
                new = old.replace('localStorage.', 'navReadOnlyStorage.')
                new = 'const navReadOnlyStorage={getItem:key=>window.localStorage.getItem(key),setItem:(key,value)=>{if(!/^a-share-(?:operation-plan|holding-plan)-/.test(key))window.localStorage.setItem(key,value);},removeItem:key=>{if(!/^a-share-(?:operation-plan|holding-plan)-/.test(key))window.localStorage.removeItem(key);}};\n' + new
                raw = raw.replace(old, new, 1)
            check = BeautifulSoup(raw, 'html.parser')
            assert all(n.has_attr('inert') for n in check.select('[data-operation-plan], [data-plan-preconditions], [data-holding-plan]'))
            page.write_bytes(raw.encode('utf-8'))
        if 'data-nav-policy-notice' not in raw:
            notice = '<aside data-nav-policy-notice style="padding:12px 20px;border-bottom:1px solid #d4dfd9;background:#f1f7f4;color:#244d3e">现行风控按当周单位净值高点回撤核验。下文历史反思、原预案及旧口径记录原样保留，不代表当前许可，也不推定历史净值。</aside>'
            anchor = re.search(r'<main\b[^>]*>', raw) or re.search(r'<body\b[^>]*>', raw)
            raw = raw[:anchor.end()] + notice + raw[anchor.end():]
            page.write_bytes(raw.encode('utf-8'))
        after = projection(raw)
        if before != after:
            raise AssertionError('Historical text changed outside tools: ' + page.name)
        results.append({'page': page.relative_to(ROOT).as_posix(), 'status': status, 'historical_text_sha256': hashlib.sha256(after.encode()).hexdigest()})
    sync_index_policy(ROOT)
    audit_path = ROOT / 'site-audit.json'
    audit = json.loads(audit_path.read_text(encoding='utf-8-sig'))
    audit['nav_policy_migration'] = {'policy': POLICY, 'date': '2026-11-29', 'pages': results, 'invented_nav_records': 0}
    audit_path.write_text(json.dumps(audit, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    counts = {kind: sum(r['status'] == kind for r in results) for kind in ('upgraded', 'disabled-legacy-editor')}
    print(json.dumps(counts))


if __name__ == '__main__':
    main()
