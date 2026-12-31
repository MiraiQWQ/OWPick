"""Regression tests for Counterwatch counter score extraction."""
import unittest
import json
import tempfile
from pathlib import Path
import update_data
from update_data import parse_counter_page, parse_counter_details, fetch_counters, counter_coverage_ok, dataset_status
from unittest.mock import patch


def row(slug, score, classes="group flex items-stretch"):
    return (f'<li><div class="{classes}">'
            f'<a href="/stats/overwatch/heroes/{slug}">'
            f'<span class="font-noodle">2</span>'
            f'<span class="text-lg tabular-nums leading-none text-primary">{score}</span>'
            '<span class="text-muted leading-none">≈ +5%</span></a>'
            f'<a href="/stats/overwatch/counters/{slug}">Counters</a>'
            '</div></li>')


class TierParserTests(unittest.TestCase):
    def test_hero_link_with_mode_query(self):
        def tier_row(slug, suffix=""):
            return (f'<tr class="tier-row border"><td><a href="/stats/overwatch/heroes/{slug}{suffix}">hero</a></td>'
                    '<td><abbr title="Overall win rate 53.6%. Very high confidence (44,950 tracked matches).">53.6%</abbr></td></tr>')
        html = '<div data-tier="S">' + tier_row("junker-queen", "?mode=6V6") + tier_row("torbjorn") + '</div>'
        self.assertEqual(update_data.parse_tier_page(html), {
            "junker-queen": {"wr": 53.6, "pr": None, "t": "S", "n": 44950},
            "torbjorn": {"wr": 53.6, "pr": None, "t": "S", "n": 44950},
        })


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

    def test_raw_matrix_mirrors_but_evidence_is_not_invented(self):
        html = row("mercy", "+2.7").replace(
            '<a href="/stats/overwatch/heroes/mercy">',
            '<a title="Mercy takes 8% of the kills traded with Ashe, and Ashe suffers 55% of the deaths while both are in play." href="/stats/overwatch/heroes/mercy">')
        ids=["ashe","mercy"];meta={h:{} for h in ids}
        with patch("update_data.fetch_page",return_value=(html,False)):
            m=fetch_counters(["ashe"],{"ashe":"ashe","mercy":"mercy"},ids,None,meta=meta)
        self.assertEqual(m["mercy"]["ashe"],2.7)
        self.assertEqual(m["ashe"]["mercy"],-2.7)
        self.assertEqual(meta["mercy"]["ashe"],[8.0,55.0,None,2.7])
        self.assertNotIn("mercy",meta["ashe"])

    def test_directional_samples_and_scores_survive_page_order(self):
        def detail(slug, score, duel, count):
            return row(slug, score).replace('<a href=',f'<a title="Hero takes {duel}% of the kills traded with opponent, and opponent suffers 55% of the deaths." href=',1).replace(
                '</a><a href="/stats/overwatch/counters/',f'<abbr title="{count} players contributed duel data for this rating">Confidence</abbr></a><a href="/stats/overwatch/counters/')
        pages={"ashe":detail("mercy","+2.7",8,100),"mercy":detail("ashe","-3.1",91,600)}
        ids=["ashe","mercy"]; keymap={x:x for x in ids}
        for order in [ids,ids[::-1]]:
            meta={h:{} for h in ids}; coverage={}
            with patch("update_data.fetch_page",side_effect=lambda slug,*args:(pages[slug],False)):
                m=fetch_counters(order,keymap,ids,None,meta=meta,coverage=coverage)
            self.assertEqual(meta["mercy"]["ashe"],[8.,55.,100,2.7])
            self.assertEqual(meta["ashe"]["mercy"],[91.,55.,600,-3.1])
            self.assertEqual(m["ashe"]["mercy"],-3.1)
            self.assertEqual(m["mercy"]["ashe"],3.1)
            self.assertEqual(coverage["observed"],2)

    def test_single_successful_page_with_all_opponents_cannot_pass_guard(self):
        ids=["ashe","mercy","winston","tracer","ana"]
        html="".join(row(h,"+1.0") for h in ids[1:])
        coverage={}
        with patch("update_data.fetch_page",return_value=(html,False)):
            m=fetch_counters(["ashe"],{h:h for h in ids},ids,None,coverage=coverage)
        self.assertTrue(all(m[h] for h in ids),"old nonempty-row guard would pass")
        self.assertFalse(counter_coverage_ok(m,ids,coverage))
        full={h:{x:1 for x in ids if x!=h} for h in ids}
        self.assertTrue(counter_coverage_ok(full,ids,{"pages":{h:4 for h in ids},"observed":20}))

    def test_new_batch_cannot_claim_retained_legacy_data_is_fresh(self):
        self.assertEqual(dataset_status({"updatedAt":"2026-12-29"},"maps",False,True,"2026-12-30"),
                         {"status":"retained","updatedAt":None})
        old={"datasetStatus":{"maps":{"status":"refreshed","updatedAt":"2026-12-29"}}}
        self.assertEqual(dataset_status(old,"maps",False,True,"2026-12-30"),
                         {"status":"retained","updatedAt":"2026-12-29"})
        self.assertEqual(dataset_status(old,"maps",True,True,"2026-12-30"),
                         {"status":"refreshed","updatedAt":"2026-12-30"})


    def test_main_entrypoint_rejects_incomplete_batch_without_overwriting(self):
        ids=["ashe","mercy","winston","tracer","ana"]
        roster=json.dumps([{"key":h,"name":h,"role":"damage"} for h in ids])
        sitemap="<urlset>"+"".join(f"<loc>https://www.counterwatch.gg/stats/overwatch/counters/{h}</loc>" for h in ids)+"</urlset>"
        def get(url):
            return sitemap if url.endswith("sitemap.xml") else roster
        def fetch(slug,*args,**kwargs):
            if slug!="ashe": raise RuntimeError("simulated network error")
            return "".join(row(x,"+1.0") for x in ids if x!=slug),False
        options=["update_data.py","--no-info","--no-maps","--no-synergy","--no-stats","--no-rank","--no-6v6"]
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/"data.json"
            old={"heroes":[{"id":h} for h in ids],"matrix":[[None if a==b else 1 for b in ids] for a in ids]}
            path.write_text(json.dumps(old))
            before=path.read_bytes()
            with patch.object(update_data,"HERE",folder),patch("sys.argv",options),patch.object(update_data,"get",side_effect=get),patch.object(update_data,"fetch_page",side_effect=fetch):
                self.assertEqual(update_data.main(),1)
            self.assertEqual(path.read_bytes(),before)
            self.assertFalse((Path(folder)/"data.js").exists())

    def test_main_entrypoint_writes_independent_schema_and_retained_status(self):
        ids=["ashe","mercy","winston","tracer","ana"]
        roster=json.dumps([{"key":h,"name":h,"role":"damage"} for h in ids])
        sitemap="<urlset>"+"".join(f"<loc>https://www.counterwatch.gg/stats/overwatch/counters/{h}</loc>" for h in ids)+"</urlset>"
        def get(url):
            return sitemap if url.endswith("sitemap.xml") else roster
        def fetch(slug,*args,**kwargs):
            # Both real pages contribute distinct sample counts.
            return "".join(row(x,"+1.0" if x<slug else "-1.0").replace('</a><a href="/stats/overwatch/counters/',f'<abbr title="{ids.index(slug)+100} players contributed duel data for this rating">Confidence</abbr></a><a href="/stats/overwatch/counters/') for x in ids if x!=slug),False
        options=["update_data.py","--no-info","--no-maps","--no-synergy","--no-stats","--no-rank","--no-6v6"]
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/"data.json"
            path.write_text(json.dumps({"heroes":[{"id":h} for h in ids],"maps":[{"id":"fixture-map"}]}))
            with patch.object(update_data,"HERE",folder),patch("sys.argv",options),patch.object(update_data,"get",side_effect=get),patch.object(update_data,"fetch_page",side_effect=fetch):
                self.assertIsNone(update_data.main())
            new=json.loads(path.read_text(encoding="utf-8"))
            self.assertEqual(new["counterMetaSource"]["5v5"],"observed")
            self.assertEqual(new["counterMeta"]["5v5"][0][1][2],101)
            self.assertEqual(new["counterMeta"]["5v5"][1][0][2],100)
            self.assertEqual(new["datasetStatus"]["counter5v5"]["status"],"refreshed")
            self.assertEqual(new["datasetStatus"]["maps"],{"status":"retained","updatedAt":None})
            self.assertEqual(new["datasetStatus"]["counter6v6"]["status"],"unavailable")
            self.assertIn("window.OWPICK_DATA", (Path(folder)/"data.js").read_text(encoding="utf-8"))



