/* Anonymous feedback, shared by both renderers. Never sends local records automatically. */
'use strict';
(function(){
  const ui = window.OW.ui = window.OW.ui || {};
  const categories = ['Bug','克制数据','功能建议'];
  const key = 'owpick.feedbackDraft';
  const slug = v => typeof v === 'string' && /^[a-z0-9_-]{1,80}$/i.test(v);
  function context(D,state,cfg){
    const heroes = team => (team || []).map(s=>s?.hero).filter(id=>slug(id) && D.H[id]).slice(0,6);
    const rank = D.rankRange(), map = D.curMap()?.id;
    return {mode:cfg.slots===6?'6v6':'5v5', rank:rank ? rank.slice(0,2) : null, map:slug(map)?map:null,
      ally:heroes(state.ally), enemy:heroes(state.enemy)};
  }
  function endpoint(value){
    try { const u = new URL(value); return u.protocol==='https:' && !u.username && !u.password && !u.hash && !u.search ? u.href : ''; } catch { return ''; }
  }
  function payload(category,message,version,includeContext,game){
    return {category:categories.includes(category)?category:'Bug', message:String(message||'').trim().slice(0,2000),
      version:String(version||'unknown').replace(/^v/i,'').replace(/[^0-9A-Za-z.+-]/g,'').slice(0,40)||'unknown',
      ...(includeContext ? {context:{mode:game.mode,rank:game.rank,map:game.map,ally:game.ally,enemy:game.enemy}} : {})};
  }
  function mount(trigger,version,game){
    if(!trigger) return;
    const dialog=document.createElement('dialog');
    dialog.className='feedback-dialog';
    dialog.setAttribute('aria-label','匿名意见反馈');
    dialog.innerHTML='<h2>匿名意见反馈</h2><p class="small muted">不需要登录。只发送你确认的文字、版本与可选的本局阵容摘要。请勿填写账号、邮箱、真实姓名或其他私人信息。</p><label>反馈类型<select data-f="category"><option>Bug</option><option>克制数据</option><option>功能建议</option></select></label><label>反馈内容<textarea data-f="message" maxlength="2000" placeholder="发生了什么？你希望怎样改进？"></textarea></label><label class="feedback-check"><input type="checkbox" data-f="context">附上本局阵容、模式、段位和地图（不含截图、账号或对局记录）</label><p class="small muted">发送预览</p><pre data-f="preview"></pre><label class="feedback-check"><input type="checkbox" data-f="consent">我已查看预览，同意匿名发送以上内容</label><p class="small feedback-status" data-f="status" role="status" aria-live="polite"></p><div class="row"><button data-f="copy">复制反馈</button><span class="spacer"></span><button data-f="close">关闭</button><button class="primary" data-f="submit">匿名提交</button></div>';
    document.body.append(dialog);
    const el = k=>dialog.querySelector('[data-f="'+k+'"]');
    let selectedGame, busy=false, status='', p;
    const getEndpoint=()=>endpoint(window.OWPICK_FEEDBACK_ENDPOINT);
    const draft=()=>{try{localStorage.setItem(key, JSON.stringify({category:el('category').value,message:el('message').value}));}catch{}};
    function update(resetConsent=false){
      p=payload(el('category').value,el('message').value,version(),el('context').checked,selectedGame||{});
      if(resetConsent) el('consent').checked=false;
      el('preview').textContent=JSON.stringify(p,null,2);
      el('submit').disabled=busy || !getEndpoint() || !p.message || !el('consent').checked;
      el('status').textContent=busy?'正在提交…':status||(!getEndpoint()?'反馈服务尚未接通；草稿留在本机，可复制反馈。':'匿名反馈服务已配置。');
    }
    trigger.addEventListener('click',()=>{
      if(dialog.open) return;
      selectedGame=game(); status=''; el('context').checked=false; el('consent').checked=false;
      try{const data=JSON.parse(localStorage.getItem(key)||'{}');el('category').value=categories.includes(data.category)?data.category:'Bug';el('message').value=typeof data.message==='string'?data.message.slice(0,2000):'';}catch{}
      update(); dialog.showModal();
    });
    for(const name of ['category','message','context']) el(name).addEventListener(name==='message'?'input':'change',()=>{status='';draft();update(true);});
    el('consent').addEventListener('change',()=>update());
    el('close').onclick=()=>{if(!busy) {draft();dialog.close();}};
    dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();else draft();});
    el('copy').onclick=async()=>{try{await navigator.clipboard.writeText(JSON.stringify(p,null,2));status='已复制，可自行发送。';}catch{status='无法自动复制，请选中预览里的文字手动复制。';}update();};
    el('submit').onclick=async()=>{
      const url=getEndpoint(); if(busy||!url||!el('consent').checked||!p.message)return;
      busy=true; status=''; update();
      // Lock the reviewed payload during submission.
      for(const k of ['category','message','context','consent','close'])el(k).disabled=true;
      try{
        const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...p,consent:true}),credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'});
        if(!res.ok) throw Error(String(res.status));
        const reply=await res.json();
        if(!reply.ok||!reply.id)throw Error('invalid response');
        el('message').value='';el('context').checked=false;el('consent').checked=false;draft();
        status='已提交，谢谢你的反馈。编号：'+String(reply.id).slice(0,40);
      }catch(e){status=e.message==='429'?'提交频率过高，请稍后重试；草稿已保留。':'提交失败，草稿已保留，可重试或复制反馈。';}
      finally{busy=false;for(const k of ['category','message','context','consent','close'])el(k).disabled=false;update();}
    };
  }
  ui.feedback={mount,context,endpoint,payload};
})();
