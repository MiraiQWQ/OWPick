"""Preview-only browser regression tests. No external service access or real user data."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parent.parent
OUT=ROOT/'preview-screenshots'
OUT.mkdir(exist_ok=True)
with sync_playwright() as p:
    executable=os.getenv('CHROME_BIN')
    opts={'headless':True,'args':['--no-sandbox','--disable-dev-shm-usage']}
    if executable: opts['executable_path']=executable
    browser=p.chromium.launch(**opts)
    for path,label in [('index.html','web'),('desktop/app.html','desktop')]:
        ctx=browser.new_context(viewport={'width':1280,'height':900})
        page=ctx.new_page()
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        def route(req):
            if req.request.url.startswith('http://127.0.0.1:8765/'): return req.continue_()
            if req.request.url=='https://github.com/MiraiQWQ/OWPick/issues': return req.fulfill(status=200,content_type='text/html',body='<title>Mock Issues</title>')
            return req.abort()
        ctx.route('**/*',route)
        page.goto('http://127.0.0.1:8765/'+path,wait_until='domcontentloaded')
        page.wait_for_selector('#rankBox select[data-rank=lo]')
        page.locator('#rankBox select[data-rank=lo]').select_option('3')
        page.locator('#btnPool' if label=='web' else 'nav button[data-page=pool]').click()
        assert page.locator('#profileRankBox select[data-rank=lo]').input_value()=='3'
        page.locator('#profileRankBox select[data-rank=lo]').select_option('5')
        assert page.locator('#rankBox select[data-rank=lo]').input_value()=='5'
        pool_button=page.locator(('#poolList' if label=='web' else '#poolGrid')+' [data-pool=ashe]')
        pool_button.click()
        assert pool_button.evaluate('(el)=>el.classList.contains("on")')
        page.locator('#profileRankBox').scroll_into_view_if_needed()
        page.screenshot(path=str(OUT/(label+'-profile.png')))
        pool_button.scroll_into_view_if_needed()
        page.screenshot(path=str(OUT/(label+'-pool.png')))
        if label=='web': page.locator('#poolClose').click()
        else: page.locator('nav button[data-page=game]').click()
        page.reload(wait_until='domcontentloaded')
        page.wait_for_selector('#rankBox select[data-rank=lo]')
        assert page.locator('#rankBox select[data-rank=lo]').input_value()=='5'
        page.locator('#modeSeg button[data-n="6"]').click()
        assert '6v6' in page.locator('#rankBox').inner_text()
        page.locator('#modeSeg button[data-n="5"]').click()
        link=page.locator('#btnFeedback')
        assert link.get_attribute('href')=='https://github.com/MiraiQWQ/OWPick/issues'
        with page.expect_popup() as pop:
            link.click()
        popup=pop.value
        popup.wait_for_load_state('domcontentloaded')
        assert popup.url=='https://github.com/MiraiQWQ/OWPick/issues',popup.url
        popup.close()
        # No feedback form, no submission, and no personal data sent.
        assert page.locator('dialog.feedback-dialog').count()==0
        page.screenshot(path=str(OUT/(label+'-game.png')))
        assert not errors,errors
        print(label,'PASS: rank synchronization/persistence; pool; 5v5/6v6; direct GitHub Issues link; no renderer errors')
        ctx.close()
    browser.close()
