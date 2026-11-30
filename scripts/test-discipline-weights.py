"""Guard current mode emphasis without rewriting archived reviews."""
import re
import tempfile
import unittest
from pathlib import Path

from bs4 import BeautifulSoup
from daily_preflight import DISCIPLINE_LISTS, RISK_RULE, ROOT, apply


class DisciplineWeightsTest(unittest.TestCase):
    def check_weights(self, markup):
        soup = BeautifulSoup(markup, 'html.parser')
        rows = soup.select('[data-trading-category="primary"] .primary-mode-priority > li')
        self.assertEqual([row.select_one('strong').get_text() for row in rows], [
            '题材第一波主升二阶段连板龙', '龙头二波', '抱团龙', '补涨三板龙',
        ])
        weights = [int(row.select_one('b').get_text().rstrip('%')) for row in rows]
        self.assertEqual(weights, [50, 30, 15, 5])
        self.assertEqual(sum(weights), 100)
        note = soup.select_one('[data-trading-category="primary"]').get_text()
        self.assertIn('不是单笔仓位比例、账户配仓或开仓指令', note)
        self.assertIsNone(re.search(r'80%|12%|6%|2%|8[:：]2|6[:：]3[:：]1', note))

    def test_current_template(self):
        self.check_weights(DISCIPLINE_LISTS)
        self.assertIn('2026-11-28', DISCIPLINE_LISTS)

    def test_generation_preserves_history_and_is_idempotent(self):
        history = '<p id="original-note">历史原话：主模式80%，次模式20%。</p>'
        template = (ROOT / 'templates/operation-plan-module-template.html').read_text(encoding='utf-8')
        template = template.replace('{{DATE_ISO}}', '2026-11-30')
        for marker in ('PLAN_DEFAULTS_JSON', 'HOLDING_DEFAULTS_JSON'):
            template = template.replace('{{' + marker + '}}', '[]')
        with tempfile.TemporaryDirectory() as temp:
            page = Path(temp) / 'pages' / '2026-11-30.html'
            page.parent.mkdir()
            page.write_text('<html><head></head><body><main>' + history + template +
                            '</main></body></html>', encoding='utf-8')
            apply(page)
            first = page.read_text(encoding='utf-8')
            self.check_weights(first)
            self.assertIn(history, first)
            self.assertIn(RISK_RULE, first)
            apply(page)
            self.assertEqual(page.read_text(encoding='utf-8'), first)


if __name__ == '__main__':
    unittest.main()
