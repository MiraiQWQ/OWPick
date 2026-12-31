#!/usr/bin/env python3
"""OWPick 数据更新脚本（只用 Python 标准库）。

- 英雄名单 / 职业：OverFast API (https://overfast-api.tekrop.fr)
- 克制分数：Counterwatch 对局统计 (https://www.counterwatch.gg/stats/overwatch/counters)
  分数含义：M[a][b] > 0 表示统计指数占优，不等于直接克制或胜率。matrix 是 5v5，matrix6 是 6v6。
- 英雄强度：Counterwatch 梯队榜（胜率已向 50% 收缩、出场率、梯队），5v5 和 6v6 各一份。

用法:
    python update_data.py                 # 生成 data.js 和 data.json
    python update_data.py --cache DIR     # 复用 DIR 里 12 小时内下载过的页面
生成的 data.json 可以放到 GitHub 等任意可公开访问的地址，在网页「设置」里填上该地址即可联网更新。
"""
import argparse
import datetime
import html as html_lib
import json
import os
import re
import sys
import time
import urllib.request
import urllib.parse
import math

UA = "Mozilla/5.0 (OWPick personal tool)"
OVERFAST = "https://overfast-api.tekrop.fr"
CW = "https://www.counterwatch.gg"
HERE = os.path.dirname(os.path.abspath(__file__))

# 国服译名（OverFast 只有繁体台服名；这里没有的新英雄会先用台服名）
CN = {
    "ana": "安娜", "anran": "安燃", "ashe": "艾什", "baptiste": "巴蒂斯特", "bastion": "堡垒",
    "brigitte": "布丽吉塔", "cassidy": "卡西迪", "dmon": "D.Mon", "doctrine": "血律", "domina": "金驭",
    "doomfist": "末日铁拳", "dva": "D.Va", "echo": "回声", "emre": "埃姆雷", "freja": "弗蕾娅",
    "genji": "源氏", "hanzo": "半藏", "hazard": "骇灾", "hudson": "哈德逊", "illari": "伊拉锐",
    "jetpack-cat": "飞天猫", "junker-queen": "渣客女王", "junkrat": "狂鼠", "juno": "朱诺",
    "kiriko": "雾子", "lifeweaver": "生命之梭", "lucio": "卢西奥", "mauga": "毛加", "mei": "美",
    "mercy": "天使", "mizuki": "瑞稀", "moira": "莫伊拉", "orisa": "奥丽莎", "pharah": "法老之鹰",
    "ramattra": "拉玛刹", "reaper": "死神", "reinhardt": "莱因哈特", "roadhog": "路霸",
    "shion": "死怨", "sierra": "西拉", "sigma": "西格玛", "sojourn": "索杰恩",
    "soldier-76": "士兵：76", "sombra": "黑影", "symmetra": "秩序之光", "torbjorn": "托比昂",
    "tracer": "猎空", "vendetta": "斩仇", "venture": "探奇", "widowmaker": "黑百合",
    "winston": "温斯顿", "wrecking-ball": "破坏球", "wuyang": "无漾", "zarya": "查莉娅",
    "zenyatta": "禅雅塔",
}

# 统计样本不足时的人工估算（按技能推断，分数刻意保守）。a 对 b 的分数，正数 = a 克 b
MANUAL = {
    "hudson": {
        "tracer": 3, "genji": 3, "venture": 2, "sombra": 2, "shion": 2, "anran": 2,
        "pharah": -4, "echo": -3, "widowmaker": -3, "ashe": -3, "sojourn": -2,
        "freja": -2, "junkrat": -2, "cassidy": -1,
    },
}


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8")


def norm(s):
    return s.replace("-", "")


def parse_counter_details(html):
    """返回 {slug: (统计指数, [对手占击杀交换比例%, 本页英雄占双方团战死亡比例%, 玩家数] 或 None)}。
    指数混合经过中心化的对拼与团战数据，原始比例只用于判断方向是否一致，不可直接当胜率。
    """
    out = {}
    for row in re.finditer(r'<li\b[^>]*>\s*<div\b[^>]*\bclass="([^"]*)"[^>]*>(.*?)</li\s*>', html, re.S):
        if not {"group", "flex", "items-stretch"}.issubset(row[1].split()):
            continue
        hero = re.search(r'<a\b([^>]*\bhref="/stats/overwatch/heroes/([a-z0-9-]+)"[^>]*)>(.*?)</a\s*>', row[2], re.S)
        if not hero or hero[2] in out:
            continue
        for score in re.finditer(r'<span\b[^>]*\bclass="([^"]*)"[^>]*>\s*([+\-±]?\d+(?:\.\d+)?)\s*</span\s*>', hero[3]):
            if "leading-none" not in score[1].split():
                continue
            value = float(score[2].replace("±", ""))
            title = re.search(r'\btitle="([^"]*)"', hero[1])
            tip = html_lib.unescape(title[1]) if title else ""
            duel = re.search(r'takes\s+(\d+(?:\.\d+)?)%\s+of the kills traded with', tip, re.I)
            deaths = re.search(r'suffers\s+(\d+(?:\.\d+)?)%\s+of the deaths', tip, re.I)
            players = re.search(r'([\d,]+) players contributed duel data for this rating', hero[3], re.I)
            d = float(duel[1]) if duel else None
            t = float(deaths[1]) if deaths else None
            n = int(players[1].replace(",", "")) if players else None
            d = d if d is not None and 0 <= d <= 100 else None
            t = t if t is not None and 0 <= t <= 100 else None
            meta = [d, t, n] if any(x is not None for x in (d, t, n)) else None
            out[hero[2]] = (value, meta)
            break
    return out


def parse_counter_page(html):
    """保留老接口（只返回指数）。"""
    return {slug: row[0] for slug, row in parse_counter_details(html).items()}


def fetch_page(slug, cache, kind="counters"):
    name = slug if kind == "counters" else f"{kind}-{slug}".replace("/", "-")
    if cache:
        p = os.path.join(cache, name + ".html")
        if os.path.exists(p) and time.time() - os.path.getmtime(p) < 12 * 3600:
            with open(p, encoding="utf-8") as f:
                return f.read(), False
    html = get(f"{CW}/stats/overwatch/{kind}/{slug}")
    if cache:
        os.makedirs(cache, exist_ok=True)
        with open(os.path.join(cache, name + ".html"), "w", encoding="utf-8") as f:
            f.write(html)
    return html, True


