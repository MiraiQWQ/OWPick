"""Regression tests for Counterwatch counter score extraction."""
import unittest
from update_data import parse_counter_page, parse_counter_details, fetch_counters
from unittest.mock import patch


def row(slug, score, classes="group flex items-stretch"):
    return (f'<li><div class="{classes}">'
            f'<a href="/stats/overwatch/heroes/{slug}">'
            f'<span class="font-noodle">2</span>'
            f'<span class="text-lg tabular-nums leading-none text-primary">{score}</span>'
            '<span class="text-muted leading-none">≈ +5%</span></a>'
            f'<a href="/stats/overwatch/counters/{slug}">Counters</a>'
            '</div></li>')


class CounterParserTests(unittest.TestCase):
    def test_legacy_and_new_markup(self):
        self.assertEqual(parse_counter_page(row("winston", "+5.9")), {"winston": 5.9})
        html = row("winston", "+5.9", "group flex flex-wrap items-stretch sm:flex-nowrap")
        html += row("orisa", "-0.4", "items-stretch sm:flex-nowrap group flex")
        self.assertEqual(parse_counter_page(html), {"winston": 5.9, "orisa": -0.4})

    def test_missing_score_is_not_taken_from_next_row(self):
        missing = '<li><div class="group flex items-stretch"><a href="/stats/overwatch/heroes/ana">Ana</a></div></li>'
        self.assertEqual(parse_counter_page(missing + row("mercy", "0.0")), {"mercy": 0.0})

    def test_non_counter_row_and_duplicate(self):
        html = row("ana", "9", "flex items-stretch") + row("winston", "+5.9") + row("winston", "-7.0")
        self.assertEqual(parse_counter_page(html), {"winston": 5.9})

    def test_evidence_is_from_the_same_row_and_neutral_is_not_missing(self):
        mercy = row("mercy", "+2.7").replace(
            '<a href="/stats/overwatch/heroes/mercy">',
            '<a title="Mercy takes 8% of the kills traded with Ashe, and Ashe suffers 55% of the deaths while both are in play." href="/stats/overwatch/heroes/mercy">')
        mercy = mercy.replace('</a><a href="/stats/overwatch/counters/mercy">', '<abbr title="Very high confidence: 2,123 players contributed duel data for this rating.">Very high</abbr></a><a href="/stats/overwatch/counters/mercy">')
        html = mercy + row("sigma", "±0.0")
        self.assertEqual(parse_counter_details(html), {"mercy": (2.7, [8.0,55.0,2123]), "sigma": (0.0,None)})
        self.assertEqual(parse_counter_page(html)["sigma"], 0)

    def test_mirroring_keeps_raw_and_evidence_in_one_direction(self):
        html = row("mercy", "+2.7").replace(
            '<a href="/stats/overwatch/heroes/mercy">',
            '<a title="Mercy takes 8% of the kills traded with Ashe, and Ashe suffers 55% of the deaths while both are in play." href="/stats/overwatch/heroes/mercy">')
        ids=["ashe","mercy"];meta={h:{} for h in ids}
        with patch("update_data.fetch_page",return_value=(html,False)):
            m=fetch_counters(["ashe"],{"ashe":"ashe","mercy":"mercy"},ids,None,meta=meta)
        self.assertEqual(m["mercy"]["ashe"],2.7)
        self.assertEqual(m["ashe"]["mercy"],-2.7)
        self.assertEqual(meta["mercy"]["ashe"],[8.0,55.0,None])
        self.assertEqual(meta["ashe"]["mercy"],[92.0,45.0,None])


if __name__ == "__main__":
    unittest.main()
