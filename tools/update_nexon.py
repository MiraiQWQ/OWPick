"""Refresh Korean competitive matchup totals from Nexon's hero statistics page.
Run with Python, Playwright and Edge installed. Only publish a completed batch.
"""
import json
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlparse
import os
import sys

ROOT = Path(__file__).resolve().parents[1]
PAGE = 'https://overwatch.nexon.com/hero/rate/reaper'


def fetch(page, url):
    for delay in (0, 2, 5):
        time.sleep(delay)
        result = page.evaluate("""async url => {
          try {
            const r = await fetch(url, {credentials:'include', signal:AbortSignal.timeout(15000)});
            return r.ok ? await r.json() : {status:r.status};
          } catch {return {status:'unavailable'}}
        }""", url)
        if result['status'] == 'success':
            return result['data']['list']
        if result['status'] in (403, 429):
            break
    raise RuntimeError(f"{result['status']} {url}")


def collect(page):
    with page.expect_response(lambda r: '/Labs/pairs?' in r.url and r.ok) as response:
        page.goto(PAGE, wait_until='domcontentloaded')
    url = response.value.url
    season = parse_qs(urlparse(url).query)['season'][0]
    if 'queueType=2&tier=0&map=all&hero=' not in url:
        raise ValueError('Unexpected queue or tier')
    heroes = fetch(page, url.split('&hero=')[0].replace('/pairs?', '/heroes?'))
    ids = {h['heroHex']: h['heroId'] for h in heroes}
    roster = {h['id'] for h in json.loads((ROOT/'data.json').read_text('utf8'))['heroes']}
    if set(ids.values()) != roster:
        raise ValueError('Nexon roster changed')
    output = dict(source=PAGE, season=season, date=datetime.now(timezone.utc).date().isoformat(), tiers=[])
    for tier in range(9):
        rows = fetch(page, url.split('&hero=')[0].replace('tier=0', f'tier={tier}'))
        table = {hero: {} for hero in sorted(roster)}
        for row in rows:
            if row['rel'] != 2:
                continue
            a, b = ids[row['h1Hex']], ids[row['h2Hex']]
            wins, weight = row['h1Win'], row['w']
            if weight > 0 and 0 <= wins <= weight:
                table[a][b] = [wins, weight]
                table[b][a] = [weight-wins, weight]
        print(tier, sum(map(len,table.values())), table['reaper'].get('widowmaker'),
              [(k,len(v)) for k,v in table.items() if len(v)<50][:5],flush=True)
        if any(len(row) != len(roster)-1 for row in table.values()):
            raise ValueError(f'Incomplete tier {tier}')
        output['tiers'].append(table)
        time.sleep(.35)
    return output


def publish(output):
    # Leave the bundle timestamps for the other statistics unchanged.
    target = ROOT / 'data.json'
    data = json.loads(target.read_text(encoding='utf8'))
    data['nexon'] = output
    payload = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    script = ROOT / 'data.js'
    prefix = script.read_text(encoding='utf8').split('window.OWPICK_DATA = ')[0]
    tmp = target.with_suffix('.json.tmp')
    js_tmp = script.with_suffix('.js.tmp')
    tmp.write_bytes(payload.encode())
    js_tmp.write_bytes((prefix + 'window.OWPICK_DATA = ' + payload + ';\n').encode())
    js_tmp.replace(script)
    tmp.replace(target)


if __name__ == '__main__':
    from playwright.sync_api import sync_playwright
    headed = os.getenv('NEXON_HEADED') == '1' or bool(os.getenv('DISPLAY'))
    with sync_playwright() as pw:
        if sys.platform == 'win32' and not os.getenv('CI'):
            browser = pw.chromium.launch_persistent_context(
                str(Path.home()/'.owpick-nexon'), channel='msedge', headless=False)
        elif headed:
            print('Launching headed Chromium with DISPLAY=' + os.getenv('DISPLAY', ''), flush=True)
            browser = pw.chromium.launch(headless=False, args=['--no-sandbox'])
        else:
            browser = pw.chromium.launch()
        try:
            publish(collect(browser.new_page()))
        finally:
            browser.close()