def fetch_counters(slugs, keymap, ids, cache, kind="counters", meta=None, coverage=None):
    """每个方向的证据只从实际页面记录。评分矩阵仍保持反对称，择真实人数较多的原始评分；
    同人数时固定选字典序，无论抓取顺序如何都一致。缺少反向观测不生成假证据。
    """
    M = {h: {} for h in ids}
    observations = {}
    page_counts = {}
    for i, slug in enumerate(slugs):
        tgt = keymap.get(norm(slug))
        if not tgt or tgt not in M:
            print("  跳过未知英雄", slug)
            continue
        try:
            html, fresh = fetch_page(slug, cache, kind)
        except Exception as e:
            print(f"  {kind}/{slug} 获取失败：{e}")
            continue
        count = 0
        for x, (v, detail) in parse_counter_details(html).items():
            a = keymap.get(norm(x))
            if a in M and a != tgt:
                # 元数据保存实测值及其同一行的指数（最后一项），不制造另一方向的人数或比例。
                observed = (detail or [None, None, None]) + [v]
                observations[(a, tgt)] = observed
                if meta is not None:
                    meta[a][tgt] = observed
                count += 1
        page_counts[tgt] = count
        if (i + 1) % 10 == 0 or i + 1 == len(slugs):
            print(f"  [{i + 1}/{len(slugs)}] {slug}")
        if fresh:
            time.sleep(1.5)
    # 稳定择优。不把两个原始指数平均或拼成新的“原始指数”。
    for a, b in sorted({tuple(sorted(pair)) for pair in observations}):
        options = [(x, observations[x]) for x in ((a,b),(b,a)) if x in observations]
        direction, observation = max(options, key=lambda x: x[1][2] if x[1][2] is not None else -1)
        x, y = direction
        M[x][y] = observation[3]
        M[y][x] = -observation[3]
    if coverage is not None:
        coverage.update({"pages": page_counts, "observed": len(observations)})
    return M


def counter_coverage_ok(M, ids, coverage, old_matrix=None, old_ids=()):
    """防止镜像、估算或少数成功页面掩盖数据缺失。门槛和旧表比较都使用真实观测。
    允许新英雄/稀疏段位的合理缺口，但不发布大幅退化的全段位表。
    """
    n = len(ids)
    possible = n * (n - 1)
    # 一页至少覆盖一半其他英雄才算真正成功，非空不足以说明解析完整。
    pages = sum(v >= (n - 1) * .5 for v in coverage.get("pages", {}).values())
    observed = coverage.get("observed", 0)
    directions = sum(len(row) for row in M.values())
    prev = 0
    if old_matrix and old_ids:
        old_idx = {h: i for i, h in enumerate(old_ids)}
        shared = [old_idx[h] for h in ids if h in old_idx]
        prev = sum(old_matrix[i][j] is not None for i in shared for j in shared if i != j)
    ok = (n >= 2 and pages >= n * .8 and observed >= possible * .6
          and directions >= possible * .7 and directions >= prev * .85)
    print(f"  覆盖：{pages}/{n} 个有效英雄页、{observed}/{possible} 条实际方向、"
          f"{directions}/{possible} 条矩阵方向（旧表共有英雄 {prev} 条）")
    return ok


def dataset_status(old, key, refreshed, available, now):
    """旧格式没有分项日期，不能把整包历史更新时间假定为其刷新日期。"""
    previous = (old.get("datasetStatus") or {}).get(key) or {}
    return {"status": "refreshed" if refreshed else "retained" if available else "unavailable",
            "updatedAt": now if refreshed else previous.get("updatedAt") if available else None}


def apply_manual(M):
    """样本不足的英雄补上人工估算值，返回用了估算的英雄"""
    estimated = []
    for a, row in MANUAL.items():
        for b, v in row.items():
            if a in M and b in M and b not in M[a]:
                M[a][b] = float(v)
                M[b][a] = -float(v)
                if a not in estimated:
                    estimated.append(a)
    return estimated


def to_matrix(M, ids):
    return [[(round(M[a][b], 1) if b in M[a] else None) for b in ids] for a in ids]


def meta_matrix(meta, ids):
    return [[meta[a].get(b) for b in ids] for a in ids]


def evidence_coverage(meta, matrix, mode):
    # tooltip 字段是可选的；上游改格式时继续保留正常原始指数，缺证据就只称统计，不复用过期证据。
    raw = sum(len(row) for row in matrix.values())
    covered = sum(sum(v[0] is not None for v in row.values()) for row in meta.values())
    print(f"  {mode} 对拼证据：{covered}/{raw} 个方向有比例")
    if raw and covered < raw * 0.5:
        print(f"  注意：{mode} 对拼比例字段覆盖不足，未确认的组合按旧数据逻辑推荐")


# ---------- 英雄强度（梯队榜：胜率 / 出场率 / 梯队） ----------
def parse_tier_page(html):
    """返回 {英雄slug: {wr: 胜率(已向 50% 收缩), pr: 出场率%, t: 梯队 S-F, n: 场次}}"""
    out = {}
    for sec in re.split(r'<div data-tier="', html)[1:]:
        tier = sec[:1]
        for chunk in sec.split('<tr class="tier-row')[1:]:
            s = re.search(r'href="/stats/overwatch/heroes/([a-z0-9-]+)(?:[?#][^"]*)?"', chunk)
            w = re.search(r'Overall win rate ([\d.]+)%', chunk)
            if not s or not w or s.group(1) in out:
                continue
            n = re.search(r'\(([\d,]+) tracked matches\)', chunk)
            p = re.search(r'<abbr title="([\d.]+)%\. Share of teams', chunk)
            out[s.group(1)] = {"wr": float(w.group(1)), "pr": float(p.group(1)) if p else None,
                               "t": tier if tier in "SABCDF" else None, "n": int(n.group(1).replace(",", "")) if n else 0}
    return out


def fetch_stats(keymap, cache):
    """{"5v5": {英雄id: {...}}, "6v6": {...}}；某个模式取不到就不放"""
    out = {}
    for mode, path in (("5v5", "tier-list"), ("6v6", "tier-list/6v6")):
        try:
            name = os.path.join(cache, path.replace("/", "-") + ".html") if cache else None
            if name and os.path.exists(name) and time.time() - os.path.getmtime(name) < 12 * 3600:
                with open(name, encoding="utf-8") as f:
                    html = f.read()
            else:
                html = get(f"{CW}/stats/overwatch/{path}")
                if name:
                    os.makedirs(cache, exist_ok=True)
                    with open(name, "w", encoding="utf-8") as f:
                        f.write(html)
                time.sleep(1.5)
            rows = {keymap[norm(h)]: v for h, v in parse_tier_page(html).items() if norm(h) in keymap}
        except Exception as e:
            print(f"  {mode} 梯队榜获取失败：{e}")
            continue
        if len(rows) >= len(keymap) * 0.8:
            out[mode] = rows
            print(f"  {mode}：{len(rows)} 名英雄")
        else:
            print(f"  {mode} 只解析到 {len(rows)} 名英雄，可能网站改版了")
    return out


# ---------- 分段位的英雄强度（暴雪官网英雄统计） ----------
# Counterwatch 的克制 / 梯队页面只有全段位；暴雪官网的英雄统计能按段位筛（只有胜率 / 出场率，没有克制关系），
# 所以选了段位时，只有“版本强度”换成这个段位的，克制关系仍是全段位。段位只在竞技职责排位里有，取键鼠、三个服务器平均。
BZ_RATES = "https://overwatch.blizzard.com/en-us/rates/"
RANKS = ["Bronze", "Silver", "Gold", "Platinum", "Emerald", "Diamond", "Master", "Grandmaster"]
BZ_REGIONS = ["Americas", "Asia", "Europe"]


def parse_bz_rates(html):
    """暴雪英雄统计页 → {英雄id: (胜率, 出场率)}"""
    m = re.search(r'allrows="(\[.*?\])"', html, re.S)
    if not m:
        return {}
    import html as H
    rows = json.loads(H.unescape(m.group(1)))
    return {r["id"]: (float(r["cells"]["winrate"]), float(r["cells"]["pickrate"])) for r in rows
            if r.get("cells") and r["cells"].get("winrate") is not None}


