"""Preview-only browser regression tests. No external service access or real user data."""
import json
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from contextlib import ExitStack
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parent.parent
OUT=ROOT/'preview-screenshots'
OUT.mkdir(exist_ok=True)
class PreviewHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

with ThreadingHTTPServer(('127.0.0.1',0),partial(PreviewHandler,directory=str(ROOT))) as server, ExitStack() as cleanup, sync_playwright() as p:
    Thread(target=server.serve_forever,daemon=True).start()
    cleanup.callback(server.shutdown)
    base=f'http://127.0.0.1:{server.server_port}/'
    browser=p.chromium.launch(channel="msedge",headless=True)
    for path,label in [('index.html','web'),('desktop/app.html','desktop')]:
        ctx=browser.new_context(viewport={'width':1280,'height':900})
        page=ctx.new_page()
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        def route(req):
            if req.request.url.startswith(base): return req.continue_()
            if req.request.url=='https://github.com/MiraiQWQ/OWPick/issues': return req.fulfill(status=200,content_type='text/html',body='<title>Mock Issues</title>')
            return req.abort()
        ctx.route('**/*',route)
        page.goto(base+path,wait_until='domcontentloaded')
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
        notice='6v6 开发中，推荐可能不准'
        assert '开发中' in page.locator('#modeSeg button[data-n="6"]').inner_text()
        assert notice in page.locator('#rankBox').inner_text()
        assert '6v6 仅全段位实测，段位筛选仅对 5v5 生效' in page.locator('#rankBox').inner_text()
        page.evaluate("OW.session.setHero('enemy',5,'pharah')")
        dialog=page.locator('#counterDialog')
        page.locator('#enemySlots .lookup').click()
        assert notice in dialog.inner_text()
        assert '法老之鹰' in dialog.inner_text()
        assert '同场死亡净值' in dialog.inner_text() and '韩服' not in dialog.inner_text()
        page.keyboard.press('Escape')
        dialog.wait_for(state='hidden')
        page.keyboard.press('6')
        assert dialog.is_visible()
        page.keyboard.press('Escape')
        dialog.wait_for(state='hidden')
        page.locator('#enemySlots .pick').last.click()
        page.keyboard.press('6')
        assert not dialog.is_visible() and page.locator('.ow-pop.open').is_visible()
        page.keyboard.press('Escape')
        page.evaluate("""() => {
          ['widowmaker','mercy','winston','dva','ana'].forEach((h,i)=>OW.session.setHero('enemy',i,h));
          OW.session.setHero('ally',0,'dva');
        }""")
        page.locator('#roleSeg [data-role=all]').click()
        for key in '123456':
            page.keyboard.press(key)
            assert dialog.is_visible() and '同场死亡净值' in dialog.inner_text(),(key,dialog.inner_text(),page.evaluate("OW.cfg.poolOnly"))
            page.keyboard.press('Escape')
            dialog.wait_for(state='hidden')
        page.locator('#roleSeg [data-role=tank]').click()
        assert '很搭' in page.locator('#recList').inner_text()
        six_summary=page.evaluate("OW.recommend.deskSummary()")
        assert len(six_summary['counters'])==6 and six_summary['counters'][5]['rows']
        page.evaluate("OW.session.setHero('ally',1,'ana'); OW.session.toggleMe(1)")
        assert page.locator('#roleSeg [data-role=support].on').is_visible()
        page.locator('#roleSeg [data-role=tank]').click()
        assert '跨职责' in page.locator('#recList').inner_text()
        assert '没有支援' in page.locator('#recList').inner_text()
        page.locator('#roleSeg [data-role=all]').click()
        assert '唯一支援' in page.locator('#recList').inner_text()
        page.locator('#roleSeg [data-role=tank]').click()
        page.evaluate("OW.session.setHero('ally',2,'winston')")
        assert '最多选择 2 名重装' in page.locator('#recList').inner_text()
        page.evaluate("OW.ui.card.open('brigitte')")
        page.locator('#heroCard details.duel summary').click()
        assert page.locator('#heroCard .duel th').all_text_contents()==['对手','综合分','对位击杀','同场死亡','机制纠偏','判定']
        assert '技能机制参考' in page.locator('#heroCard').inner_text()
        assert '韩服' not in page.locator('#heroCard .duel').inner_text()
        page.evaluate("OW.ui.card.close(); OW.session.setHero('ally',1,'tracer')")
        assert page.locator('#roleSeg [data-role=damage].on').is_visible()
        page.locator('#roleSeg [data-role=all]').click()
        page.locator('#modeSeg button[data-n="5"]').click()
        assert notice not in page.locator('#rankBox').inner_text()
        assert not page.locator('#roleSeg').is_visible()
        assert page.evaluate('OW.session.state.roleOverride') is None
        page.evaluate('OW.session.clearLineup()')
        practice_summary=page.evaluate('''() => {
          const {session:S,data:D}=OW;
          D.setRank(null);
          ['moira','lucio','zarya','reaper','venture'].forEach((id,i)=>S.setHero('ally',i,id));
          ['sigma','pharah','echo','mercy','juno'].forEach((id,i)=>S.setHero('enemy',i,id));
          S.toggleMe(0);
          D.setMap('havana');
          return OW.recommend.deskSummary();
        }''')
        assert '对空' in page.locator('#recList .practice-option').inner_text()
        assert '长枪线' in page.locator('#recList .terrain').inner_text()
        page.evaluate("OW.data.setMap('')")
        assert page.locator('#recList .terrain').count()==0
        page.evaluate("OW.session.clearLineup(); OW.data.setRank(5)")
        # A missing pair may use observed data only when the user chose all ranks.
        page.evaluate("""() => {
          const D=OW.data;
          const data=structuredClone(D.DATA);
          delete data.nexon.tiers[0].reaper.widowmaker;
          delete data.nexon.tiers[6].reaper.widowmaker;
          if(!D.useData(data,'test'))throw Error('invalid fixture');
          OW.session.setHero('ally',0,'reaper');
          OW.session.toggleMe(0);
          OW.session.setHero('enemy',0,'widowmaker');
        }""")
        assert '数据不足' in page.locator('#recList').inner_text()
        page.locator('#rankBox select[data-rank=lo]').select_option('')
        page.locator('#recList .cur-stage details.duel summary').click()
        assert page.locator('#recList .cur-stage .duel tbody td').nth(2).inner_text()=='—'
        for selector in ['#recList .cur-stage .duel','#footNote']:
            text=page.locator(selector).inner_text()
            assert '暂缺韩服数据' in text and '75% 对位击杀 + 50% 同场死亡' in text,text
        page.evaluate("OW.data.useData(window.OWPICK_DATA,'restore'); OW.session.clearLineup()")
        # Verify real Nexon winrate updates by rank in hero detail card (Reaper vs Widowmaker: Plat 51.4%, Emerald 51.5%, Diamond 53.9%).
        for rank_val, expected_pct in [('3', '51.4%'), ('4', '51.5%'), ('5', '53.9%')]:
            page.locator('#rankBox select[data-rank=lo]').select_option(rank_val)
            page.evaluate("OW.ui.card.open('reaper')")
            page.locator('#heroCard details.duel summary').click()
            assert page.locator('#heroCard .duel th').all_text_contents()==['对手','综合分','韩服胜率','对位击杀','同场死亡','机制纠偏','判定']
            card_text = page.locator('#heroCard').inner_text()
            assert expected_pct in card_text, (rank_val, expected_pct)
        page.evaluate("OW.ui.card.close()")
        page.locator('#rankBox select[data-rank=lo]').select_option('5')
        link=page.locator('#btnFeedback')
        neighbor=page.locator('#btnPool' if label=='web' else 'nav button[data-page=settings]')
        def button_style(element):
            return element.evaluate("""el=>{
                const css=getComputedStyle(el);
                return ['font','letterSpacing','color','backgroundColor','padding','clipPath','height','gap']
                    .map(key=>css[key]);
            }""")
        page.mouse.move(0,0)
        page.wait_for_timeout(160)
        assert button_style(link)==button_style(neighbor),label
        neighbor.hover()
        page.wait_for_timeout(160)
        hover_style=button_style(neighbor)
        link.hover()
        page.wait_for_timeout(160)
        assert button_style(link)==hover_style,label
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
            ally=page.locator('#allyCard').bounding_box()
            center=page.locator('#recCard').bounding_box()
            enemy=page.locator('#enemyCard').bounding_box()
            assert center['x']>ally['x']+ally['width']-1
            assert enemy['x']>center['x']+center['width']-1
            assert abs(center['y']-ally['y'])<8 and abs(enemy['y']-ally['y'])<8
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
            assert page.locator('#recList .verdict').is_visible()
            assert '难打' in page.locator('#recList').inner_text()
            assert '好打' in page.locator('#recList').inner_text()
            assert not page.locator('#roleSeg').is_visible()
            assert page.locator('#recList .hero-pick').count()==page.evaluate('OW.recommend.recList().rows.length')
            assert all(g.locator('.chips').count()==2 for g in page.locator('#recList .hero-pick').all())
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
            page.locator('#recList [data-hero]').first.click()
            assert page.locator('#heroCard').is_visible()
            page.evaluate('OW.ui.card.close()')
            page.set_viewport_size({'width':1000,'height':750})
            ally=page.locator('#allyCard').bounding_box()
            center=page.locator('#recCard').bounding_box()
            enemy=page.locator('#enemyCard').bounding_box()
            assert center['x']>=ally['x']+ally['width']-1
            assert enemy['x']>=center['x']+center['width']-1
            assert page.evaluate("document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth + 1")
            page.screenshot(path=str(OUT/'desktop-clean-1000.png'))
            page.set_viewport_size({'width':1280,'height':900})
        page.screenshot(path=str(OUT/(label+'-game.png')))
        if label=='desktop':
            page.evaluate('''()=>{
                const s=OW.session.state,h=OW.history;
                s.me=0;
                for(const [team,ids] of Object.entries({ally:['tracer','ashe','winston','lucio','ana'],enemy:['roadhog','pharah','junkrat','ana','kiriko']}))
                    ids.forEach((hero,i)=>Object.assign(s[team][i],{hero,manual:true,thumbUrl:'data:image/test'}));
                h.histNewShot(true); h.noteMe();
                s.enemy[4].hero='mercy'; h.noteMe();
                h.histNewShot(false); s.ally[0].hero='echo'; h.noteMe();
            }''')
            assert 'data:image' not in page.evaluate("localStorage.getItem('owpick.history')")
            page.reload(wait_until='domcontentloaded')
            page.locator('[data-page="history"]').first.click()
            review=page.locator('[data-review]').first
            review.click()
            moments=page.locator('.match-moment')
            assert moments.count()==2
            assert '猎空' in moments.first.inner_text() and '天使' in moments.first.inner_text()
            assert '回声' in moments.last.locator('tbody tr').first.inner_text()
            page.locator('#gameTable').screenshot(path=str(OUT/'history-example.png'))
            review.click()
            assert moments.count()==0
        assert not errors,errors
        print(label,'PASS: rank synchronization/persistence; pool; 5v5/6v6; direct GitHub Issues link; no renderer errors')
        ctx.close()
    overlay=browser.new_page(viewport={'width':340,'height':900})
    overlay.add_init_script("window.ov={onData:f=>window.display=f,onToast(){},onAdjust(){},size(){}}")
    for stream in [0,1]:
        overlay.goto(f'http://127.0.0.1:{server.server_port}/desktop/overlay.html?stream={stream}')
        overlay.evaluate('summary=>display({kind:"result",summary})',practice_summary)
        body=overlay.locator('#body').inner_text()
        assert notice not in body
        assert all(word in body for word in ['专项备选','对空','长枪线']),body
        assert overlay.locator('#box').evaluate('el=>el.scrollWidth<=el.clientWidth')
        overlay.evaluate("""display({kind:'result',summary:{
            mode:5,source:'白金 · 2026-12-31 + 对位击杀',level:'consider',hero:'死神 -1.8',verdict:'可以考虑换人',
            warning:'数据不足 · 天使',lines:['死神 · 综合对位 -1.8','数据不足 · 天使','可以考虑换人'],
            picks:[{name:'回声',score:'+3.0',good:'暂无',bad:'暂无',note:'综合对位分更高'},
                   {name:'卡西迪',score:'+1.0',good:'飞天猫 +7.2',bad:'暂无',target:'飞天猫',
                    note:'仅针对 飞天猫',missing:'数据不足 · 安娜'}]}})""")
        body=overlay.locator('#body').inner_text()
        for phrase in ['仅针对 飞天猫','数据不足 · 天使','数据不足 · 安娜','综合对位分更高','可以考虑换人','+3.0']:
            assert phrase in body,body
        overlay.evaluate("""()=>{
            window.result={kind:'result',slot:5,hotkey:'Tab+I',summary:{
                mode:5,source:'钻石 · 2026-12-31 + 对位击杀',lines:['综合推荐'],verdict:'综合推荐',
                picks:[{name:'回声',score:'+3.0',good:'路霸 +4.0',bad:'暂无'}],
                counters:[null,{enemy:'天使',message:'当前可选英雄中没有综合占优的英雄',rows:[]},null,null,
                    {enemy:'法老之鹰',message:'',rows:[{name:'艾什',score:'+2.4',wr:'46.9%'}]}]}};
            display(result);
        }""")
        body=overlay.locator('#body').inner_text()
        assert body.index('综合推荐') < body.index('回声') < body.index('敌方 5')
        assert '返回综合推荐' not in body
        for phrase in ['敌方 5','法老之鹰 的克星','艾什','+2.4','46.9%','好打']:
            assert phrase in body,body
        assert 'undefined' not in body,body
        overlay.evaluate("display({...result,slot:1})")
        assert '尚未识别' in overlay.locator('#body').inner_text()
        overlay.evaluate("display({...result,slot:2,cycle:true})")
        body=overlay.locator('#body').inner_text()
        assert body.index('回声') < body.index('综合占优') < body.index('Tab+1 轮换敌人')
        overlay.evaluate('summary=>display({kind:"result",slot:6,cycle:true,summary})',six_summary)
        body=overlay.locator('#body').inner_text()
        for word in ['敌方 6','很搭','同场净值','Tab+1 轮换敌人']:
            assert word in body,body
        assert '韩服' not in body
        assert notice in body
        overlay.evaluate('summary=>display({kind:"result",detail:"brief",summary})',six_summary)
        assert notice in overlay.locator('#body').inner_text()
        assert overlay.locator('#box').evaluate('el=>el.scrollWidth<=el.clientWidth')
    print('overlay PASS: regular and stream, single-enemy lookup')
    browser.close()
