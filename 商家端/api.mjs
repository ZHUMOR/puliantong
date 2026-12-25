// 商家端接口。只用 Web 标准 API 与 D1 语法，本机 Node 和 Cloudflare Worker 共用。
// Worker 接入：if(isMerchantPath(url.pathname))return handle(req,env,ctx,url)
import {norm,valid,dist,eta,speeds,matches,industries,FRESH,REPLY_WINDOW} from './core.mjs';

const DAY=86400000,uid=()=>crypto.randomUUID();
export const isMerchantPath=p=>/^\/(merchant|market|inquiry)\/./.test(p);
function fail(message,code=400,extra){throw Object.assign(new Error(message),{code,extra})}
const send=(data,status=200,headers={})=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',...headers}});
const hex=buf=>[...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('');
export const sha=async s=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
export const codeHash=(id,code)=>sha('pl-merchant:'+id+':'+code.trim().toUpperCase());
export function newCode(n=12){
 const abc='ABCDEFGHJKMNPQRSTUVWXYZ23456789';let out='';
 while(out.length<n)for(const b of crypto.getRandomValues(new Uint8Array(n*2)))if(b<248&&out.length<n)out+=abc[b%31];
 return out
}
const dayOf=t=>Math.floor((t+8*3600000)/DAY); // 北京时间的日期序号

/* ---------- 输入校验 ---------- */
function str(v,max,label,min=0){
 const s=v===undefined||v===null?'':typeof v==='string'?v.trim():fail(label+'格式不正确');
 if(s.length<min)fail('请填写'+label);
 if(s.length>max)fail(label+'限 '+max+' 字');
 return s
}
function int(v,min,max,label){if(!Number.isSafeInteger(v)||v<min||v>max)fail(label+'请填 '+min+' 至 '+max+' 的整数');return v}
const optInt=(v,min,max,label)=>v===null||v===undefined||v===''?null:int(v,min,max,label);
function oneOf(v,list,label){if(!list.includes(v))fail('请核对'+label);return v}
function point(p){if(!Array.isArray(p)||!valid(p))fail('请核对高德坐标，经度 70 至 140，纬度 0 至 56');return p.map(n=>+n.toFixed(6))}
const HOOKS=['qyapi.weixin.qq.com','oapi.dingtalk.com','open.feishu.cn'];
function hook(v){
 const s=str(v,500,'提醒地址');if(!s)return '';
 let u;try{u=new URL(s)}catch{fail('提醒地址格式不正确')}
 if(u.protocol!=='https:'||u.port||u.username||!HOOKS.includes(u.hostname))fail('仅支持企业微信、钉钉或飞书群机器人的地址');
 return u.href
}
function skuInput(d,kind,now){
 const name=str(d.name,100,'品名规格',1),status=d.status===undefined?'in_stock':oneOf(d.status,['in_stock','low','out'],'库存状态');
 let expires=null;
 if(kind==='个人'){expires=d.expires===undefined?now+DAY:int(d.expires,now+60000,now+7*DAY+60000,'下架时间')}
 return {name,norm:norm(name),unit:str(d.unit,6,'单位',1),qty:optInt(d.qty,0,1e7,'数量'),prep:optInt(d.prep,0,1440,'备货分钟'),price:str(d.price,30,'参考价'),status,expires}
}

/* ---------- 公共数据操作 ---------- */
async function charge(db,key,cost,max,span){
 const now=Date.now(),part=Math.floor(now/span);
 const row=await db.prepare('INSERT INTO trip_usage(bucket,expires,used) VALUES(?,?,?) ON CONFLICT(bucket) DO UPDATE SET used=used+excluded.used WHERE used+excluded.used<=? RETURNING used').bind('m-'+key+':'+part,(part+1)*span,cost,max).first();
 if(!row)fail('操作太频繁，请稍后再试',429)
}
// 过期状态随请求惰性推进，不需要定时任务。
async function sweep(db,env,ctx,now){
 const {results:missed}=await db.prepare("UPDATE inquiry_offers SET status='timeout' WHERE status='pending' AND expires_at<=? RETURNING merchant_id").bind(now).all();
 for(const {merchant_id:id} of missed){
  const m=await db.prepare("UPDATE merchants SET miss_streak=miss_streak+1,open_status=CASE WHEN miss_streak+1>=3 AND open_status='online' THEN 'busy' ELSE open_status END WHERE id=? RETURNING miss_streak,open_status,webhook_url").bind(id).first();
  if(m?.miss_streak===3&&m.open_status==='busy'&&m.webhook_url)ctx.waitUntil(push(m.webhook_url,'已切换为忙碌','连续 3 单未响应，暂停派单。回到工作台可重新接单。'))
 }
 await db.batch([
  db.prepare("UPDATE inquiries SET status='expired',version=version+1,updated_at=? WHERE status='held' AND held_offer_id IN (SELECT id FROM inquiry_offers WHERE status='held' AND hold_until<=?)").bind(now,now),
  db.prepare("UPDATE inquiry_offers SET status='hold_expired' WHERE status='held' AND hold_until<=?").bind(now),
  db.prepare("UPDATE inquiries SET status='expired',version=version+1,updated_at=? WHERE status='searching' AND created_at+deadline_min*60000<=?").bind(now,now),
  db.prepare("UPDATE inquiry_offers SET status='cancelled' WHERE status IN ('available','partial') AND hold_until<=?").bind(now),
  db.prepare("UPDATE inquiry_offers SET status='cancelled' WHERE status IN ('pending','available','partial') AND inquiry_id IN (SELECT id FROM inquiries WHERE status IN ('expired','cancelled'))")
 ])
}
const plain=s=>String(s).replace(/[\[\]()<>*`#_~|\\\r\n]/g,' ');
async function push(address,title,text,link=''){
 const host=new URL(address).hostname;let body;
 const md='**'+plain(title)+'**\n\n'+plain(text)+(link?'\n\n[立即应答]('+link+')':'');
 if(host==='open.feishu.cn')body={msg_type:'text',content:{text:'铺链通 '+title+'\n'+text+(link?'\n'+link:'')}};
 else if(host==='oapi.dingtalk.com')body={msgtype:'markdown',markdown:{title:'铺链通 '+plain(title),text:'铺链通 '+md}};
 else body={msgtype:'markdown',markdown:{content:'铺链通 '+md}};
 try{
  const r=await fetch(address,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(8000),headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!r.ok)return false;
  const d=await r.json();
  return Number(d.errcode??d.code??d.StatusCode)===0
 }catch{return false}
}
async function body(req,url,max=6000){
 if(req.headers.get('Origin')!==url.origin||!req.headers.get('Content-Type')?.startsWith('application/json'))fail('请在铺链通页面中操作',403);
 if(Number(req.headers.get('Content-Length'))>max*3)fail('内容过长',413);
 const raw=await req.text();if(raw.length>max)fail('内容过长',413);
 let d;try{d=JSON.parse(raw||'{}')}catch{fail('请检查填写内容')}
 if(!d||typeof d!=='object'||Array.isArray(d))fail('请检查填写内容');
 return d
}
const cookieOf=(req,name)=>req.headers.get('Cookie')?.match(new RegExp('(?:^|;\\s*)'+name+'=([0-9a-f-]{36,64})(?:;|$)'))?.[1];
const setCookie=(url,name,value,age)=>name+'='+value+'; Path=/; Max-Age='+age+'; HttpOnly; SameSite=Strict'+(url.protocol==='https:'?'; Secure':'');

/* ---------- 商家端 ---------- */
const skuView=s=>({id:s.id,name:s.mat_name,unit:s.unit,qty:s.qty,prep:s.prep_min,price:s.price_hint,status:s.stock_status,confirmedAt:s.confirmed_at,expiresAt:s.expires_at});
const meView=(m,role)=>({
 id:m.id,name:m.name,kind:m.kind,p:[m.lng,m.lat],poiId:m.amap_poi_id||'',place:m.pickup_place,industry:m.industry_id,
 prep:m.default_prep_min,status:m.open_status,hours:m.open_hours,ready:!!m.ready,checkedIn:dayOf(m.checkin_at)===dayOf(Date.now()),
 autoBusy:m.open_status==='busy'&&m.miss_streak>=3,role,hasWebhook:!!m.webhook_url,
 ...(role==='owner'?{phone:m.phone,phonePolicy:m.phone_policy}:{})
});
async function stats(db,id,now){
 const since=now-7*DAY;
 const r=await db.prepare(`SELECT COUNT(*) AS total,
  SUM(status!='pending' AND NOT (status='cancelled' AND replied_at IS NULL)) AS settled,
  SUM(replied_at IS NOT NULL) AS replied,
  SUM(pickup_code IS NOT NULL) AS held,SUM(status='picked') AS picked
  FROM inquiry_offers WHERE merchant_id=? AND sent_at>=?`).bind(id,since).first();
 return Object.fromEntries(Object.entries(r).map(([k,v])=>[k,v||0]))
}
async function login(req,env,url){
 const d=await body(req,url,500),db=env.DB,now=Date.now();
 const id=str(d.id,20,'商家编号',1).toUpperCase(),code=str(d.code,40,'口令',1);
 await charge(db,'login-ip:'+(await sha(req.headers.get('CF-Connecting-IP')||'local')).slice(0,20),1,20,600000);
 await charge(db,'login-id:'+id,1,10,600000);
 const m=await db.prepare('SELECT * FROM merchants WHERE id=?').bind(id).first();
 const h=await codeHash(id,code);
 const role=m&&h===m.invite_code_hash?'owner':m&&m.staff_code_hash&&h===m.staff_code_hash?'staff':null;
 if(!role)fail('编号或口令不对',401);
 const token=hex(crypto.getRandomValues(new Uint8Array(32)));
 await db.batch([
  db.prepare('DELETE FROM merchant_sessions WHERE expires_at<=?').bind(now),
  db.prepare('DELETE FROM trip_usage WHERE expires<=?').bind(now),
  db.prepare('INSERT INTO merchant_sessions(token_hash,merchant_id,role,expires_at,created_at) VALUES(?,?,?,?,?)').bind(await sha(token),id,role,now+30*DAY,now)
 ]);
 return send({me:meView(m,role)},200,{'Set-Cookie':setCookie(url,'pl_merchant',token,30*86400)})
}
async function merchant(req,env,ctx,url){
 const db=env.DB,path=url.pathname.slice('/merchant/'.length),key=req.method+' '+path,now=Date.now();
 if(key==='POST auth/login')return login(req,env,url);
 const token=cookieOf(req,'pl_merchant');
 const hash=token&&await sha(token);
 const session=hash&&await db.prepare('SELECT * FROM merchant_sessions WHERE token_hash=? AND expires_at>?').bind(hash,now).first();
 if(!session)fail('请先登录',401);
 const id=session.merchant_id,role=session.role;
 const load=()=>db.prepare('SELECT * FROM merchants WHERE id=?').bind(id).first();
 const m=await load();if(!m)fail('请先登录',401);
 const owner=()=>{if(role!=='owner')fail('店员账号不能做这项修改',403)};
 const ready=()=>{if(!m.ready)fail('请先完成门店资料',409)};

 if(key==='POST auth/logout'){
  await body(req,url);
  await db.prepare('DELETE FROM merchant_sessions WHERE token_hash=?').bind(hash).run();
  return send({ok:true},200,{'Set-Cookie':setCookie(url,'pl_merchant','',0)})
 }
 if(key==='GET me')return send({me:meView(m,role),stats:await stats(db,id,now),now});
 if(key==='PUT profile'){
  owner();const d=await body(req,url);
  const name=str(d.name,64,'名称',1),kind=oneOf(d.kind,['商家','个人'],'身份');
  if(/1[3-9]\d{9}/.test(name.replace(/[\s-]/g,'')))fail('名称里请不要放手机号');
  if(m.ready&&kind!==m.kind)fail('身份确定后不能更改');
  const place=str(d.place,100,'交接点',kind==='个人'?2:0),p=point(d.p);
  const phone=str(d.phone,24,'电话').replace(/[\s-]/g,'');
  if(phone&&!/^\+?\d{6,16}$/.test(phone))fail('电话格式不正确');
  if(d.permission!==true)fail('请确认你有权使用这些资料');
  await db.prepare("UPDATE merchants SET name=?,kind=?,amap_poi_id=?,lng=?,lat=?,pickup_place=?,industry_id=?,phone=?,phone_policy=?,default_prep_min=?,open_hours=?,ready=1,updated_at=? WHERE id=?")
   .bind(name,kind,str(d.poiId,40,'高德地点编号')||null,p[0],p[1],place,int(d.industry,0,industries.length-1,'行业'),phone,oneOf(d.phonePolicy,['after_hold','public','none'],'电话展示方式'),int(d.prep,0,1440,'默认备货分钟'),str(d.hours,40,'营业时间'),now,id).run();
  return send({me:meView(await load(),role)})
 }
 if(key==='PUT webhook'){
  owner();const d=await body(req,url),address=hook(d.url);
  await db.prepare('UPDATE merchants SET webhook_url=?,updated_at=? WHERE id=?').bind(address,now,id).run();
  return send({hasWebhook:!!address})
 }
 if(key==='POST webhook/test'){
  owner();await body(req,url);if(!m.webhook_url)fail('还没有绑定提醒群');
  await charge(db,'hook:'+id,1,5,600000);
  if(!await push(m.webhook_url,'提醒测试','收到这条消息，说明急单提醒已接通。'))fail('群机器人没有接收，请核对地址和安全设置（可用关键词 铺链通）',502);
  return send({ok:true})
 }
 if(key==='PUT status'){
  const d=await body(req,url);ready();
  const s=oneOf(d.status,['online','busy','offline'],'营业状态');
  await db.prepare("UPDATE merchants SET open_status=?,miss_streak=0,checkin_at=CASE WHEN ?='online' THEN ? ELSE checkin_at END,updated_at=? WHERE id=?").bind(s,s,now,now,id).run();
  return send({me:meView(await load(),role)})
 }
 if(key==='GET places'){
  owner();
  const q=str(url.searchParams.get('q'),48,'地点',2);
  if(!env.AMAP_WEB_KEY)fail('没有配置高德服务，请手动填写坐标',503);
  await charge(db,'places:'+id,1,30,600000);await charge(db,'places-total',1,500,DAY);
  let data;
  try{
   const u=new URL('https://restapi.amap.com/v5/place/text');
   u.search=new URLSearchParams({keywords:q,page_size:'6',key:env.AMAP_WEB_KEY,output:'json'});
   const r=await fetch(u.toString(),{redirect:'manual',signal:AbortSignal.timeout(8500)});data=await r.json()
  }catch{fail('高德暂时没有响应，可手动填写坐标',503)}
  if(String(data.status)!=='1')fail('高德暂时没有返回结果，可手动填写坐标',503);
  const t=v=>typeof v==='string'?v:'';
  return send({items:(data.pois||[]).map(x=>({id:t(x.id),name:t(x.name).slice(0,64),p:t(x.location).split(',').map(Number),area:[t(x.cityname),t(x.adname),t(x.address)].filter(Boolean).join(' · ')})).filter(x=>x.name&&valid(x.p))})
 }

 /* 现货 */
 if(key==='GET skus'){
  const {results}=await db.prepare('SELECT * FROM merchant_skus WHERE merchant_id=? ORDER BY mat_name').bind(id).all();
  return send({skus:results.map(skuView),now})
 }
 if(key==='POST skus/confirm-all'){
  await body(req,url);ready();
  const [out]=await db.batch([
   db.prepare("UPDATE merchant_skus SET confirmed_at=?,updated_at=? WHERE merchant_id=? AND stock_status='in_stock' AND (expires_at IS NULL OR expires_at>?)").bind(now,now,id,now),
   db.prepare("UPDATE merchants SET open_status='online',checkin_at=?,miss_streak=0,updated_at=? WHERE id=?").bind(now,now,id)
  ]);
  return send({count:out.meta.changes,me:meView(await load(),role)})
 }
 if(key==='POST skus'||key==='POST skus/batch'){
  owner();ready();
  const batch=path==='skus/batch',d=await body(req,url,batch?120000:3000),list=batch?d.items:[d];
  if(!Array.isArray(list)||!list.length||list.length>300)fail('每次请录入 1 至 300 条');
  const items=list.map((x,i)=>{try{if(!x||typeof x!=='object')fail('内容无效');return skuInput(x,m.kind,now)}catch(e){fail((batch?'第 '+(i+1)+' 条 · ':'')+e.message)}});
  if(new Set(items.map(s=>s.norm+'|'+s.unit)).size!==items.length)fail('有重复的品名和单位，请合并后再录入');
  const have=await db.prepare('SELECT COUNT(*) AS n FROM merchant_skus WHERE merchant_id=?').bind(id).first();
  if(have.n+items.length>600)fail('最多保留 600 条，请先清理不常用的物料');
  // 批量导入遇到同名同单位时更新原记录，单条新增则提示已存在。
  const sql='INSERT INTO merchant_skus(id,merchant_id,mat_name,mat_norm,unit,qty,prep_min,price_hint,stock_status,confirmed_at,expires_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(merchant_id,mat_norm,unit) DO '+(batch?'UPDATE SET mat_name=excluded.mat_name,qty=excluded.qty,prep_min=excluded.prep_min,price_hint=excluded.price_hint,stock_status=excluded.stock_status,confirmed_at=excluded.confirmed_at,expires_at=excluded.expires_at,updated_at=excluded.updated_at':'NOTHING');
  const out=await db.batch(items.map(s=>db.prepare(sql).bind(uid(),id,s.name,s.norm,s.unit,s.qty,s.prep,s.price,s.status,now,s.expires,now)));
  if(!batch&&!out[0].meta.changes)fail('已经有同名同单位的物料了',409);
  return send({count:items.length})
 }
 const sku=path.match(/^skus\/([0-9a-f-]{36})(\/stock)?$/);
 if(sku){
  const cur=await db.prepare('SELECT * FROM merchant_skus WHERE id=? AND merchant_id=?').bind(sku[1],id).first();
  if(!cur)fail('找不到这条物料',404);
  if(req.method==='PUT'&&sku[2]){ // 店员也能改现货状态和数量
   const d=await body(req,url),status=oneOf(d.status,['in_stock','low','out'],'库存状态');
   const qty=d.qty===undefined?cur.qty:optInt(d.qty,0,1e7,'数量');
   await db.prepare('UPDATE merchant_skus SET stock_status=?,qty=?,confirmed_at=?,updated_at=? WHERE id=?').bind(status,qty,now,now,cur.id).run();
   return send({ok:true})
  }
  if(req.method==='PUT'){
   owner();const s=skuInput(await body(req,url),m.kind,now);
   const dup=await db.prepare('SELECT id FROM merchant_skus WHERE merchant_id=? AND mat_norm=? AND unit=? AND id!=?').bind(id,s.norm,s.unit,cur.id).first();
   if(dup)fail('已经有同名同单位的物料了',409);
   await db.prepare('UPDATE merchant_skus SET mat_name=?,mat_norm=?,unit=?,qty=?,prep_min=?,price_hint=?,stock_status=?,confirmed_at=?,expires_at=?,updated_at=? WHERE id=?').bind(s.name,s.norm,s.unit,s.qty,s.prep,s.price,s.status,now,s.expires,now,cur.id).run();
   return send({ok:true})
  }
  if(req.method==='DELETE'){
   owner();await body(req,url);
   await db.prepare('DELETE FROM merchant_skus WHERE id=?').bind(cur.id).run();
   return send({ok:true})
  }
 }

 /* 急单 */
 if(key==='GET inquiries'){
  await sweep(db,env,ctx,now);
  const {results}=await db.prepare(`SELECT o.*,i.mat_query,i.mat_norm,i.qty,i.unit,i.origin_lng,i.origin_lat,i.deadline_min,i.mode,i.created_at AS asked_at,s.mat_name AS sku_name,s.qty AS sku_qty,s.unit AS sku_unit,s.stock_status,s.prep_min AS sku_prep,
   (SELECT COUNT(*) FROM inquiry_offers x JOIN inquiries y ON y.id=x.inquiry_id WHERE y.buyer_viewer=i.buyer_viewer AND x.status='hold_expired') AS no_show
   FROM inquiry_offers o JOIN inquiries i ON i.id=o.inquiry_id LEFT JOIN merchant_skus s ON s.id=o.sku_id
   WHERE o.merchant_id=? AND (o.status IN ('pending','available','partial','held') OR o.sent_at>?) ORDER BY o.sent_at DESC LIMIT 80`).bind(id,now-7*DAY).all();
  const fresh=await load();
  return send({now,me:meView(fresh,role),offers:results.map(o=>({
   id:o.id,status:o.status,mat:o.mat_query,qty:o.qty,unit:o.unit,deadline:o.asked_at+o.deadline_min*60000,mode:o.mode,
   km:+dist([o.origin_lng,o.origin_lat],[m.lng,m.lat]).toFixed(1),noShow:o.no_show,
   sku:o.sku_name?{name:o.sku_name,qty:o.sku_qty,unit:o.sku_unit,status:o.stock_status,prep:o.sku_prep}:null,
   sentAt:o.sent_at,expiresAt:o.expires_at,repliedAt:o.replied_at,holdUntil:o.hold_until,pickedAt:o.picked_at,
   reply:o.replied_at?{qty:o.reply_qty,alt:o.reply_alt_mat,prep:o.prep_min,price:o.price_quote,note:o.reply_note}:null
  }))}) // 不返回核销码，也不返回买方标识和精确坐标
 }
 const act=path.match(/^inquiries\/([0-9a-f-]{36})\/(reply|verify)$/);
 if(act&&req.method==='POST'){
  const d=await body(req,url);await sweep(db,env,ctx,now);
  const o=await db.prepare('SELECT o.*,i.qty,i.unit FROM inquiry_offers o JOIN inquiries i ON i.id=o.inquiry_id WHERE o.id=? AND o.merchant_id=?').bind(act[1],id).first();
  if(!o)fail('找不到这条急单',404);
  if(act[2]==='reply'){
   const type=oneOf(d.type,['available','partial','out'],'回复内容');
   let qty=null,alt='',prep=null,hold=null,price='',note=str(d.note,100,'备注');
   if(type!=='out'){
    prep=int(d.prep,0,1440,'备货分钟');
    hold=now+int(d.holdMin,5,240,'留货分钟')*60000;
    price=str(d.price,30,'参考价');qty=o.qty;
    if(type==='partial'){
     alt=str(d.alt,100,'替代规格');qty=int(d.qty,1,1e7,'可供数量');
     if(!alt&&qty>=o.qty)fail('数量足够时请选有货可留，规格不同请填写实际规格')
    }
   }
   const out=await db.prepare("UPDATE inquiry_offers SET status=?,reply_qty=?,reply_alt_mat=?,prep_min=?,price_quote=?,hold_until=?,reply_note=?,replied_at=? WHERE id=? AND status='pending' AND expires_at>? AND EXISTS(SELECT 1 FROM inquiries i WHERE i.id=inquiry_id AND i.status='searching')").bind(type,qty,alt,prep,price,hold,note,now,o.id,now).run();
   if(!out.meta.changes)fail('这单已超时或买方已取消',409);
   const after=[db.prepare('UPDATE merchants SET miss_streak=0 WHERE id=?').bind(id)];
   if(o.sku_id&&type==='available')after.push(db.prepare("UPDATE merchant_skus SET stock_status='in_stock',confirmed_at=?,updated_at=? WHERE id=?").bind(now,now,o.sku_id));
   if(o.sku_id&&type==='partial'&&!alt)after.push(db.prepare("UPDATE merchant_skus SET stock_status='low',qty=?,confirmed_at=?,updated_at=? WHERE id=?").bind(qty,now,now,o.sku_id));
   if(o.sku_id&&type==='out'&&d.markOut!==false)after.push(db.prepare("UPDATE merchant_skus SET stock_status='out',confirmed_at=?,updated_at=? WHERE id=?").bind(now,now,o.sku_id));
   await db.batch(after);
   return send({ok:true})
  }
  const code=str(d.code,4,'核销码',4);
  if(o.status==='picked')fail('这单已经核销过了',409);
  if(o.status==='hold_expired')fail('留货时间已过，不能核销',409);
  if(o.status!=='held')fail('这单不在待取状态',409);
  await charge(db,'verify:'+o.id,1,5,600000);
  const [out]=await db.batch([
   db.prepare("UPDATE inquiry_offers SET status='picked',picked_at=? WHERE id=? AND status='held' AND hold_until>? AND pickup_code=?").bind(now,o.id,now,code),
   db.prepare("UPDATE inquiries SET status='picked',version=version+1,updated_at=? WHERE status='held' AND held_offer_id=? AND EXISTS(SELECT 1 FROM inquiry_offers WHERE id=? AND status='picked')").bind(now,o.id,o.id)
  ]);
  if(!out.meta.changes)fail('核销码不对，请让买方再出示一次');
  return send({ok:true})
 }
 if(key==='GET export'){
  owner();
  const [skus,offers]=await Promise.all([
   db.prepare('SELECT * FROM merchant_skus WHERE merchant_id=?').bind(id).all(),
   db.prepare('SELECT o.id,o.status,i.mat_query,i.qty,i.unit,o.reply_qty,o.reply_alt_mat,o.prep_min,o.price_quote,o.sent_at,o.replied_at,o.hold_until,o.picked_at FROM inquiry_offers o JOIN inquiries i ON i.id=o.inquiry_id WHERE o.merchant_id=? ORDER BY o.sent_at DESC LIMIT 5000').bind(id).all()
  ]);
  return send({exportedAt:now,merchant:meView(m,role),skus:skus.results.map(skuView),offers:offers.results})
 }
 fail('找不到此操作',404)
}

/* ---------- 买方 ---------- */
async function market(req,env,ctx,url){
 if(url.pathname!=='/market/verified'||req.method!=='POST')fail('找不到此操作',404);
 const d=await body(req,url),db=env.DB,now=Date.now();
 const p=point(d.origin),radius=d.radiusKm;
 if(![3,5,10,20].includes(radius))fail('请选择搜索范围');
 const q=str(d.mat,100,'物料',1),mode=oneOf(d.mode||'bicycling',Object.keys(speeds),'出行方式');
 await sweep(db,env,ctx,now);
 const dLat=radius/111.2,dLng=radius/(111.32*Math.cos(p[1]*Math.PI/180));
 const {results}=await db.prepare(`SELECT s.*,m.name,m.kind,m.lng,m.lat,m.pickup_place,m.open_status,m.open_hours,m.checkin_at,m.default_prep_min,m.phone,m.phone_policy,m.amap_poi_id
  FROM merchants m JOIN merchant_skus s ON s.merchant_id=m.id
  WHERE m.ready=1 AND m.lng BETWEEN ? AND ? AND m.lat BETWEEN ? AND ? AND (s.expires_at IS NULL OR s.expires_at>?) LIMIT 5000`).bind(p[0]-dLng,p[0]+dLng,p[1]-dLat,p[1]+dLat,now).all();
 const items=results.filter(s=>matches(s.mat_norm,q)).map(s=>{
  const km=dist(p,[s.lng,s.lat]),prep=s.prep_min??s.default_prep_min,age=Math.max(0,Math.floor((now-s.confirmed_at)/60000));
  const closed=s.open_status==='offline'||s.stock_status==='out';
  const tier=closed?'closed':s.open_status==='busy'?'busy':s.stock_status==='in_stock'&&now-s.confirmed_at<=FRESH?'live':dayOf(s.checkin_at)===dayOf(now)?'ask':'stale';
  return {merchantId:s.merchant_id,skuId:s.id,name:s.name,kind:s.kind,p:[s.lng,s.lat],place:s.pickup_place,hours:s.open_hours,poiId:s.amap_poi_id||'',
   mat:s.mat_name,unit:s.unit,qty:s.qty,prep,price:s.price_hint,stock:s.stock_status,open:s.open_status,tier,age,exact:s.mat_norm===norm(q),
   km:+km.toFixed(2),eta:eta(km,mode,prep),...(s.phone_policy==='public'&&s.phone?{phone:s.phone}:{})}
 }).filter(x=>x.km<=radius);
 const rank={live:0,ask:1,stale:2,busy:3,closed:4};
 items.sort((a,b)=>rank[a.tier]-rank[b.tier]||b.exact-a.exact||a.eta-b.eta||a.km-b.km);
 return send({items:items.slice(0,30),now})
}
async function inquiryView(db,id,viewer,now){
 const i=await db.prepare('SELECT * FROM inquiries WHERE id=? AND buyer_viewer=?').bind(id,viewer).first();
 if(!i)fail('找不到这次询单',404);
 const {results}=await db.prepare('SELECT o.*,m.name,m.pickup_place,m.lng,m.lat,m.phone,m.phone_policy FROM inquiry_offers o JOIN merchants m ON m.id=o.merchant_id WHERE o.inquiry_id=? ORDER BY o.sent_at').bind(id).all();
 return {now,id:i.id,version:i.version,status:i.status,mat:i.mat_query,qty:i.qty,unit:i.unit,deadline:i.created_at+i.deadline_min*60000,
  offers:results.map(o=>{
   const unlocked=o.status==='held'||o.status==='picked';
   return {id:o.id,merchantId:o.merchant_id,name:o.name,place:o.pickup_place,p:[o.lng,o.lat],status:o.status,expiresAt:o.expires_at,holdUntil:o.hold_until,
    reply:o.replied_at?{qty:o.reply_qty,alt:o.reply_alt_mat,prep:o.prep_min,price:o.price_quote,note:o.reply_note}:null,
    ...(o.status==='held'?{code:o.pickup_code}:{}),
    ...(o.phone&&(o.phone_policy==='public'||o.phone_policy==='after_hold'&&unlocked)?{phone:o.phone}:{})}
  })}
}
async function inquiry(req,env,ctx,url){
 const db=env.DB,now=Date.now(),path=url.pathname.slice('/inquiry/'.length);
 const known=cookieOf(req,'pl_viewer'),viewer=known||uid();
 const headers=known?{}:{'Set-Cookie':setCookie(url,'pl_viewer',viewer,2592000)};
 if(path==='create'&&req.method==='POST'){
  const d=await body(req,url);await sweep(db,env,ctx,now);
  const m=await db.prepare('SELECT * FROM merchants WHERE id=? AND ready=1').bind(str(d.merchantId,20,'商家',1)).first();
  if(!m)fail('找不到这家店',404);
  if(m.open_status!=='online')fail('这家店现在不接急单，换一家问问',409);
  let sku=null;
  if(d.skuId){sku=await db.prepare('SELECT id,stock_status FROM merchant_skus WHERE id=? AND merchant_id=? AND (expires_at IS NULL OR expires_at>?)').bind(str(d.skuId,40,'物料'),m.id,now).first();if(!sku)fail('这条货源已下架',409);if(sku.stock_status==='out')fail('这家店今天缺货，换一家问问',409)}
  let row=null;
  if(d.inquiryId){
   row=await db.prepare('SELECT * FROM inquiries WHERE id=? AND buyer_viewer=?').bind(str(d.inquiryId,40,'询单'),viewer).first();
   if(!row||row.status!=='searching')fail('这次询单已经结束，请重新发起',409)
  }
  const fresh=row?null:{mat:str(d.mat,100,'物料',1),qty:int(d.qty,1,1e7,'数量'),unit:str(d.unit,6,'单位',1),p:point(d.origin),deadline:int(d.deadlineMin,5,1440,'时限分钟'),mode:oneOf(d.mode,Object.keys(speeds),'出行方式')};
  await charge(db,'ask-ip:'+(await sha(req.headers.get('CF-Connecting-IP')||'local')).slice(0,20),1,60,600000);
  // 用滚动窗口计数，避免整点切换时多放行。
  const recent=await db.prepare('SELECT COUNT(*) AS n FROM inquiry_offers o JOIN inquiries i ON i.id=o.inquiry_id WHERE i.buyer_viewer=? AND o.merchant_id=? AND o.sent_at>?').bind(viewer,m.id,now-600000).first();
  if(recent.n>=2)fail('10 分钟内最多问同一家 2 次',429);
  const iid=row?.id||uid(),oid=uid();
  const add=[];
  if(!row)add.push(db.prepare("INSERT INTO inquiries(id,buyer_viewer,mat_query,mat_norm,qty,unit,origin_lng,origin_lat,deadline_min,mode,created_at,updated_at) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM inquiries WHERE buyer_viewer=? AND status='searching')").bind(iid,viewer,fresh.mat,norm(fresh.mat),fresh.qty,fresh.unit,fresh.p[0],fresh.p[1],fresh.deadline,fresh.mode,now,now,viewer));
  // 同一急单同时只等一家回复。
  add.push(db.prepare("INSERT INTO inquiry_offers(id,inquiry_id,merchant_id,sku_id,sent_at,expires_at) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM inquiries WHERE id=? AND status='searching') AND NOT EXISTS(SELECT 1 FROM inquiry_offers WHERE inquiry_id=? AND status='pending')").bind(oid,iid,m.id,sku?.id||null,now,now+REPLY_WINDOW,iid,iid));
  const out=await db.batch(add);
  if(!out.at(-1).meta.changes)fail(row?'上一家还在回复，请等结果或超时后再问':'你有一单还在找，请先处理或取消',409);
  const x=row?{mat:row.mat_query,qty:row.qty,unit:row.unit,until:row.created_at+row.deadline_min*60000}:{...fresh,until:now+fresh.deadline*60000};
  if(m.webhook_url){
   const time=new Date(x.until+8*3600000).toISOString().slice(11,16);
   ctx.waitUntil(push(m.webhook_url,'急单 '+x.mat+' '+x.qty+' '+x.unit,'最晚 '+time+' 拿到，请在 2 分钟内回复。',(env.PUBLIC_ORIGIN||url.origin)+'/merchant#offer='+oid))
  }
  return send(await inquiryView(db,iid,viewer,now),200,headers)
 }
 if(!known&&path==='current'&&req.method==='GET')return send({inquiry:null});
 if(!known)fail('请允许本站 Cookie 后重试',403);
 if(path==='current'&&req.method==='GET'){
  await sweep(db,env,ctx,now);
  const i=await db.prepare("SELECT id FROM inquiries WHERE buyer_viewer=? AND status IN ('searching','held') ORDER BY created_at DESC LIMIT 1").bind(viewer).first();
  return send({inquiry:i?await inquiryView(db,i.id,viewer,now):null})
 }
 const hit=path.match(/^([0-9a-f-]{36})(?:\/(hold|cancel))?$/);
 if(!hit)fail('找不到此操作',404);
 if(!hit[2]&&req.method==='GET'){await sweep(db,env,ctx,now);return send(await inquiryView(db,hit[1],viewer,now))}
 if(req.method!=='POST'||!hit[2])fail('找不到此操作',404);
 const d=await body(req,url);await sweep(db,env,ctx,now);
 const i=await db.prepare('SELECT * FROM inquiries WHERE id=? AND buyer_viewer=?').bind(hit[1],viewer).first();
 if(!i)fail('找不到这次询单',404);
 if(hit[2]==='cancel'){
  const [out]=await db.batch([
   db.prepare("UPDATE inquiries SET status='cancelled',version=version+1,updated_at=? WHERE id=? AND status IN ('searching','held')").bind(now,i.id),
   db.prepare("UPDATE inquiry_offers SET status='cancelled' WHERE inquiry_id=? AND status IN ('pending','available','partial','held') AND EXISTS(SELECT 1 FROM inquiries WHERE id=? AND status='cancelled')").bind(i.id,i.id)
  ]);
  if(!out.meta.changes)fail('这次询单已经结束',409);
  return send(await inquiryView(db,i.id,viewer,now))
 }
 const o=await db.prepare('SELECT * FROM inquiry_offers WHERE id=? AND inquiry_id=?').bind(str(d.offerId,40,'回复',1),i.id).first();
 if(!o)fail('找不到这条回复',404);
 if(d.version!==i.version||i.status!=='searching'||!['available','partial'].includes(o.status))fail('状态刚刚变了，请看最新结果',409);
 if(o.status==='partial'&&d.accept!==true)fail('请先确认接受数量或规格的差异',409,{need:'accept'});
 const missed=await db.prepare("SELECT COUNT(*) AS n FROM inquiry_offers o JOIN inquiries i ON i.id=o.inquiry_id WHERE i.buyer_viewer=? AND o.status='hold_expired'").bind(viewer).first();
 if(missed.n>=2&&d.promise!==true)fail('你有 '+missed.n+' 次留货没去取，商家会看到。确认这次能按时到店吗',409,{need:'promise'});
 let code;do{code=crypto.getRandomValues(new Uint16Array(1))[0]}while(code>=60000);
 code=String(code%10000).padStart(4,'0');
 const [lock]=await db.batch([
  db.prepare("UPDATE inquiries SET status='held',held_offer_id=?,version=version+1,updated_at=? WHERE id=? AND version=? AND status='searching' AND EXISTS(SELECT 1 FROM inquiry_offers WHERE id=? AND status IN ('available','partial') AND hold_until>?)").bind(o.id,now,i.id,d.version,o.id,now),
  db.prepare("UPDATE inquiry_offers SET status='held',pickup_code=? WHERE id=? AND status IN ('available','partial') AND EXISTS(SELECT 1 FROM inquiries WHERE id=? AND status='held' AND held_offer_id=?)").bind(code,o.id,i.id,o.id),
  db.prepare("UPDATE inquiry_offers SET status='cancelled' WHERE inquiry_id=? AND id!=? AND status IN ('pending','available','partial') AND EXISTS(SELECT 1 FROM inquiries WHERE id=? AND status='held' AND held_offer_id=?)").bind(i.id,o.id,i.id,o.id)
 ]);
 if(!lock.meta.changes)fail('这单刚被处理过，请看最新结果',409);
 const m=await db.prepare('SELECT webhook_url FROM merchants WHERE id=?').bind(o.merchant_id).first();
 if(m?.webhook_url)ctx.waitUntil(push(m.webhook_url,'买方已确认留货',i.mat_query+' '+o.reply_qty+' '+i.unit+'，到店后请核对 4 位核销码。'));
 return send(await inquiryView(db,i.id,viewer,now))
}
export async function handle(req,env,ctx,url=new URL(req.url)){
 try{
  if(url.pathname.startsWith('/merchant/'))return await merchant(req,env,ctx,url);
  if(url.pathname.startsWith('/market/'))return await market(req,env,ctx,url);
  return await inquiry(req,env,ctx,url)
 }catch(e){
  if(Number.isInteger(e.code)&&e.code>=400&&e.code<600)return send({error:e.message,...e.extra},e.code);
  console.error('merchant api',url.pathname,e.name,e.message);
  return send({error:'服务暂时不可用，请稍后重试'},503)
 }
}