def fetch_rank_stats(keymap, ids):
    """{src, ranks: [段位...], h: {英雄id: [[胜率, 出场率] 或 None, ...（按 ranks 顺序）]}}；取不到返回 None"""
    acc = {}   # (英雄, 段位序号) -> [(胜率, 出场率), ...]
    for ri, rank in enumerate(RANKS):
        got = 0
        for region in BZ_REGIONS:
            try:
                html = get(f"{BZ_RATES}?input=PC&map=all-maps&region={region}&role=All&rq=1&tier={rank}")
                rows = parse_bz_rates(html)
            except Exception as e:
                print(f"  {rank} / {region} 获取失败：{e}")
                continue
            for h, v in rows.items():
                k = keymap.get(norm(h))
                if k:
                    acc.setdefault((k, ri), []).append(v)
            got += sum(norm(h) in keymap for h in rows) >= len(ids) * .8
            time.sleep(1)
        print(f"  {rank}：{got}/{len(BZ_REGIONS)} 个服务器")
        if got != len(BZ_REGIONS):
            print("  此段位地区覆盖不足，保留旧版完整分段表")
            return None
    out = {}
    for h in ids:
        row = []
        for ri in range(len(RANKS)):
            vs = acc.get((h, ri))
            row.append([round(sum(v[0] for v in vs) / len(vs), 1), round(sum(v[1] for v in vs) / len(vs), 1)]
                       if vs and len(vs) == len(BZ_REGIONS) else None)
        if any(row):
            out[h] = row
    if any(sum(row[ri] is not None for row in out.values()) < len(ids) * .8 for ri in range(len(RANKS))):
        print("  至少一个段位的完整三地区英雄数不足，可能暴雪官网改版了")
        return None
    return {"src": "暴雪官网英雄统计（竞技职责排位 · 键鼠 · 美洲 / 亚洲 / 欧洲平均）", "ranks": [r.lower() for r in RANKS], "h": out}


# ---- 暴雪分地图统计：独立于克制，不导入外站历史数据。 ----
BZ_DATA = BZ_RATES + "data/"


def role_queue_code(page):
    """发现官网的竞技职责排位选项，不假定 rq=1。"""
    block = re.search(r'<select\b[^>]*\bid=["\']filter-rq-select["\'][^>]*>(.*?)</select>', page, re.S | re.I)
    if not block:
        raise ValueError("未找到竞技模式筛选")
    for option in re.findall(r'<option\b[^>]*>', block.group(1), re.I):
        val = re.search(r'\bvalue=["\']([^"\']+)["\']', option, re.I)
        title = re.search(r'\bdata-title=["\']([^"\']+)["\']', option, re.I)
        if val and title and html_lib.unescape(title.group(1)) == "Competitive - Role Queue":
            return val.group(1)
    raise ValueError("未找到竞技职责排位选项")


def parse_official_map_rates(payload, params, keymap):
    rates = payload["rates"]
    selected = rates.get("selected") or {}
    if any(str(selected.get(k)) != str(v) for k, v in params.items()):
        raise ValueError("官方返回的筛选条件不匹配")
    out = {}
    for row in rates.get("rates", []):
        key = keymap.get(norm(row.get("id", "")))
        try:
            cells = row["cells"]
            wr, pr = (float(str(cells[k]).strip().rstrip("%")) for k in ("winrate", "pickrate"))
        except (KeyError, TypeError, ValueError):
            continue
        if key and math.isfinite(wr) and math.isfinite(pr) and 0 <= wr <= 100 and 0 < pr <= 100:
            out[key] = (wr, pr)
    return out


def official_map_rates(rq, rank, region, map_id, keymap):
    params = {"input": "PC", "map": map_id, "region": region, "role": "All", "rq": rq, "tier": rank}
    req = urllib.request.Request(BZ_DATA + "?" + urllib.parse.urlencode(params), headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=8) as response:
        rows = parse_official_map_rates(json.loads(response.read().decode("utf-8")), params, keymap)
    time.sleep(.4)
    return rows


def map_rank_delta(baseline, maps):
    """三个同段位地区各自比较本图与 all-maps，再平均；不把出场率冒充样本量。"""
    if len(baseline) != 3 or len(maps) != 3:
        return {}
    common = set.intersection(*(set(x) for x in baseline + maps))
    return {h: [round(sum(m[h][0] - b[h][0] for b,m in zip(baseline,maps))/3, 2),
                round(min(m[h][1] for m in maps), 3), 3]
            for h in sorted(common)}


def rank_map_period(patches):
    dates=[p.get("d") for rows in (patches or {}).values() for p in rows
           if p.get("k")=="balance" and p.get("m") in ("5v5","all") and re.fullmatch(r"\d{4}-\d\d-\d\d",p.get("d") or "")]
    return max(dates, default="unknown")


def update_rank_maps(previous, maps, keymap, ids, patches, get_rates=official_map_rates):
    """一次最多收集一个段位的地图，优先大师/宗师；按版本和地区验证。失败保留历史，不借用其他段位。
    版本标签用于区分保存批次，并非保证官方每个热修重置统计；历史只供待核验的跨版分析，不充当独立场次。
    """
    period=rank_map_period(patches)
    if period=="unknown":
        return previous
    prev=previous or {}
    kept=prev.get("maps", {}) if prev.get("period")==period else {}
    history=list(prev.get("history", []))
    if prev.get("period") and prev.get("period")!=period and prev.get("maps"):
        history.append({"period":prev["period"],"maps":prev["maps"]})
    history=history[-2:]
    out={"src":"Blizzard 公布的竞技职责排位地图统计；出场率仅作为可靠性代理",
         "period":period,"maps":{m:dict(cols) for m,cols in kept.items()},"history":history,
         "attempts":dict(prev.get("attempts",{})) if prev.get("period")==period else {}}
    map_ids=[m["id"] for m in maps if not m.get("stadium") and re.fullmatch(r"[a-z0-9-]+",m["id"])]
    if not map_ids:
        return prev or None
    # 无数据的段位先刷新，已有数据则刷新最久未完成的段位。大师/宗师先行。
    def priority(ri):
        cols=[out["maps"].get(m,{}).get(str(ri)) for m in map_ids]
        timestamps=[x["updatedAt"] for x in cols if x and x.get("period")==period]
        return (out["attempts"].get(str(ri),""),0 if ri>=6 else 1,-ri)
    ri=min(range(len(RANKS)),key=priority)
    try:
        rq=role_queue_code(get(BZ_RATES))
        baseline=[get_rates(rq,RANKS[ri],region,"all-maps",keymap) for region in BZ_REGIONS]
        if any(len(x)<len(ids)*.8 for x in baseline):
            raise ValueError("全地图基准覆盖不足")
    except Exception as exc:
        print("  分段位地图基准失败，保留旧数据：",exc)
        return prev or None
    now=datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
    out["attempts"][str(ri)]=now
    failed=0
    for m in map_ids:
        try:
            rows=[get_rates(rq,RANKS[ri],region,m,keymap) for region in BZ_REGIONS]
            value=map_rank_delta(baseline,rows)
            if not value:
                raise ValueError("无完整三地区匹配")
            out["maps"].setdefault(m,{})[str(ri)]={"period":period,"updatedAt":now,"h":value}
        except Exception as exc:
            failed+=1
            print(f"  分段位地图 {m} / {RANKS[ri]} 跳过：{exc}")
            if failed>=5: break
    return out if out["maps"] else (prev or None)


