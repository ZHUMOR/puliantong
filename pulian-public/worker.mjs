import {mapContentType} from './amap-response.mjs';
import {parseSiteCheck,checkSite,sitePoint} from './site-check.mjs';
const engine=tripEngine(),uid=()=>crypto.randomUUID(),day=86400000;
function fail(message,code=400){throw Object.assign(new Error(message),{code})}
const send=(data,status=200,more={})=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',...more}});
async function charge(db,id,cost){
 const now=Date.now();
 for(const [key,span,max] of [['visitor:'+id,60000,42],['total',day,2000]]){
  const part=Math.floor(now/span);
  const result=await db.prepare('INSERT INTO trip_usage(bucket,expires,used) VALUES(?,?,?) ON CONFLICT(bucket) DO UPDATE SET used=used+excluded.used WHERE used+excluded.used<=? RETURNING used').bind(key+':'+part,(part+1)*span,cost,max).first();
  if(!result)fail(span===day?'今日算路与地点查询额度已用完，可先体验示例。':'操作频繁，请稍后重试。',429)
 }
}
async function amap(env,path,params,{version='v3',attempts=2}={}){
 if(!env.AMAP_WEB_KEY)fail('高德服务尚未配置，暂不提交。',503);
 let detail='连接失败';
 const key=String(env.AMAP_WEB_KEY).trim();
 if(!/^[a-z0-9]{32}$/i.test(key))fail('高德服务配置格式有误。',503);
 for(let retry=0;retry<attempts;retry++){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),8500);
  try{
   const url=new URL('https://restapi.amap.com/'+version+'/'+path);
   for(const [name,value] of Object.entries({...params,output:'JSON',key}))url.searchParams.set(name,value);
   const response=await fetch(url.toString(),{signal:controller.signal,redirect:'manual',headers:{Accept:'application/json'}});
   detail='HTTP '+response.status;
   if(response.status===429&&attempts===1)fail('高德查询额度不足或请求过快，请稍后再试。',429);
   if(response.ok){
    const data=await response.json();
    if(Number(data.status)===1)return data;
    const code=String(data.infocode);
    if(attempts===1&&['10003','10004','10019','10020','10021','10022','10023'].includes(code))fail('高德查询额度不足或请求过快，请稍后再试。',429);
    detail=/^\d{5,6}$/.test(code)?'高德代码 '+code:'服务未返回有效数据';
    if(!['10004','10014','10016','10019','10020','10021','10022','10023','10024','10026'].includes(code))break
   }else if(response.status<500)break
  }catch(e){
   if(e.code===429)throw e;
   if(controller.signal.aborted)detail='连接超时';
   else if(e instanceof SyntaxError)detail+=' · 非 JSON 响应';
   else detail='连接失败 · '+(['TypeError','ReferenceError','NetworkError','AbortError'].includes(e.name)?e.name:'服务不可达')
  }finally{clearTimeout(timer)}
  if(retry+1<attempts)await new Promise(r=>setTimeout(r,1050))
 }
 console.error('AMap service',path,detail);
 fail('高德暂时无法返回结果（'+detail+'）。'+(attempts===1?'':'原拼单未更改，')+'请稍后重试。',503)
}
function targets(points){
 // With more than one pickup the original first stop may also be a destination.
 return [...new Set((points.length===2?points.slice(1):points).map(p=>p.p.join(',')))]
}
async function driving(env,points){
 const keys=points.map(q=>q.p.join(',')),destinations=targets(points),unique=[...new Set(keys)];
 const legs=new Map();
 for(let idx=0;idx<destinations.length;idx++){
  const target=destinations[idx],origins=unique.filter(p=>p!==target);
  if(idx)await new Promise(r=>setTimeout(r,280));
  const data=await amap(env,'distance',{type:'1',origins:origins.join('|'),destination:target});
  if(!Array.isArray(data.results)||!data.results.length)fail('高德未返回驾车用时，原拼单未更改。',503);
  for(const row of data.results){
   const from=origins[Number(row.origin_id)-1];
   const meters=Number(row.distance),seconds=Number(row.duration);
   if(!from||!(meters>0&&seconds>0&&Number.isFinite(seconds)&&Number.isFinite(meters))||Number(row.info||0)>0)continue;
   legs.set(from+'|'+target,[meters,seconds])
  }
 }
 return keys.map(a=>keys.map(b=>a===b?[0,0]:legs.get(a+'|'+b)||null))
}
const readTrip=(db,id)=>db.prepare('SELECT * FROM trips WHERE id=?').bind(id).first();
function expose(row,owner){
 const owners=JSON.parse(row.owners);
 return {...JSON.parse(row.payload),id:row.id,version:row.version,mine:owners.indexOf(owner)}
}
async function hall(req,env,url){
 const path=url.pathname.slice(6),db=env.DB,now=Date.now();
 const cookie=req.headers.get('Cookie')?.match(/(?:^|;\s*)pl_viewer=([0-9a-f-]{36})(?:;|$)/)?.[1];
 const owner=cookie||uid();
 if(path==='list'&&req.method==='GET'){
  const {results}=await db.prepare('SELECT * FROM trips WHERE cutoff>? ORDER BY (cutoff>?) DESC,cutoff ASC LIMIT 150').bind(now-day,now).all();
  return send({trips:results.map(row=>expose(row,owner)),now},200,cookie?{}:{'Set-Cookie':'pl_viewer='+owner+'; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Strict'})
 }
 if(req.method!=='POST'||req.headers.get('Origin')!==url.origin||!req.headers.get('Content-Type')?.startsWith('application/json'))fail('请在铺链通页面中操作。',403);
 if(!cookie)fail('请允许本站 Cookie，刷新大厅后再试。',403);
 if(Number(req.headers.get('Content-Length'))>6000)fail('表单过长');
 const raw=await req.text();if(raw.length>5000)fail('表单过长');
 let data;try{data=JSON.parse(raw)}catch{fail('请检查表单')}
 if(!data||typeof data!=='object')fail('表单无效');
 if(path==='places')return send(await lookup(env,db,owner,data));
 const id=typeof data.id==='string'?data.id.slice(0,40):'';
 if(path==='quote'){
  const row=id?await readTrip(db,id):null;
  if(id&&(!row||row.version!==data.version))fail('订单已有变化，请返回大厅刷新后重新规划。',409);
  const owners=row?JSON.parse(row.owners):[];
  if(owners.includes(owner))fail('你已参加这趟拼单。',409);
  let trip;
  try{trip=engine.demand(data.order,data.cutoff,row?JSON.parse(row.payload):null,now)}catch(e){fail(e.message)}
  const points=engine.stops(trip);
  await charge(db,owner,targets(points).length);
  // Replanning cannot downgrade a confirmed driving route.
  const canEstimate=!row||JSON.parse(row.payload).route.source==='距离估算';
  const estimate=!!data.estimate&&canEstimate;
  const matrix=estimate?engine.approx(points):await driving(env,points);
  let result;try{result=engine.solve(trip,matrix,estimate?'距离估算':'高德驾车')}catch(e){fail(e.message)}
  if(Date.now()>=trip.cutoff)fail('拼单已经截止，未提交。',409);
  if(!result.ok)return send({result});
  const token=uid(),expires=Math.min(Date.now()+180000,trip.cutoff);
  const payload=JSON.stringify({trip:result,owners:[...owners,owner],id:row?.id||uid(),version:row?.version||0});
  await db.batch([
   db.prepare('DELETE FROM trip_quotes WHERE expires<=?').bind(now),
   db.prepare('DELETE FROM trip_usage WHERE expires<=?').bind(now),
   db.prepare('DELETE FROM trips WHERE cutoff<=?').bind(now-day),
   db.prepare('INSERT INTO trip_quotes(id,owner,expires,payload) VALUES(?,?,?,?)').bind(token,owner,expires,payload)
  ]);
  return send({result,token,expires})
 }
 if(path==='commit'){
  const record=await db.prepare('SELECT payload,expires FROM trip_quotes WHERE id=? AND owner=? AND expires>?').bind(id,owner,now).first();
  if(!record)fail('路线预览已过期，请重新规划。',409);
  const {trip,owners,id:key,version}=JSON.parse(record.payload);
  if(!trip.ok||trip.cutoff<=Date.now()||trip.members.some((m,i)=>!(trip.route.eta[i]<=m.due)))fail('已过截止时间或无法准时送达。',409);
  const write=version===0?
   db.prepare('INSERT OR IGNORE INTO trips(id,version,cutoff,payload,owners) SELECT ?,1,?,?,? WHERE ?>unixepoch()*1000').bind(key,trip.cutoff,JSON.stringify(trip),JSON.stringify(owners),record.expires):
   db.prepare('UPDATE trips SET version=version+1,payload=?,owners=? WHERE id=? AND version=? AND cutoff>unixepoch()*1000 AND ?>unixepoch()*1000').bind(JSON.stringify(trip),JSON.stringify(owners),key,version,record.expires);
  const [out]=await db.batch([write,db.prepare('DELETE FROM trip_quotes WHERE id=? AND owner=?').bind(id,owner)]);
  if(!out.meta.changes)fail('拼单已变化或已截止，没有写入。请刷新后重新规划。',409);
  return send({trip:{...trip,id:key,version:version+1,mine:owners.length-1}})
 }
 if(path==='cancel'){
  const out=await db.prepare('DELETE FROM trips WHERE id=? AND owners=? AND version=1 AND cutoff>unixepoch()*1000').bind(id,JSON.stringify([owner])).run();
  if(!out.meta.changes)fail('只能撤回自己发布、未截止且尚无人加入的需求。',409);
  return send({ok:true})
 }
 fail('找不到此操作',404)
}
async function lookup(env,db,owner,data){
  const q=String(data.query||'').trim();if(q.length<2||q.length>48)fail('请输入城市和公共地标');
  await charge(db,owner,1);
  const got=await amap(env,'place/text',{keywords:q,offset:'6',extensions:'base',page:'1'});
  const items=[];
  for(const poi of got.pois||[]){
   try{const name=String(poi.name).replace(/[,;|，；]/g,' ').slice(0,55);
    const area=[poi.cityname,poi.adname,poi.address].filter(v=>typeof v==='string'&&v.trim()).join(' · ');
    items.push({...engine.place({name,p:poi.location.split(',').map(Number)}),area})}catch{}
  }
  return {items}
}
async function maps(req,env,url){
 const origin=req.headers.get('Origin');
 const cors={Vary:'Origin'};
 if(origin&&origin!==url.origin){
  if(origin!=='null'&&!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))return send({error:'请从铺链通打开地图。'},403);
  cors['Access-Control-Allow-Origin']=origin
 }
 const respond=(obj,code=200)=>send(obj,code,cors);
 try{
  if(url.pathname==='/maps/config'&&req.method==='GET'){
   const enabled=!!(env.AMAP_JS_KEY&&env.AMAP_SECURITY_CODE);
   return respond({amapEnabled:enabled,amapJsKey:enabled?env.AMAP_JS_KEY:''})
  }
  if(url.pathname.startsWith('/_AMapService/')){
   const path=url.pathname.slice('/_AMapService'.length);
   if(!env.AMAP_JS_KEY||!env.AMAP_SECURITY_CODE||req.method!=='GET'||
      !['/v4/map/styles','/v3/log/init','/v3/geocode/geo','/v3/geocode/regeo','/v3/config/district','/v3/place/text','/v3/assistant/inputtips'].includes(path)||
      url.search.length>4096||url.searchParams.get('key')!==env.AMAP_JS_KEY)fail('地图请求无效',403);
   const endpoint=new URL(path,path==='/v4/map/styles'?'https://webapi.amap.com':'https://restapi.amap.com');
   endpoint.search=url.search;
   endpoint.searchParams.set('key',env.AMAP_JS_KEY);
   endpoint.searchParams.set('jscode',env.AMAP_SECURITY_CODE);
   const r=await fetch(endpoint.toString(),{redirect:'manual'});
   const type=r.headers.get('Content-Type')||'application/octet-stream';
   if(!r.ok||type.includes('text/html'))fail('地图服务不可用',502);
   const payload=await r.arrayBuffer();
   const text=new TextDecoder().decode(payload);
   if(text.includes(env.AMAP_SECURITY_CODE))fail('地图服务响应无效',502);
   return new Response(payload,{headers:{...cors,'Content-Type':mapContentType(url,type,text),'Cache-Control':'private, no-store'}})
  }
  if(!['/maps/places','/maps/preview','/maps/locate','/maps/site-check','/maps/route'].includes(url.pathname)||!origin||req.method!=='POST')fail('地图请求无效',403);
  if(Number(req.headers.get('Content-Length'))>8000)fail('表单过长');
  const text=await req.text();if(text.length>7500)fail('表单过长');
  const idBytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('map-'+Math.floor(Date.now()/day)+'-'+(req.headers.get('CF-Connecting-IP')||'preview')));
  const owner='map-'+Array.from(new Uint8Array(idBytes).slice(0,12)).join('.');
  if(url.pathname==='/maps/site-check'){
   const input=parseSiteCheck(text);
   await charge(env.DB,owner,input.candidates.length);
   return respond(await checkSite(input,params=>amap(env,'distance',params,{attempts:1})))
  }
  if(url.pathname==='/maps/route'){
   let data;
   try{data=JSON.parse(text)}catch{fail('无法解析去程参数')}
   const {from,to,mode}=data||{};
   if(!sitePoint(from)||!sitePoint(to)||!['walking','bicycling','driving'].includes(mode))fail('请核对取货坐标和出行方式');
   await charge(env.DB,owner,1);
   const coords=p=>p.map(n=>n.toFixed(6)).join(',');
   const result=await amap(env,'direction/'+mode,{origin:coords(from),destination:coords(to),show_fields:'cost'},{version:'v5',attempts:1});
   const leg=result.route?.paths?.[0],seconds=leg?.cost?.duration??leg?.duration,metres=leg?.distance;
   if(![seconds,metres].every(v=>/^\d+(?:\.\d+)?$/.test(String(v))))fail('未取得完整的道路距离或用时。',503);
   return respond({seconds:Number(seconds),metres:Number(metres)})
  }
  if(url.pathname==='/maps/locate'){
   const inRange=([x,y])=>x>70&&x<140&&y>0&&y<56;
   if(!/^\d{2,3}\.\d{1,6},\d{1,2}\.\d{1,6}$/.test(text)||!inRange(text.split(',').map(Number)))fail('请检查定位范围');
   await charge(env.DB,owner,1);
   const result=await amap(env,'assistant/coordinate/convert',{locations:text,coordsys:'gps'});
   const p=String(result.locations).split(',').map(Number);
   if(p.length!==2||!inRange(p))fail('高德未返回有效位置',502);
   return respond({p:p.map(v=>+v.toFixed(6))})
  }
  const data=JSON.parse(text);
  if(url.pathname==='/maps/places')return respond(await lookup(env,env.DB,owner,data));
  if(!Array.isArray(data.members)||!data.members.length||data.members.length>engine.limit)fail('请核对参与人数');
  let trip=null;
  for(const m of data.members)trip=engine.demand(m,data.cutoff,trip,Date.now());
  const points=engine.stops(trip);
  await charge(env.DB,owner,targets(points).length);
  const result=engine.solve(trip,await driving(env,points),'高德驾车');
  return respond({result})
 }catch(e){
  return respond({error:e.code?e.message:'地图服务暂不可用，请检查地点后重试。'},Number.isInteger(e.code)&&e.code>=400&&e.code<=599?e.code:503)
 }
}
export default {
 async fetch(req,env){
  const url=new URL(req.url);
  if(url.pathname.startsWith('/maps/')||url.pathname.startsWith('/_AMapService/'))return maps(req,env,url);
  if(url.pathname.startsWith('/hall/')){
   try{return await hall(req,env,url)}catch(e){
    if(e.code&&Number.isInteger(e.code)&&e.code>=400&&e.code<600)return send({error:e.message},e.code);
    console.warn('hall unavailable',e.name);return send({error:'共享大厅暂时不可用，请刷新确认订单状态。'},503)
   }
  }
  const file=Object.hasOwn(webFiles,url.pathname||'/')?webFiles[url.pathname]:url.pathname==='/'?webFiles['/index.html']:null;
  if(!file)return new Response('Not found',{status:404});
  const [type,body]=file;
  const image=type.startsWith('image/');
  return new Response(req.method==='HEAD'?null:image?Uint8Array.from(atob(body),ch=>ch.charCodeAt(0)):body,{headers:{'Content-Type':image?type:type+'; charset=utf-8','Cache-Control':image?'public, max-age=3600':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'}})
 }
};
