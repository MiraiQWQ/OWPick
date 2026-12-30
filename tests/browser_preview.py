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
        if label=='desktop':
            page.locator('#rankBox select[data-rank=lo]').select_option('5')
            page.locator('#btnClear').click()
            assert not page.locator('#shotCard').evaluate('(el)=>el.open')
            assert not page.locator('#thumb').is_visible()
            assert page.locator('#btnCapture').is_visible()
            assert page.locator('#prefGrid').count()==0
            assert page.locator('#profilePrefGrid input[data-pref]').count()>0
            left=page.locator('.lineup-col').bounding_box()
            right=page.locator('.recommend-col').bounding_box()
            assert right['x']>left['x']+left['width']-1
            assert abs(right['y']-left['y'])<5
            assert page.locator('#allySlots .slot').count()==5
            assert page.locator('#enemySlots .slot').count()==5
            page.locator('#shotCard summary').click()
            assert page.locator('#shotEmpty').is_visible()
            assert not page.locator('#thumb').is_visible(), 'blank canvas should stay hidden'
            page.locator('#shotCard summary').click()
            page.locator('#enemySlots .pick').first.click()
            assert page.locator('.ow-pop.open').is_visible()
            page.keyboard.press('Escape')
            page.locator('#modeSeg button[data-n="6"]').click()
            assert page.locator('#allySlots .slot').count()==6 and page.locator('#enemySlots .slot').count()==6
            page.locator('#modeSeg button[data-n="5"]').click()
            page.wait_for_timeout(3500)
            page.screenshot(path=str(OUT/'desktop-clean-empty.png'))
            # Synthetic manually entered, complete 5v5 match; no real user data or result inference.
            page.evaluate("""() => {
              const a=['winston','ashe','tracer','ana','lucio'];
              const e=['dva','pharah','reaper','mercy','kiriko'];
              for(const [team,ids] of [['ally',a],['enemy',e]]){
                ids.forEach((id,i)=>{ if(!OW.data.H[id])throw Error('Unknown hero '+id); Object.assign(OWPick.state[team][i],{hero:id,manual:true}); });
              }
              OWPick.state.me=1; OWPick.state.meManual=true; OWPick.state.clock=120; OWPick.renderAll();
            }""")
            assert page.locator('#swapCard').is_visible()
            assert page.locator('#swapVerdict .verdict').count()==1
            assert page.locator('#recList .quick-row').count()>0
            assert page.locator('#recList .quick-row').count()<=3
            assert not page.locator('#recDetails').evaluate('(el)=>el.open')
            assert page.locator('#recFull .rec').count()>0
            assert page.locator('#matchHeadline').inner_text().startswith('粗估')
            assert page.locator('#recList').bounding_box()['y']<600
            assert page.locator('#btnPaste').is_visible()
            # Clipboard button path: simulate OS clipboard values in Chromium.
            # Real Electron clipboard uses the isolated IPC bridge instead.
            page.evaluate("""() => {
              Object.defineProperty(navigator,'clipboard',{configurable:true,value:{read:async()=>[]}});
            }""")
            page.locator('#btnPaste').click()
            page.wait_for_function("document.querySelector('#owToast')?.textContent.includes('剪贴板里没有图片')")
            page.evaluate("""async () => {
              const c=document.createElement('canvas');c.width=128;c.height=72;
              const blob=await new Promise(r=>c.toBlob(r,'image/png'));
              window.testPasteBlob=blob;
              navigator.clipboard.read=async()=>[{types:['image/png'],getType:async()=>blob}];
            }""")
            page.locator('#btnPaste').click()
            page.wait_for_function("document.querySelector('#owToast')?.textContent.includes('原阵容已保留')")
            assert page.evaluate("OWPick.state.ally[1].hero==='ashe' && OWPick.state.enemy[1].hero==='pharah'")
            page.evaluate("""() => {
              // A real image paste event must hit the existing classifier, and text paste must remain untouched.
              const d=new DataTransfer();
              d.items.add(new File([window.testPasteBlob],'ordinary.png',{type:'image/png'}));
              const ev=new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true});
              document.body.dispatchEvent(ev);
              if(!ev.defaultPrevented)throw Error('image paste not handled');
              const txt=new DataTransfer();txt.setData('text/plain','hello');
              const te=new ClipboardEvent('paste',{clipboardData:txt,bubbles:true,cancelable:true});
              document.body.dispatchEvent(te);
              if(te.defaultPrevented)throw Error('text paste was blocked');
            }""")
            page.wait_for_function("document.querySelector('#owToast')?.textContent.includes('原阵容已保留')")
            assert page.evaluate("OWPick.state.ally[1].hero==='ashe' && OWPick.state.enemy[1].hero==='pharah'")
            # Wait for any paste status to clear before taking the clean screenshot.
            page.wait_for_timeout(3500)
            page.screenshot(path=str(OUT/'desktop-clean-match.png'))
            page.locator('#recDetails summary').click()
            assert page.locator('#recFull .rec').first.is_visible()
            page.locator('#recDetails summary').click()
            page.locator('#matchCard summary').click()
            assert page.locator('#matchBody .mhead').is_visible()
            page.locator('#matchCard summary').click()
            page.locator('#swapDetails summary').click()
            assert page.locator('#swapBody .swap').first.is_visible()
            page.locator('#swapDetails summary').click()
            page.set_viewport_size({'width':1000,'height':750})
            left=page.locator('.lineup-col').bounding_box()
            right=page.locator('.recommend-col').bounding_box()
            assert right['x']>=left['x']+left['width']-1
            assert page.evaluate("document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth + 1")
            page.screenshot(path=str(OUT/'desktop-clean-1000.png'))
            page.set_viewport_size({'width':1280,'height':900})
        page.screenshot(path=str(OUT/(label+'-game.png')))
        assert not errors,errors
        print(label,'PASS: rank synchronization/persistence; pool; 5v5/6v6; direct GitHub Issues link; no renderer errors')
        ctx.close()
    browser.close()