# ---------- 协同（两个英雄在同一队时的搭配加成） ----------
SYN_MIN_MATCHES = 200   # 同队场次太少的组合不要（Counterwatch 自己的“最佳搭档”也是 200 场起）


def parse_duo_page(html):
    """Counterwatch 每个“最佳搭档”页面里都内嵌了全部英雄两两组合的数据：
    shrunk_win_rate 已经扣掉了两个英雄各自的强弱（和单个英雄胜率基本不相关），并向 50% 收缩过，
    所以 (shrunk_win_rate − 50%) 就是这对组合的搭配加成。返回 {(slugA, slugB): (加成百分点, 场次)}"""
    h = html.replace('\\"', '"')
    slug = dict(re.findall(r'"heroId":(\d+),"canonicalId":"([a-z0-9-]+)"', h))
    out = {}
    for a, b, n, sw in re.findall(r'\{"hero_id":(\d+),"ally_hero_id":(\d+),"win_rate":[\d.]+,"total_matches":([\d.]+),"shrunk_win_rate":([\d.]+)\}', h):
        if a in slug and b in slug and a != b:
            out[(slug[a], slug[b])] = ((float(sw) - 0.5) * 100, float(n))
    return out


def fetch_synergy(sitemap, keymap, ids, cache):
    """返回和克制矩阵同样排列的对称矩阵，单位百分点，没有数据的组合为 None"""
    slugs = sorted(set(re.findall(r"stats/overwatch/best-duos/([a-z0-9-]+)<", sitemap)))
    if not slugs:
        return None
    html, _ = fetch_page(slugs[0], cache, kind="best-duos")
    pairs = parse_duo_page(html)
    if len(pairs) < len(ids) * 5:
        print(f"  只解析到 {len(pairs)} 对搭档数据，可能网站改版了")
        return None
    S = {}
    for (a, b), (v, n) in pairs.items():
        a, b = keymap.get(norm(a)), keymap.get(norm(b))
        if a and b and n >= SYN_MIN_MATCHES:
            S[(a, b)] = S[(b, a)] = round(v, 2)
    print(f"  {len(S) // 2} 对英雄组合有搭配数据")
    return [[S.get((a, b)) for b in ids] for a in ids]


# ---------- 地图 ----------
# 国服地图名；没有的先显示英文名
MAP_CN = {
    "aatlis": "阿特利斯", "antarctic-peninsula": "南极半岛", "blizzard-world": "暴雪世界", "busan": "釜山",
    "circuit-royal": "皇家赛道", "colosseo": "斗兽场", "dorado": "多拉多", "eichenwalde": "艾兴瓦尔德",
    "esperanca": "埃斯佩兰萨", "havana": "哈瓦那", "hollywood": "好莱坞", "ilios": "伊利奥斯",
    "junkertown": "渣客镇", "kings-row": "国王大道", "lijiang-tower": "漓江塔", "midtown": "中城",
    "nepal": "尼泊尔", "new-junk-city": "新渣客城", "new-queen-street": "新皇后街", "numbani": "努巴尼",
    "oasis": "绿洲城", "paraiso": "帕拉伊苏", "rialto": "里阿尔托", "route-66": "66号公路",
    "runasapi": "鲁纳塞彼", "samoa": "萨摩亚", "shambali-monastery": "香巴里寺院", "suravasa": "苏拉瓦萨",
    "watchpoint-gibraltar": "监测站：直布罗陀", "grimsvotn": "格里姆火山", "neon-junction": "霓虹枢纽",
    # 以下是角斗领域专属地图（译名参考灰机 wiki 的地图导航）
    "gogadoro": "高架车站", "arena-victoriae": "维多利亚竞技场", "wuxing-university-water-college": "五行大学 - 水学院",
    "place-lacroix": "拉克瓦广场", "redwood-dam": "红杉水坝", "powder-keg-mine": "火药桶矿井", "thames-district": "泰晤士区",
}
# 只在角斗领域出现、快速 / 竞技比赛里没有的地图，单独分一组
STADIUM_ONLY = {"gogadoro", "arena-victoriae", "wuxing-university-water-college", "place-lacroix", "redwood-dam",
                "powder-keg-mine", "thames-district"}
MODE_CN = {
    "control": "占领", "escort": "运载目标", "hybrid": "攻击 / 护送", "push": "机动推进",
    "flashpoint": "闪点作战", "clash": "交锋", "payload-race": "运载竞速", "assault": "攻防作战",
}
MAP_MIN_MATCHES = 3000   # 英雄场次合计太少的地图（多半是街机 / 活动图）不要
MAP_SHRINK = 800         # 场次越少，地图加成打的折扣越大：差值 × n / (n + MAP_SHRINK)


def parse_map_page(html):
    """返回 (英文名, [poke, rush, dive] 胜率, {英雄slug: (胜率, 场次)})"""
    title = re.search(r"<title>([^<]*?) Hero Win Rates", html)
    en = title.group(1).replace("&#x27;", "'").replace("&amp;", "&") if title else ""
    text = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html))
    arch = []
    for k in ("Poke", "Rush", "Dive"):
        m = re.search(k + r" ([\d.]+) %", text)
        arch.append(float(m.group(1)) if m else None)
    rows = {}
    for h, wr, n in re.findall(r'href="/stats/overwatch/heroes/([a-z0-9-]+)".{0,1500}?Win rate ([\d.]+)%\.[^(]{0,40}\(([\d,]+) tracked', html, re.S):
        rows.setdefault(h, (float(wr), int(n.replace(",", ""))))
    return en, arch, rows