class RankMapTests(unittest.TestCase):
    def test_role_queue_discovery_and_filter_validation(self):
        page='<select id="filter-rq-select"><option value="2" data-title="Competitive - Role Queue"></option></select>'
        self.assertEqual(update_data.role_queue_code(page), "2")
        params={"input":"PC","map":"circuit-royal","region":"Americas","role":"All","rq":"2","tier":"Grandmaster"}
        body={"rates":{"selected":params.copy(),"rates":[{"id":"ashe","cells":{"winrate":"52.5%","pickrate":"4"}}]}}
        self.assertEqual(update_data.parse_official_map_rates(body,params,{"ashe":"ashe"}),{"ashe":(52.5,4.0)})
        body["rates"]["selected"]["map"]="all-maps"
        with self.assertRaises(ValueError):
            update_data.parse_official_map_rates(body,params,{"ashe":"ashe"})

    def test_delta_requires_three_matching_regions_and_distinguishes_missing(self):
        base=[{"ashe":(50,4),"dva":(48,6)}]*3
        maps=[{"ashe":(52,1)},{"ashe":(54,2)},{"ashe":(50,3)}]
        self.assertEqual(update_data.map_rank_delta(base,maps),{"ashe":[2.0,1,3]})
        self.assertEqual(update_data.map_rank_delta(base,maps[:2]),{})

    def test_rank_collection_is_rotated_and_versioned(self):
        page='<select id="filter-rq-select"><option data-title="Competitive - Role Queue" value="2"></option></select>'
        maps=[{"id":"circuit-royal"}]
        patches={"ashe":[{"k":"balance","m":"5v5","d":"2026-12-29"}]}
        calls=[]
        def fake(rq,rank,region,map_id,keymap):
            calls.append((rank,region,map_id))
            return {"ashe":(50 if map_id=="all-maps" else 52,3)}
        with patch("update_data.get",return_value=page):
            first=update_data.update_rank_maps(None,maps,{"ashe":"ashe"},["ashe"],patches,get_rates=fake)
            self.assertEqual(set(first["maps"]["circuit-royal"]),{"7"})
            second=update_data.update_rank_maps(first,maps,{"ashe":"ashe"},["ashe"],patches,get_rates=fake)
            self.assertEqual(set(second["maps"]["circuit-royal"]),{"6","7"})
            changed=update_data.update_rank_maps(second,maps,{"ashe":"ashe"},["ashe"],{"ashe":[{"k":"balance","m":"5v5","d":"2026-12-30"}]},get_rates=fake)
            self.assertEqual(set(changed["maps"]["circuit-royal"]),{"7"})
            self.assertEqual(changed["history"][0]["period"],"2026-12-29")


