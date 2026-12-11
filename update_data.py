#!/usr/bin/env python3
"""OWPick 数据更新脚本（只用 Python 标准库）。

- 英雄名单 / 职业：OverFast API (https://overfast-api.tekrop.fr)
- 克制分数：Counterwatch 对局统计 (https://www.counterwatch.gg/stats/overwatch/counters)
  分数含义：M[a][b] > 0 表示 a 克 b，0 表示不分上下（5v5 数据）。

用法:
    python update_data.py                 # 生成 data.js 和 data.json
    python update_data.py --cache DIR     # 复用 DIR 里 12 小时内下载过的页面
生成的 data.json 可以放到 GitHub 等任意可公开访问的地址，在网页「设置」里填上该地址即可联网更新。
"""
import argparse
import datetime
import json
import os
import re
import sys
import time
import urllib.request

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


def parse_counter_page(html):
    """返回 {英雄slug: 分数}，分数 = 该英雄克制本页英雄的程度。"""
    out = {}
    for chunk in html.split('<li><div class="group flex items-stretch')[1:]:
        chunk = chunk[:6000]
        s = re.search(r'href="/stats/overwatch/heroes/([a-z0-9-]+)"', chunk)
        r = re.search(r'leading-none[^"]*">([+-]?[\d.]+)</span>', chunk)
        if s and r and s.group(1) not in out:
            out[s.group(1)] = float(r.group(1))
    return out


def fetch_page(slug, cache):
    if cache:
        p = os.path.join(cache, slug + ".html")
        if os.path.exists(p) and time.time() - os.path.getmtime(p) < 12 * 3600:
            with open(p, encoding="utf-8") as f:
                return f.read(), False
    html = get(f"{CW}/stats/overwatch/counters/{slug}")
    if cache:
        os.makedirs(cache, exist_ok=True)
        with open(os.path.join(cache, slug + ".html"), "w", encoding="utf-8") as f:
            f.write(html)
    return html, True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", help="页面缓存目录")
    args = ap.parse_args()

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

    print("获取克制统计…")
    sitemap = get(f"{CW}/sitemap.xml")
    slugs = sorted(set(re.findall(r"stats/overwatch/counters/([a-z0-9-]+)<", sitemap)) - {"6v6", "stadium"})
    M = {h["id"]: {} for h in heroes}
    for i, slug in enumerate(slugs):
        html, fresh = fetch_page(slug, args.cache)
        tgt = keymap.get(norm(slug))
        if not tgt:
            print("  跳过未知英雄", slug)
            continue
        for x, v in parse_counter_page(html).items():
            a = keymap.get(norm(x))
            if a:
                M[a][tgt] = v
                M[tgt][a] = -v
        print(f"  [{i + 1}/{len(slugs)}] {slug}")
        if fresh:
            time.sleep(1.5)

    estimated = []
    for a, row in MANUAL.items():
        for b, v in row.items():
            if a in M and b in M and b not in M[a]:
                M[a][b] = float(v)
                M[b][a] = -float(v)
                if a not in estimated:
                    estimated.append(a)
    nodata = [h["id"] for h in heroes if not M[h["id"]]]
    if len(nodata) > len(heroes) * 0.2:
        # 大概率是网站改版导致解析失败，不要用残缺数据覆盖旧数据
        print(f"错误：{len(nodata)}/{len(heroes)} 个英雄没有克制数据，放弃写入")
        return 1

    ids = [h["id"] for h in heroes]
    matrix = [[(round(M[a][b], 1) if b in M[a] else None) for b in ids] for a in ids]
    data = {
        "version": 1,
        "updated": datetime.date.today().isoformat(),
        "source": "Counterwatch 5v5 对局统计 + OverFast API 英雄名单",
        "heroes": heroes,
        "matrix": matrix,
        "estimated": estimated,
        "nodata": nodata,
    }
    with open(os.path.join(HERE, "data.json"), "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(HERE, "data.js"), "w", encoding="utf-8") as f:
        f.write("// 由 update_data.py 自动生成，请勿手动编辑\nwindow.OWPICK_DATA = ")
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    print(f"完成：{len(heroes)} 个英雄，估算数据 {estimated or '无'}，无数据 {nodata or '无'}")


if __name__ == "__main__":
    sys.exit(main())