def fetch_maps(sitemap, keymap, cache):
    """每张地图每个英雄的地图加成：(本图胜率 − 该英雄所有地图的平均胜率)，按场次打折，单位是百分点。"""
    slugs = sorted(set(re.findall(r"stats/overwatch/maps/([a-z0-9-]+)<", sitemap)))
    slugs = [s for s in slugs if not s.endswith("-stadium")]
    try:
        modes = {m["key"]: (m.get("gamemodes") or [""])[0] for m in json.loads(get(f"{OVERFAST}/maps"))}
    except Exception:
        modes = {}
    raw = []
    for i, slug in enumerate(slugs):
        try:
            html, fresh = fetch_page(slug, cache, "maps")
        except Exception as e:
            print(f"  地图 {slug} 获取失败：{e}")
            continue
        en, arch, rows = parse_map_page(html)
        rows = {keymap[norm(h)]: v for h, v in rows.items() if norm(h) in keymap}
        total = sum(n for _, n in rows.values())
        if total >= MAP_MIN_MATCHES:
            raw.append((slug, en, arch, rows))
        else:
            print(f"  跳过样本太少的地图 {slug}（{total} 场）")
        if fresh:
            time.sleep(1.5)
        if (i + 1) % 10 == 0:
            print(f"  [{i + 1}/{len(slugs)}]")
    # 每个英雄跨地图的平均胜率（按场次加权）
    acc = {}
    for _, _, _, rows in raw:
        for h, (wr, n) in rows.items():
            a = acc.setdefault(h, [0.0, 0])
            a[0] += wr * n
            a[1] += n
    avg = {h: s / n for h, (s, n) in acc.items() if n}
    out = []
    for slug, en, arch, rows in raw:
        # 站点的地图 slug 有时比 OverFast 的长（wuxing-university-water-college），按前缀找
        key = slug if slug in modes else next((k for k in modes if slug.startswith(k + "-")), slug)
        mode = modes.get(key, "")
        bonus = {h: round((wr - avg[h]) * n / (n + MAP_SHRINK), 1) for h, (wr, n) in rows.items()}
        out.append({
            "id": slug, "en": en or slug, "cn": MAP_CN.get(key) or MAP_CN.get(slug) or en or slug,
            "mode": mode, "stadium": slug in STADIUM_ONLY, "arch": arch, "b": {h: v for h, v in bonus.items() if v},
        })
    out.sort(key=lambda m: (m["stadium"], list(MODE_CN).index(m["mode"]) if m["mode"] in MODE_CN else 99, m["cn"]))
    return out


# ---------- 繁转简 ----------
# t2s.json 由 OpenCC 词典整理（单字表 + 少量词组），只用标准库就能转换
# 台服 → 国服 的游戏用语（英雄名另外按 CN 表替换）
TERMS = {
    "肉盾型": "重装", "攻擊型": "输出", "輔助型": "支援", "肉盾": "重装",
    "開發者註解：": "", "開發者評論：": "",
    "閃光彈": "闪光弹",  # 猎空台服叫「閃光」，不加这条会被转成「猎空弹」
    "終極技": "终极技能", "鬥技場": "角斗领域", "鬥陣特攻": "守望先锋", "開發者評論": "设计师观点",
}


# OpenCC 当作异体字保留、但国服不用的字
CHAR_FIX = {"覈": "核", "砲": "炮", "纔": "才", "裏": "里", "着": "着", "綫": "线", "麪": "面", "牀": "床", "羣": "群"}


class T2S:
    def __init__(self, extra=None):
        with open(os.path.join(HERE, "t2s.json"), encoding="utf-8") as f:
            t = json.load(f)
        c = t["chars"]
        self.chars = {c[i]: c[i + 1] for i in range(0, len(c), 2)}
        self.chars.update(CHAR_FIX)
        self.phr = dict(t["phrases"])
        self.phr.update(TERMS)
        self.phr.update(extra or {})
        self.maxlen = max(map(len, self.phr))

    def __call__(self, s):
        out, i, n = [], 0, len(s)
        while i < n:
            for L in range(min(self.maxlen, n - i), 1, -1):
                v = self.phr.get(s[i:i + L])
                if v is not None:
                    out.append(v)
                    i += L
                    break
            else:
                out.append(self.chars.get(s[i], s[i]))
                i += 1
        return "".join(out)


def strip_tags(s):
    s = re.sub(r"<[^>]+>", "", s)
    for a, b in (("&nbsp;", " "), ("&amp;", "&"), ("&lt;", "<"), ("&gt;", ">"), ("&quot;", '"'), ("&#39;", "'")):
        s = s.replace(a, b)
    return re.sub(r"\s+", " ", s).strip()


# ---------- 英雄详情（OverFast） ----------
CNSITE = "https://ow.blizzard.cn"


def fetch_cn_heroes():
    """国服官网（网易）的英雄配置：{去掉 - 的英雄 id: 配置}，技能和威能都是国服原文。
    官网是单页应用，配置文件名带哈希，先从英雄页找到页面脚本，再从脚本里找配置文件地址。"""
    try:
        html = get(f"{CNSITE}/heroes/ana/")
        js = re.search(r'src="(https://[^"]+?/js/heroes/ana/index_[0-9a-f]+\.js)"', html).group(1)
        cfg = re.search(r'"(static/heroConfigs_[0-9a-f]+\.json)"', get(js)).group(1)
        base = js.split("/js/heroes/")[0] + "/"
        heroes = json.loads(get(base + cfg))["heroConfigs"]
        print(f"  国服官网：{len(heroes)} 名英雄")
        return {norm(h["id"]): h for h in heroes}
    except Exception as e:
        print(f"  国服官网数据获取失败（{e}），技能和威能改用台服文字转简体")
        return {}


# 国服官网漏掉的技能：英雄 id: [(插入位置, 技能名, 说明), ...]，官网已经有同名技能就不补
CN_AB_FIX = {
    "cassidy": [(2, "闪光弹", "阻碍面前的敌人，使其减速并无法使用位移技能")],
    "anran": [(99, "点燃", "火焰攻击命中敌人会使其燃烧（被动）")],
}


def apply_mechanics_review(info):
    """补齐官网中文摘要遗漏的常规技能。只修订已知旧文案，保留后续上游更新。"""
    # https://overwatch.blizzard.com/en-us/news/patch-notes/live/2026/04/
    # 同年 8 月生命之握、10 月黑影、12 月猎头精英及快速治疗另有调整。
    extras = {
        "mercy": ("快速治疗", "为当前连接的队友快速恢复生命值，有冷却时间"),
        "reaper": ("极恶扳机", "集中射击中距离目标，有冷却时间"),
        "sombra": ("投机者", "可以看到哪些敌人已充满终极技能"),
    }
    for hero, (name, text) in extras.items():
        skills = info.get(hero, {}).get("ab", [])
        if skills and not any(skill[0] == name for skill in skills):
            skills.append([name, text])
    # 2023 年 12 月官方常规补丁列出双枪，2026 年 12 月仍有主枪调整。
    guns = info.get("mauga", {}).get("ab", [])
    if guns and not any("机枪" in skill[0] or "机关枪" in skill[0] for skill in guns):
        guns[:0] = [["燃火链式机枪", "持续命中可点燃敌人"], ["副机枪（Volatile Chaingun）", "自动射击，对燃烧中的敌人造成暴击"]]
    updates = {
        ("lifeweaver", "生命之握"): ("把一名盟友拉到你的位置，在飞行过程中提供保护", "净化一名队友并在拉回过程中保护对方。被拉的队友可取消拉取"),
        ("anran", "熠闪舞"): ("闪避所有伤害并攻击周围敌人", "闪避伤害并攻击周围敌人，命中时恢复自身生命值"),
        ("winston", "特斯拉炮"): ("可攻击前方锥形范围的电能武器 长按充能，松开后射出集束电击", "可攻击前方锥形范围的电能武器 长按充能，松开后射出集束电击。基础电击对部署物造成额外伤害"),
        ("ramattra", "吞噬漩涡"): ("发射一枚能量球，在地面上生成一股减速漩涡，处于其中的敌人会受到伤害并被拽向地面", "发射能量球，可提前引爆。漩涡造成伤害、减速并向下牵引目标"),
    }
    for (hero, name), (old, new) in updates.items():
        for skill in info.get(hero, {}).get("ab", []):
            if skill[:2] == [name, old]:
                skill[1] = new
    for perk in info.get("ana", {}).get("pk", []):
        if perk[1] == "Headhunter" and perk[3] == "生物步枪可对敌人造成暴击":
            perk[3] = "生物步枪开镜射击时可对敌人造成暴击"


