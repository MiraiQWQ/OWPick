/* Public write-only endpoint. No client authentication or admin API. */
const MAX_BODY=16384;
const allowedCategories=new Set(['Bug','克制数据','功能建议']);
const validId=x=>typeof x==='string'&&/^[a-z0-9_-]{1,80}$/i.test(x);
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const only=(x,fields)=>plain(x)&&Object.keys(x).every(k=>fields.includes(k));
export function validate(x){
  if(!only(x,['category','message','version','context','consent'])||x.consent!==true||
    !allowedCategories.has(x.category)||typeof x.message!=='string'||!x.message.trim()||x.message.length>2000||
    typeof x.version!=='string'||!/^[A-Za-z0-9.+-]{1,40}$/.test(x.version)) return null;
  let context=null;
  if(Object.hasOwn(x,'context')){
    const c=x.context;
    if(!only(c,['mode','rank','map','ally','enemy'])||!['5v5','6v6'].includes(c.mode)||
      !(c.rank===null||(Array.isArray(c.rank)&&c.rank.length===2&&c.rank.every(v=>Number.isInteger(v)&&v>=0&&v<=7)&&c.rank[0]<=c.rank[1]))||
      !(c.map===null||validId(c.map))||
      ![c.ally,c.enemy].every(t=>Array.isArray(t)&&t.length<=(c.mode==='6v6'?6:5)&&t.every(validId)))return null;
    context={mode:c.mode,rank:c.rank,map:c.map,ally:c.ally,enemy:c.enemy};
  }
  return {category:x.category,message:x.message.trim(),version:x.version,context};
}
async function boundedJson(req){
  if(Number(req.headers.get('content-length'))>MAX_BODY)throw Error('size');
  const reader=req.body?.getReader();if(!reader)throw Error('json');
  const parts=[];let size=0;
  try{
    for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;
      if(size>MAX_BODY){await reader.cancel();throw Error('size');}parts.push(value);}
  }finally{reader.releaseLock();}
  const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
export default {
  async fetch(req,env){
    const origin=req.headers.get('Origin');
    const allowed=new Set((env.ALLOWED_ORIGINS||'https://miraiqwq.github.io,owpick://app').split(',').map(s=>s.trim()).filter(Boolean));
    const headers={'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8','Vary':'Origin','X-Content-Type-Options':'nosniff'};
    if(origin&&allowed.has(origin))headers['Access-Control-Allow-Origin']=origin;
    const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers});
    if(new URL(req.url).pathname!=='/feedback')return reply(404,{error:'not_found'});
    if(!origin||!allowed.has(origin))return reply(403,{error:'origin'});
    if(req.method==='OPTIONS'){
      if(req.headers.get('Access-Control-Request-Method')!=='POST')return reply(405,{error:'method'});
      return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600'}});
    }
    if(req.method!=='POST')return reply(405,{error:'method'});
    if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('Content-Type')||''))return reply(415,{error:'content_type'});
    // Cloudflare's edge key is used only for ephemeral rate limiting, never stored in D1.
    try{const limit=await env.FEEDBACK_LIMITER.limit({key:req.headers.get('CF-Connecting-IP')||'anonymous'});
      if(!limit.success)return reply(429,{error:'rate_limit'});
    }catch{return reply(503,{error:'unavailable'});}
    let raw;try{raw=await boundedJson(req);}catch(e){return reply(e.message==='size'?413:400,{error:'invalid_body'});}
    const data=validate(raw);if(!data)return reply(422,{error:'invalid_fields'});
    const id=crypto.randomUUID(), at=new Date().toISOString();
    try{
      const result=await env.DB.prepare('INSERT INTO feedback (id, received_at, category, version, message, context_json) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(id,at,data.category,data.version,data.message,data.context?JSON.stringify(data.context):null).run();
      if(result?.success===false)throw Error('insert');
    }catch{return reply(503,{error:'unavailable'});}
    return reply(201,{ok:true,id});
  }
};