class NexonUpdateTests(unittest.TestCase):
    def test_update_data_preserves_existing_nexon_without_substituting_matrix(self):
        ids = ["ashe", "mercy", "winston", "tracer", "ana"]
        roster = json.dumps([{"key": h, "name": h, "role": "damage"} for h in ids])
        sitemap = "<urlset>" + "".join(f"<loc>https://www.counterwatch.gg/stats/overwatch/counters/{h}</loc>" for h in ids) + "</urlset>"
        def get(url):
            return sitemap if url.endswith("sitemap.xml") else roster
        def fetch(slug, *args, **kwargs):
            return "".join(row(x, "+1.0" if x < slug else "-1.0") for x in ids if x != slug), False
        options = ["update_data.py", "--no-info", "--no-maps", "--no-synergy", "--no-stats", "--no-rank", "--no-6v6"]
        nexon = {"source": "https://overwatch.nexon.com/hero/rate/reaper", "season": "s1", "date": "2026-12-31", "tiers": [{}] * 9}
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "data.json"
            path.write_text(json.dumps({"heroes": [{"id": h} for h in ids], "nexon": nexon}), encoding="utf-8")
            with patch.object(update_data, "HERE", folder), patch("sys.argv", options), patch.object(update_data, "get", side_effect=get), patch.object(update_data, "fetch_page", side_effect=fetch):
                self.assertIsNone(update_data.main())
            new = json.loads(path.read_text(encoding="utf-8"))
            self.assertEqual(new["nexon"], nexon)

    def test_update_nexon_publish_updates_both_json_and_js(self):
        from tools import update_nexon
        nexon = {"source": "https://overwatch.nexon.com/hero/rate/reaper", "season": "s2", "date": "2026-12-31", "tiers": [{}] * 9}
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            base = {"updated": "2026-12-30", "updatedAt": "2026-12-30T10:00:00+00:00", "heroes": [], "matrix": []}
            (root / "data.json").write_text(json.dumps(base), encoding="utf-8")
            (root / "data.js").write_text("// header\nwindow.OWPICK_DATA = " + json.dumps(base) + ";\n", encoding="utf-8")
            with patch.object(update_nexon, "ROOT", root):
                update_nexon.publish(nexon)
            j = json.loads((root / "data.json").read_text(encoding="utf-8"))
            js = (root / "data.js").read_text(encoding="utf-8")
            self.assertEqual(j["nexon"], nexon)
            self.assertEqual(j["updatedAt"], base["updatedAt"])
            self.assertTrue(js.startswith("// header\nwindow.OWPICK_DATA = "))
            self.assertEqual(json.loads(js.split("window.OWPICK_DATA = ")[1].rstrip(";\n")), j)

if __name__ == "__main__":
    unittest.main()