def fix_cn_abilities(k, ab, n_overfast):
    for i, name, desc in CN_AB_FIX.get(k, []):
        if all(a[0] != name for a in ab):
            ab.insert(min(i, len(ab)), [name, desc])
    if len(ab) < n_overfast:
        print(f"  注意：国服官网 {k} 只有 {len(ab)} 个技能，OverFast 有 {n_overfast} 个，可能漏了，可以补进 CN_AB_FIX")
    return ab


CN_PERK_KEYS = (("minor", "MinorPerk1"), ("minor", "MinorPerk2"), ("major", "MajorPerk1"), ("major", "MajorPerk2"))


NUM_RE = re.compile(r"(\d+(?:\.\d+)?)\s*(\S?)")
# 台服威能说明里的技能叫法 → 国服（只在整句改用台服说明时用；英雄名、通用词 T2S 已经换过）
PERK_TERMS = {
    "强力格挡": "悍猛格挡", "抛射物": "飞弹", "锯齿墙": "尖刺墙", "尖刺防御": "尖刺护体", "音量全开": "强音", "音波屏障": "音障",
    "强力滑行": "机动滑铲", "守护之浪": "翻江浪", "破灭之珠": "“灭”法球", "次要攻击": "辅助攻击模式", "狙击命中": "开镜射击命中",
    "超量治疗": "过量生命值", "使出你的绝招": "使用终极技能", "以绝招": "用终极技能", "绝招": "终极技能", "增伤光束": "伤害强化光束",
    "连结": "连接", "使用次数": "充能", "双管散弹枪": "短筒猎枪", "聚能光束": "聚焦光线", "公尺": "米", "猛攻": "越战越勇",
    "超量填充": "超额充入",
}


def fresh_desc(cn, tw, en):
    """国服官网的威能说明常常没跟上补丁（比如安娜加速血清改成 25% 了，官网还写 40%），台服和英文是新的。
    数字（不管出现几次）和英文或台服一样：用国服原文；
    不一样、但和台服数字个数相同、每个数字后面的单位（% 秒 点 米 发…）也一样：把国服原文里的数字按顺序换成台服的（保留国服叫法）；
    否则（说法改了，比如从“降低 25%”变成“2 秒内”）：整句用台服转简体，再把台服技能叫法换成国服的。返回 (说明, 怎么处理的)"""
    nc, nt, ne = NUM_RE.findall(cn), NUM_RE.findall(tw or ""), NUM_RE.findall(en or "")
    num = lambda xs: {x[0] for x in xs}
    if not tw or num(nc) == num(ne) or num(nc) == num(nt):
        return cn, ""
    if len(nc) == len(nt) and all(a[1] == b[1] for a, b in zip(nc, nt)):
        it = iter(nt)
        return NUM_RE.sub(lambda m: next(it)[0] + m.group(0)[len(m.group(1)):], cn), "换数字"
    for a, b in PERK_TERMS.items():
        tw = tw.replace(a, b)
    return tw, "用台服"


def fetch_perks(k, tw, cn, conv):
    """威能：[[级别 minor/major, 英文名, 中文名, 说明, 图标], ...]。
    中文名优先用国服官网原文，没有才用台服转简体；说明的数字以台服 / 英文为准（见 fresh_desc）。
    英文名用来对应 perks.js 里的推荐规则（国服官网、台服、英文三边顺序一致）。"""
    try:
        en = json.loads(get(f"{OVERFAST}/heroes/{k}?locale=en-us")).get("perks") or {}
    except Exception as e:
        print(f"  {k} 英文威能获取失败（{e}）")
        en = {}
    en_list = [x for t in ("minor", "major") for x in (en.get(t) or [])]
    tw_list = [x for t in ("minor", "major") for x in (tw.get(t) or [])]
    en_names = [x["name"] for x in en_list]
    cn_perks = [((cn or {}).get(key) or [None])[0] for _, key in CN_PERK_KEYS]
    if all(cn_perks):
        if len(en_names) != 4:
            en_names = [""] * 4   # 英文名对不上就不给推荐，只显示说明
        out = []
        for i, ((t, _), n, p) in enumerate(zip(CN_PERK_KEYS, en_names, cn_perks)):
            name, desc = strip_tags(p.get("Name", "")), strip_tags(p.get("Description", ""))
            if len(en_list) == 4 and len(tw_list) == 4:
                desc, how = fresh_desc(desc, conv(strip_tags(tw_list[i].get("description", ""))), en_list[i].get("description", ""))
                if how:
                    print(f"  {k} 威能「{name}」国服官网说明是旧的，{how}：{desc}")
            out.append([t, n, name, desc, p.get("IconUri", "")])
        return out
    out = []
    for tier in ("minor", "major"):
        a, b = en.get(tier) or [], tw.get(tier) or []
        if len(a) != len(b):
            return None
        for x, y in zip(a, b):
            out.append([tier, x["name"], conv(y["name"]), conv(strip_tags(y.get("description", ""))), y.get("icon", "")])
    return out or None


def fetch_details(ids, conv, old):
    """{id: {hp:{health,armor,shields}, ab:[[技能名, 说明], ...], pk:[威能...]}}；取不到的沿用旧数据。
    技能和威能优先用国服官网原文，生命值用 OverFast。"""
    cnsite = fetch_cn_heroes()
    out = {}
    for i, k in enumerate(ids):
        try:
            d = json.loads(get(f"{OVERFAST}/heroes/{k}?locale=zh-tw"))
            hp = d.get("hitpoints") or {}
            cn = cnsite.get(norm(k))
            ab = [[strip_tags(a.get("name", "")), strip_tags(a.get("desc", ""))] for a in (cn or {}).get("skillIntros") or []]
            if ab:
                ab = fix_cn_abilities(k, ab, len(d.get("abilities", [])))
            else:
                ab = [[conv(a["name"]), conv(strip_tags(a.get("description", "")))] for a in d.get("abilities", [])]
            out[k] = {"hp": {x: hp.get(x, 0) for x in ("health", "armor", "shields")}, "ab": ab}
            pk = fetch_perks(k, d.get("perks") or {}, cn, conv)
            if pk:
                out[k]["pk"] = pk
            elif (old.get(k) or {}).get("pk"):
                out[k]["pk"] = old[k]["pk"]
        except Exception as e:
            print(f"  {k} 详情获取失败（{e}），沿用旧数据")
            if k in old:
                out[k] = old[k]
        time.sleep(0.3)
        if (i + 1) % 10 == 0:
            print(f"  [{i + 1}/{len(ids)}]")
    return out


# ---------- 补丁说明（暴雪官网 zh-tw） ----------
PN = "https://overwatch.blizzard.com/zh-tw/news/patch-notes/"
LOWER_BETTER = ("冷卻", "延遲", "散佈", "擴散", "消耗", "受到的傷害", "受到傷害", "裝填時間", "施放時間", "恢復時間", "後搖", "前搖", "充能時間", "自身傷害", "命中區域", "準備時間", "啟動時間", "所需", "鎖定時間", "蓄力時間", "引爆時間", "衰退")
HIGHER_BETTER = ("傷害", "治療", "生命值", "護甲", "裝甲", "護盾", "竊取", "超量治療", "射速", "彈藥", "昏迷", "數量", "持續時間", "範圍", "半徑", "速度", "彈匣", "距離", "減傷", "射速", "加成")


