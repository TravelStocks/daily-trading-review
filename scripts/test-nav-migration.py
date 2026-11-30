"""Check migration coverage and unchanged historical content against git HEAD."""
import json
import re
import subprocess
import tempfile
from pathlib import Path
from bs4 import BeautifulSoup
from daily_preflight import apply, upgrade, POLICY, ASSET_VERSION
from migrate_nav_preflight import projection

ROOT = Path(__file__).resolve().parents[1]


def original(path):
    return subprocess.check_output([
        'git', '-c', 'safe.directory=' + ROOT.as_posix(), 'show',
        '901ed3812508e7abfd9a3c15fb53c056becb698d:' + path,
    ], cwd=ROOT).decode('utf-8-sig')


def main():
    audit = json.loads((ROOT / 'site-audit.json').read_text(encoding='utf-8'))['nav_policy_migration']
    assert audit['invented_nav_records'] == 0
    scripts = []
    with tempfile.TemporaryDirectory() as temp:
        temp = Path(temp)
        script_file = temp / 'inline.json'
        for item in audit['pages']:
            page = ROOT / item['page']
            raw = page.read_text(encoding='utf-8')
            old = original(item['page'])
            assert projection(raw) == projection(old), page.name
            soup, before = BeautifulSoup(raw, 'html.parser'), BeautifulSoup(old, 'html.parser')
            # Private plan/holding defaults and all non-risk JSON retain their values.
            for node in before.select('script[type="application/json"]'):
                if node.has_attr('data-daily-preflight-defaults'):
                    continue
                assert any(node.get_text() == new.get_text() for new in soup.select('script[type="application/json"]')), page.name
            if item['status'] == 'upgraded':
                root = soup.select_one('[data-daily-preflight]')
                assert root['data-preflight-policy'] == POLICY
                seed = json.loads(root.select_one('[data-daily-preflight-defaults]').string)
                assert set(seed) <= {'targetDate', 'policyVersion', 'legacyV1'}, (page.name, seed)
                assert not root.select('[data-preflight-field="weeklyReturn"], [data-preflight-field="weeklyStatus"]')
                assets = soup.select('[data-daily-preflight-asset]')
                assert len(assets) == 3 and all(ASSET_VERSION in str(n) for n in assets)
                plan = next(s.string for s in soup.select('script') if 'const planField = ' in (s.string or ''))
                assert upgrade(plan) == plan
                assert "budget(r.budget,r)" in plan or "budget(row.budget,row)" in plan
                assert 'aria-readonly' in plan and '待核' in plan
                assert 'storageFailure()' in plan and 'NAV_STORAGE_GUARD_V2' in plan
                new_page = temp / 'pages' / page.name
                new_page.parent.mkdir(exist_ok=True)
                new_page.write_text(raw, encoding='utf-8')
                apply(new_page)
                updated = new_page.read_text(encoding='utf-8')
                assert projection(updated) == projection(raw), 'Historical content changed: ' + page.name
                # Archived pages can retain older checklist wording; current generation must be stable.
                apply(new_page)
                assert new_page.read_text(encoding='utf-8') == updated, 'Generator not idempotent: ' + page.name
            else:
                roots = soup.select('[data-operation-plan], [data-plan-preconditions], [data-holding-plan]')
                assert roots and all(r.has_attr('inert') and r.get('aria-disabled') == 'true' for r in roots)
                assert soup.select_one('[data-legacy-tools-notice]')
            for node in soup.select('script:not([src])'):
                if node.get('type') not in (None, 'text/javascript'):
                    continue
                scripts.append({'name': page.name, 'script': node.get_text()})
        script_file.write_text(json.dumps(scripts, ensure_ascii=False), encoding='utf-8')
        result = subprocess.run(['node', '-e', "const vm=require('node:vm'),fs=require('node:fs');JSON.parse(fs.readFileSync(process.argv[1],'utf8')).forEach(x=>new vm.Script(x.script,{filename:x.name}));", str(script_file)], capture_output=True)
        assert result.returncode == 0, result.stderr.decode()
    old_data = json.loads(original('site-data.json'))
    data = json.loads((ROOT / 'site-data.json').read_text(encoding='utf-8'))
    assert len(data) == len(old_data)
    for old, new in zip(old_data, data):
        assert new['risk_policy_version'] == POLICY
        for key, value in old.items():
            assert new.get(key) == value or (key in ('risk_summary', 'risk_focus_note') and new.get(key + '_legacy_v1') == value), key
    print(f"PASS migration: {len(audit['pages'])} historical pages preserved; {len(scripts)} inline scripts parsed; defaults, seeds, disabled tools, index data and idempotence")


if __name__ == '__main__':
    main()
