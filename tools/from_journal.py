"""Rebuild workflow `results` from journal.jsonl (same merge rules as the workflow) -> results.json + list of unverified shots."""
import json
import sys

rows = [json.loads(l) for l in open(sys.argv[1], encoding="utf-8")]
label = {r["key"]: r.get("label", "") for r in rows if r["type"] == "started"}
res = [(label.get(r["key"], ""), r["result"]) for r in rows if r["type"] == "result"]

captures = [x for l, x in res if isinstance(x, dict) and "shots" in x]
verify = {l.split(":", 1)[1]: x for l, x in res if l.startswith("verify:")}
adjud = {l.split(":", 1)[1]: x for l, x in res if l.startswith("adjudicate:")}


def clean(s):
    return {"hero": s.get("hero"), "dead": bool(s.get("dead")), "ult": bool(s.get("ult"))}


def diffs(a, b):
    d = []
    if a["mode"] != b["mode"] or len(a["ally"]) != len(b["ally"]) or len(a["enemy"]) != len(b["enemy"]):
        d.append("mode")
    for side in ("ally", "enemy"):
        for x, y in zip(a[side], b[side]):
            for k in ("hero", "dead", "ult"):
                if x.get(k) != y.get(k):
                    d.append(side + k)
    return d


out, pending = [], []
for cap in captures:
    for shot in cap["shots"]:
        fn = shot["png"].replace("\\", "/").split("/")[-1]
        base = {"png": shot["png"], "t": shot["t"], "url": cap["url"], "channel": cap.get("channel"),
                "height": cap.get("height")}
        ver = verify.get(fn)
        if ver is None:
            pending.append({**base, "shot": shot})
            continue
        if not ver["usable"]:
            out.append({**base, **shot, "rejected": ver.get("reason", "verifier")})
            continue
        d = diffs(shot, ver)
        final = {"mode": shot["mode"], "ally": [clean(s) for s in shot["ally"]], "enemy": [clean(s) for s in shot["enemy"]]}
        if d:
            adj = adjud.get(fn)
            if adj is None:
                pending.append({**base, "shot": shot, "verify": ver, "needs": "adjudicate"})
                continue
            if not adj["usable"]:
                out.append({**base, **shot, "rejected": adj.get("reason", "adjudicator")})
                continue

            def pick(side, i, s):
                A = shot[side][i]["hero"] if i < len(shot[side]) else None
                B = ver[side][i]["hero"] if i < len(ver[side]) else None
                return s["hero"] if s["hero"] in (A, B) else None
            final = {"mode": adj["mode"],
                     "ally": [{**clean(s), "hero": pick("ally", i, s)} for i, s in enumerate(adj["ally"])],
                     "enemy": [{**clean(s), "hero": pick("enemy", i, s)} for i, s in enumerate(adj["enemy"])]}
        out.append({**base, **final, "disputed": len(d)})

json.dump(out, open(sys.argv[2], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
json.dump(pending, open(sys.argv[3], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(f"captures={len(captures)} shots_done={len(out)} rejected={sum(1 for o in out if o.get('rejected'))} pending={len(pending)}")