def line_dir(text):
    """粗略判断一条改动是加强(1)、削弱(-1)还是看不出(0)。"""
    m = re.search(r"從[^\d從]{0,4}([\d.]+)[^從]*?(?:提高|降低|增加|減少|縮短|延長|縮小|擴大|降|升|調整|改)[^\d]{0,3}(?:至|為|到)[^\d]{0,4}([\d.]+)", text)
    if not m:
        return 0
    try:
        a, b = float(m.group(1)), float(m.group(2))
    except ValueError:
        return 0
    if a == b:
        return 0
    up = 1 if b > a else -1
    if any(w in text for w in LOWER_BETTER):
        return -up
    if any(w in text for w in HIGHER_BETTER):
        return up
    return 0


def parse_hero_block(b):
    name = re.search(r'PatchNotesHeroUpdate-name">([^<]*)<', b)
    dev = re.search(r'PatchNotesHeroUpdate-dev">(.*?)</div>', b, re.S)
    groups = []
    g = re.search(r'PatchNotesHeroUpdate-generalUpdates">(.*?)</div>', b, re.S)
    if g:
        # 通用改动里可能有多段 <p><strong>小标题</strong></p><ul>…</ul>
        for part in re.split(r"(?=<p>)", g.group(1)):
            lis = [strip_tags(x) for x in re.findall(r"<li>(.*?)</li>", part, re.S)]
            title = strip_tags(part.split("<ul>")[0])
            if lis or title:
                groups.append([title, lis])
    for a in re.findall(r'PatchNotesAbilityUpdate-name">(.*?)</div>\s*<div class="PatchNotesAbilityUpdate-detailList">(.*?)</div>', b, re.S):
        groups.append([strip_tags(a[0]), [strip_tags(x) for x in re.findall(r"<li>(.*?)</li>", a[1], re.S)]])
    return (strip_tags(name.group(1)) if name else ""), (strip_tags(dev.group(1)) if dev else ""), groups


def parse_patch_page(html):
    """返回 [(日期, 标题, [(英雄名, 模式, 类型, 开发者说明, 改动分组), ...]), ...]"""
    patches = []
    for p in html.split('class="PatchNotes-patch ')[1:]:
        pid = re.search(r'id="patch-(\d{4}-\d{2}-\d{2})', p)
        title = re.search(r'PatchNotes-patchTitle">([^<]*)<', p)
        if not pid:
            continue
        ctx, items = "5v5", []
        for sec in re.split(r'<div class="PatchNotes-section ', p)[1:]:
            kind = sec.split('"', 1)[0]
            st = re.search(r'PatchNotes-sectionTitle">([^<]*)<', sec)
            st = strip_tags(st.group(1)) if st else ""
            if "hero_update" not in kind:
                if "6v6" in st:
                    ctx = "6v6"
                elif "5v5" in st or st == "英雄更新":
                    ctx = "5v5"
                elif "鬥技場" in st:
                    ctx = "stadium"
                elif kind.endswith("generic_update"):
                    ctx = "other"
                continue
            if "鬥技場" in st or ctx == "stadium":
                continue
            typ, mode = "balance", (ctx if ctx in ("5v5", "6v6") else "5v5")
            if "修正" in st:
                typ, mode = "fix", "all"
            for b in sec.split('<div class="PatchNotesHeroUpdate">')[1:]:
                name, dev, groups = parse_hero_block(b)
                if name and (groups or dev):
                    items.append((name, mode, typ, dev, groups))
        patches.append((pid.group(1), strip_tags(title.group(1)) if title else "", items))
    return patches


def fetch_patches(name2id, conv, months=3, keep=3):
    """每个英雄保留最近 keep 次改动：{id: [{d, t, m, k, dev, g:[[标题, [[改动, 方向], ...]], ...]}, ...]}"""
    today = datetime.date.today()
    urls = [PN]
    y, m = today.year, today.month
    for _ in range(months - 1):
        y, m = (y, m - 1) if m > 1 else (y - 1, 12)
        urls.append(f"{PN}live/{y}/{m:02d}/")
    seen, out, unknown = set(), {}, set()
    for u in urls:
        try:
            html = get(u)
        except Exception as e:
            print(f"  补丁页获取失败 {u}：{e}")
            continue
        for date, title, items in parse_patch_page(html):
            if date in seen:
                continue
            seen.add(date)
            for name, mode, typ, dev, groups in items:
                hid = name2id.get(re.sub(r"[\s:：.·\-]", "", name).lower())
                if not hid:
                    unknown.add(name)
                    continue
                out.setdefault(hid, []).append({
                    "d": date, "t": conv(title), "m": mode, "k": typ, "dev": conv(dev),
                    "g": [[conv(gt), [[conv(x), line_dir(x)] for x in lis]] for gt, lis in groups],
                })
        time.sleep(1)
    if unknown:
        print("  补丁里有认不出的英雄名：", "、".join(sorted(unknown)))
    for hid in out:
        out[hid].sort(key=lambda e: e["d"], reverse=True)
        # 同一天 5v5 / 6v6 各算一条；只保留最近 keep 个日期
        dates = sorted({e["d"] for e in out[hid]}, reverse=True)[:keep]
        out[hid] = [e for e in out[hid] if e["d"] in dates]
    return out, len(seen)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", help="页面缓存目录")
    ap.add_argument("--no-info", action="store_true", help="不更新英雄技能 / 补丁改动（沿用旧数据）")
    ap.add_argument("--no-rank-maps", action="store_true", help="不更新官方分地图段位数据")
    ap.add_argument("--no-maps", action="store_true", help="不更新地图胜率（沿用旧数据）")
    ap.add_argument("--no-synergy", action="store_true", help="不更新搭档协同（沿用旧数据）")
    ap.add_argument("--no-6v6", action="store_true", help="不更新 6v6 克制表（沿用旧数据）")
    ap.add_argument("--no-stats", action="store_true", help="不更新英雄胜率 / 出场率 / 梯队（沿用旧数据）")
    ap.add_argument("--no-rank", action="store_true", help="不更新分段位的英雄强度（暴雪官网，沿用旧数据）")
    args = ap.parse_args()
    try:
        with open(os.path.join(HERE, "data.json"), encoding="utf-8") as f:
            old = json.load(f)
    except Exception:
        old = {}

    print("获取英雄名单…")
    en = json.loads(get(f"{OVERFAST}/heroes?locale=en-us"))
    tw = {h["key"]: h["name"] for h in json.loads(get(f"{OVERFAST}/heroes?locale=zh-tw"))}
    heroes = []
    for h in en:
        k = h["key"]
        heroes.append({
            "id": k, "en": h["name"], "cn": CN.get(k) or tw.get(k) or h["name"],
            "role": h["role"], "sub": h.get("subrole"), "new": k not in CN,
        })
    keymap = {norm(h["id"]): h["id"] for h in heroes}
    newbies = [h["en"] for h in heroes if h["new"]]
    if newbies:
        print("注意：这些英雄还没有国服译名，暂用台服名：", ", ".join(newbies))

    ids = [h["id"] for h in heroes]
    old_ids = [h["id"] for h in old.get("heroes", [])]
    same_roster = old_ids == ids
    refreshed = set()
    print("获取克制统计（5v5）…")
    sitemap = get(f"{CW}/sitemap.xml")
    slugs = sorted(set(re.findall(r"stats/overwatch/counters/([a-z0-9-]+)<", sitemap)) - {"6v6", "stadium"})
    details5 = {h: {} for h in ids}
    coverage5 = {}
    M = fetch_counters(slugs, keymap, ids, args.cache, meta=details5, coverage=coverage5)
    evidence_coverage(details5, M, "5v5")
    if not counter_coverage_ok(M, ids, coverage5, old.get("matrix"), old_ids):
        print("错误：5v5 实际页面或对位覆盖不足，放弃写入")
        return 1
    refreshed.add("counter5v5")
    # 人工估算只在真实覆盖检查通过后补缺，不能用它掩盖抓取失败。
    estimated = apply_manual(M)
    nodata = [h["id"] for h in heroes if not M[h["id"]]]

    # 6v6：失败则保留同名单的矩阵和原始来源格式，不用旧的镜像证据冒充实测。
    matrix6 = old.get("matrix6") if same_roster else None
    meta6 = (old.get("counterMeta") or {}).get("6v6") if matrix6 else None
    source6 = (old.get("counterMetaSource") or {}).get("6v6") if matrix6 else None
    if not args.no_6v6:
        print("获取克制统计（6v6）…")
        slugs6 = sorted(set(re.findall(r"stats/overwatch/counters/6v6/([a-z0-9-]+)<", sitemap)))
        details6 = {h: {} for h in ids}
        coverage6 = {}
        M6 = fetch_counters(slugs6, keymap, ids, args.cache, kind="counters/6v6", meta=details6, coverage=coverage6)
        evidence_coverage(details6, M6, "6v6")
        if counter_coverage_ok(M6, ids, coverage6, old.get("matrix6"), old_ids):
            apply_manual(M6)
            matrix6 = to_matrix(M6, ids)
            meta6 = meta_matrix(details6, ids)
            source6 = "observed"
            refreshed.add("counter6v6")
        else:
            print("  6v6 实际页面或对位覆盖不足，" + ("沿用旧数据" if matrix6 else "不生成"))

    stats = old.get("stats") or {}
    if not args.no_stats:
        print("获取英雄强度（梯队榜）…")
        s = fetch_stats(keymap, args.cache)
        stats = {**stats, **s}
        refreshed.update("stats" + mode for mode in s)
    rank_stats = old.get("rankStats")
    if not args.no_rank:
        print("获取分段位英雄强度（暴雪官网）…")
        r = fetch_rank_stats(keymap, ids)
        if r:
            rank_stats = r
            refreshed.add("rankStats")
        else:
            print("  沿用旧数据" if rank_stats else "  没有分段位数据")
    info, patches, npatch = old.get("info", {}), old.get("patches", {}), 0
    if not args.no_info:
        names = {}
        for h in heroes:
            for n in (h["en"], h["cn"], tw.get(h["id"], "")):
                if n:
                    names[re.sub(r"[\s:：.·\-]", "", n).lower()] = h["id"]
        conv = T2S({tw[h["id"]]: h["cn"] for h in heroes if len(tw.get(h["id"], "")) >= 2 and tw[h["id"]] != h["cn"]})
        print("获取英雄技能…")
        info = fetch_details(ids, conv, info)
        apply_mechanics_review(info)
        print("获取补丁说明…")
        p, npatch = fetch_patches(names, conv)
        if npatch:
            patches = p
            refreshed.add("patches")
        else:
            print("  没取到任何补丁，沿用旧数据")
    maps = old.get("maps", [])
    if not args.no_maps:
        print("获取地图胜率…")
        try:
            m = fetch_maps(sitemap, keymap, args.cache)
        except Exception as e:
            print(f"  地图获取失败：{e}")
            m = []
        # 相比旧表地图数量不应骤降（季节轮换仍允许小幅变化）。
        if len(m) >= max(10, len(maps) * .8):
            maps = m
            refreshed.add("maps")
            print(f"  {len(maps)} 张地图")
        else:
            print(f"  只取到 {len(m)} 张地图，可能网站改版了，沿用旧数据")
    rank_maps=old.get("rankMapStats")
    if not args.no_rank_maps and not args.no_rank and not args.no_maps:
        print("获取官网分段位地图数据（轮换一个段位）…")
        rm=update_rank_maps(rank_maps,maps,keymap,ids,patches)
        if rm and rm!=rank_maps:
            rank_maps=rm
            refreshed.add("rankMapStats")
    synergy = old.get("synergy") if same_roster else None
    if not args.no_synergy:
        print("获取搭档协同…")
        try:
            s = fetch_synergy(sitemap, keymap, ids, args.cache)
        except Exception as e:
            print("  失败：", e)
            s = None
        if s:
            synergy = s
            refreshed.add("synergy")
        else:
            print("  沿用旧数据" if synergy else "  没有协同数据")
    now = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
    availability = {
        "counter5v5": bool(M), "counter6v6": bool(matrix6),
        "stats5v5": bool(stats.get("5v5")), "stats6v6": bool(stats.get("6v6")),
        "rankStats": bool(rank_stats), "rankMapStats": bool(rank_maps and rank_maps.get('maps')), "maps": bool(maps), "synergy": bool(synergy),
        "patches": bool(patches),
    }
    dataset_statuses = {key: dataset_status(old, key, key in refreshed, available, now)
                        for key, available in availability.items()}
    data = {
        "version": 1,
        "updated": datetime.date.today().isoformat(),
        # 完整生成时间（UTC），网页 / 桌面版靠它算“几天前”、判断本地数据是不是最新一批（定时任务常晚跑，只有日期算不准）
        "updatedAt": now,
        "datasetStatus": dataset_statuses,
        "source": "Counterwatch 对局统计 + OverFast API 英雄名单",
        "heroes": heroes,
        "matrix": to_matrix(M, ids),
        "matrix6": matrix6,
        "counterMeta": {"5v5": meta_matrix(details5, ids), "6v6": meta6},
        "counterMetaSource": {"5v5": "observed", "6v6": source6},
        "stats": stats,
        "rankStats": rank_stats,
        "rankMapStats": rank_maps,
        "estimated": estimated,
        "nodata": nodata,
        "info": info,
        "patches": patches,
        "maps": maps,
        "synergy": synergy,
    }
    # Nexon is refreshed separately. Never substitute the legacy matrix.
    if old.get("nexon"):
        data["nexon"] = old["nexon"]
    with open(os.path.join(HERE, "data.json"), "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(HERE, "data.js"), "w", encoding="utf-8") as f:
        f.write("// 由 update_data.py 自动生成，请勿手动编辑\nwindow.OWPICK_DATA = ")
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    print(f"完成：{len(heroes)} 个英雄，估算数据 {estimated or '无'}，无数据 {nodata or '无'}")


if __name__ == "__main__":
    sys.exit(main())
