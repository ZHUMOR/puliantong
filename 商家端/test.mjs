// 接口回归：内存 SQLite + 可推进的时钟，不访问外网。
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {handle} from './api.mjs';
import {openStore,addMerchant,seedDemo} from './store.mjs';
import {norm,valid,matches,dist} from './core.mjs';

const origin='https://pl.test',realNow=Date.now;let shift=0;Date.now=()=>realNow()+shift;
const hooks=[];let hookOk=true;
globalThis.fetch=async(url,o)=>{hooks.push([String(url),JSON.parse(o.body)]);return Response.json({errcode:hookOk?0:1})};
const pending=[],ctx={waitUntil:p=>pending.push(p)};
const client=(env)=>{
 let jar={};
 const call=async(method,path,data,{from=origin}={})=>{
  const r=await handle(new Request(origin+path,{method,headers:{origin:from,'Content-Type':'application/json',cookie:Object.entries(jar).map(x=>x.join('=')).join('; ')},body:method==='GET'?undefined:JSON.stringify(data||{})}),env,ctx);
  const set=r.headers.get('Set-Cookie');if(set){assert.match(set,/HttpOnly/);assert.match(set,/Secure/);const [k,v]=set.split(';')[0].split('=');jar[k]=v}
  return {code:r.status,data:await r.json()}
 };
 call.jar=jar;return call
};
const setup=async()=>{const DB=openStore();await seedDemo(DB);return {DB}};
const signIn=async(env,id='DEMO1',code='DEMO-OWNER')=>{const c=client(env);assert.equal((await c('POST','/merchant/auth/login',{id,code})).code,200);return c};
const here=[113.3245,23.1353];
const need={mat:'M3×10 内六角螺丝',qty:12,unit:'颗',origin:here,deadlineMin:30,mode:'bicycling'};
const seek=(c,mat='M3螺丝')=>c('POST','/market/verified',{origin:here,radiusKm:5,mat});
const ask=async(c,merchantId='DEMO1',more={})=>{
 const s=(await seek(c,need.mat)).data.items.find(x=>x.merchantId===merchantId);
 return c('POST','/inquiry/create',{...need,merchantId,skuId:s?.skuId,...more})
};
const reply=(c,id,more={})=>c('POST','/merchant/inquiries/'+id+'/reply',{type:'available',prep:3,holdMin:30,...more});
const tests={
 async '与主项目口径一致'(){
  const file=new URL('../app.js',import.meta.url);
  if(existsSync(file)){
   const src=readFileSync(file,'utf8');
   assert.ok(src.includes('const norm='+norm.toString()));assert.ok(src.includes('const valid='+valid.toString()));
   const dx=src.match(/const dx=(.+?);/)[1],theirs=new Function('dx','return '+src.match(/const dist=(.+?);\r?\n/)[1])(eval(dx));
   assert.ok(Math.abs(theirs([113.3,23.1],[113.4,23.2])-dist([113.3,23.1],[113.4,23.2]))<.05)
  }
  assert.equal(norm('Ｍ3 × 10'),'m3x10');assert.ok(matches(norm('M3×10 内六角螺丝'),'M3螺丝'));assert.ok(!matches(norm('M4×10 螺丝'),'M3螺丝'))
 },
 async '登录与角色隔离'(){
  const env=await setup(),guest=client(env);
  assert.equal((await guest('GET','/merchant/me')).code,401);
  await seek(guest);await ask(guest);
  assert.equal((await guest('GET','/merchant/inquiries')).code,401);
  assert.equal((await guest('POST','/merchant/auth/login',{id:'DEMO1',code:'WRONG'})).code,401);
  const owner=await signIn(env),staff=await signIn(env,'DEMO1','DEMO-STAFF');
  const me=(await owner('GET','/merchant/me')).data.me;
  const profile={name:me.name,kind:'商家',p:me.p,place:me.place,industry:0,prep:5,phone:'020-88886666',phonePolicy:'after_hold',permission:true};
  assert.equal((await owner('PUT','/merchant/profile',profile)).code,200);
  assert.equal((await staff('PUT','/merchant/profile',profile)).code,403);
  assert.equal((await staff('POST','/merchant/skus',{name:'x',unit:'个'})).code,403);
  assert.equal((await staff('GET','/merchant/export')).code,403);
  assert.ok(!('phone' in (await staff('GET','/merchant/me')).data.me));
  const s=(await staff('GET','/merchant/skus')).data.skus[0];
  assert.equal((await staff('PUT','/merchant/skus/'+s.id+'/stock',{status:'out'})).code,200);
  const other=await signIn(env,'DEMO2');
  assert.equal((await other('PUT','/merchant/skus/'+s.id+'/stock',{status:'out'})).code,404);
  assert.equal((await owner('PUT','/merchant/status',{status:'busy'},{from:'https://evil.test'})).code,403);
  assert.equal((await owner('POST','/merchant/auth/logout')).code,200);
  assert.equal((await owner('GET','/merchant/me')).code,401);
  for(let i=0;i<10;i++)await guest('POST','/merchant/auth/login',{id:'DEMO3',code:'BAD'});
  assert.equal((await guest('POST','/merchant/auth/login',{id:'DEMO3',code:'DEMO-OWNER'})).code,429)
 },
 async '新店建档'(){
  const env={DB:openStore()},{id,code}=await addMerchant(env.DB,'新店'),c=await signIn(env,id,code);
  assert.equal((await c('POST','/merchant/skus/confirm-all')).code,409);
  const base={name:'新店',kind:'个人',p:here,place:'',industry:4,prep:5,phonePolicy:'none',permission:true};
  assert.equal((await c('PUT','/merchant/profile',base)).code,400);
  assert.equal((await c('PUT','/merchant/profile',{...base,place:'地铁站 B 口',name:'小王13800138000'})).code,400);
  assert.equal((await c('PUT','/merchant/profile',{...base,place:'地铁站 B 口',p:[200,23]})).code,400);
  assert.equal((await c('PUT','/merchant/profile',{...base,place:'地铁站 B 口'})).code,200);
  assert.equal((await c('GET','/merchant/places?q=天河')).code,503)
 },
 async '保鲜分层与个人余料到期'(){
  const env=await setup(),m=await signIn(env),b=client(env);
  let r=(await seek(b)).data.items;assert.equal(r[0].tier,'live');assert.equal(r.filter(x=>x.merchantId==='DEMO1').length,2);
  shift+=31*60000;
  // 跨过北京时间零点时签到会失效，这里只认两种合理结果。
  assert.ok(['ask','stale'].includes((await seek(b)).data.items[0].tier));
  const all=await m('POST','/merchant/skus/confirm-all');assert.equal(all.data.count,3);
  r=(await seek(b)).data.items;assert.equal(r[0].merchantId,'DEMO1');assert.equal(r[0].tier,'live');
  await m('PUT','/merchant/status',{status:'offline'});
  assert.equal((await seek(b)).data.items.at(-1).merchantId,'DEMO1');
  assert.equal((await ask(b)).code,409);
  const {id,code}=await addMerchant(env.DB,'社团',{kind:'个人'}),p=await signIn(env,id,code);
  await p('PUT','/merchant/profile',{name:'社团',kind:'个人',p:here,place:'创客空间前台',industry:4,prep:0,phonePolicy:'none',permission:true});
  await p('PUT','/merchant/status',{status:'online'});
  assert.equal((await p('POST','/merchant/skus',{name:'杜邦线',unit:'包',qty:3,expires:Date.now()+8*86400000})).code,400);
  assert.equal((await p('POST','/merchant/skus',{name:'杜邦线',unit:'包',qty:3,expires:Date.now()+3600000})).code,200);
  assert.equal((await seek(b,'杜邦线')).data.items.length,1);
  shift+=3601000;assert.equal((await seek(b,'杜邦线')).data.items.length,0)
 },
 async '完整闭环与核销防重放'(){
  const env=await setup(),m=await signIn(env),b=client(env);
  await env.DB.prepare("UPDATE merchants SET phone='02088886666',webhook_url='https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=SECRETKEY' WHERE id='DEMO1'").run();
  hooks.length=0;
  const search=JSON.stringify((await seek(b)).data);
  let i=(await ask(b)).data;await Promise.all(pending);
  assert.equal(hooks.length,1);assert.match(hooks[0][1].markdown.content,/merchant#offer=/);
  for(const text of [search,JSON.stringify(i)])for(const bad of ['SECRETKEY','webhook','_hash','88886666'])assert.ok(!text.includes(bad),bad);
  const o=(await m('GET','/merchant/inquiries')).data.offers[0];assert.equal(o.status,'pending');
  assert.equal((await reply(await signIn(env,'DEMO2'),o.id)).code,404);
  assert.equal((await reply(m,o.id)).code,200);assert.equal((await reply(m,o.id)).code,409);
  i=(await b('GET','/inquiry/'+i.id)).data;assert.equal(i.offers[0].status,'available');assert.ok(!i.offers[0].phone&&!i.offers[0].code);
  assert.equal((await client(env)('GET','/inquiry/'+i.id)).code,403);
  i=(await b('POST','/inquiry/'+i.id+'/hold',{offerId:o.id,version:i.version})).data;
  assert.match(i.offers[0].code,/^\d{4}$/);assert.equal(i.offers[0].phone,'02088886666');
  assert.ok(!JSON.stringify((await m('GET','/merchant/inquiries')).data).includes('"'+i.offers[0].code+'"'));
  const wrong=i.offers[0].code==='0000'?'1111':'0000',verify=code=>m('POST','/merchant/inquiries/'+o.id+'/verify',{code});
  assert.equal((await verify(wrong)).code,400);
  assert.equal((await verify(i.offers[0].code)).code,200);assert.equal((await verify(i.offers[0].code)).code,409);
  assert.equal((await b('GET','/inquiry/'+i.id)).data.status,'picked');
  const s=(await m('GET','/merchant/me')).data.stats;assert.deepEqual([s.total,s.replied,s.held,s.picked],[1,1,1,1])
 },
 async '核销码试错限次与留货过期'(){
  const env=await setup(),m=await signIn(env),b=client(env);
  let i=(await ask(b)).data;const id=i.offers[0].id;await reply(m,id);
  i=(await b('POST','/inquiry/'+i.id+'/hold',{offerId:id,version:i.version})).data;
  const code=i.offers[0].code,wrong=code==='0000'?'1111':'0000';
  for(let n=0;n<5;n++)await m('POST','/merchant/inquiries/'+id+'/verify',{code:wrong});
  assert.equal((await m('POST','/merchant/inquiries/'+id+'/verify',{code})).code,429);
  shift+=30*60000+1000;
  assert.equal((await m('POST','/merchant/inquiries/'+id+'/verify',{code})).code,409);
  assert.equal((await b('GET','/inquiry/'+i.id)).data.status,'expired')
 },
 async '超时转问下一家，连续三次转忙碌'(){
  const env=await setup(),m=await signIn(env),b=client(env);
  let i=(await ask(b)).data;
  assert.equal((await ask(b,'DEMO2',{inquiryId:i.id})).code,409);
  assert.equal((await ask(b,'DEMO2')).code,409);
  shift+=120001;
  assert.equal((await reply(m,i.offers[0].id)).code,409);
  const next=await ask(b,'DEMO2',{inquiryId:i.id});assert.equal(next.code,200);
  assert.deepEqual(next.data.offers.map(o=>o.status),['timeout','pending']);
  for(let n=0;n<2;n++){const c=client(env);assert.equal((await ask(c)).code,200);shift+=120001}
  const me=(await m('GET','/merchant/inquiries')).data.me;assert.equal(me.status,'busy');assert.equal(me.autoBusy,true);
  await m('PUT','/merchant/status',{status:'online'});assert.equal((await m('GET','/merchant/inquiries')).data.me.status,'online')
 },
 async '并发留货只有一个成功'(){
  const env=await setup(),m1=await signIn(env),m2=await signIn(env,'DEMO2'),b=client(env);
  let i=(await ask(b)).data;await reply(m1,i.offers[0].id);
  i=(await ask(b,'DEMO2',{inquiryId:i.id})).data;await reply(m2,i.offers[1].id);
  i=(await b('GET','/inquiry/'+i.id)).data;
  const r=await Promise.all(i.offers.map(o=>b('POST','/inquiry/'+i.id+'/hold',{offerId:o.id,version:i.version})));
  assert.deepEqual(r.map(x=>x.code).sort(),[200,409]);
  assert.deepEqual((await b('GET','/inquiry/'+i.id)).data.offers.map(o=>o.status).sort(),['cancelled','held'])
 },
 async '留货时取消仍在等待的派单'(){
  const env=await setup(),m=await signIn(env),b=client(env);
  let i=(await ask(b)).data;await reply(m,i.offers[0].id);i=(await ask(b,'DEMO2',{inquiryId:i.id})).data;
  i=(await b('POST','/inquiry/'+i.id+'/hold',{offerId:i.offers[0].id,version:i.version})).data;
  assert.deepEqual(i.offers.map(o=>o.status),['held','cancelled']);
  assert.equal((await reply(await signIn(env,'DEMO2'),i.offers[1].id)).code,409);
  assert.equal((await b('POST','/inquiry/'+i.id+'/cancel')).data.offers[0].status,'cancelled')
 },
 async '替代规格要买方确认，缺货同步，频控'(){
  const env=await setup(),m=await signIn(env),b=client(env);
  let i=(await ask(b)).data;
  assert.equal((await reply(m,i.offers[0].id,{type:'partial',qty:12})).code,400);
  assert.equal((await reply(m,i.offers[0].id,{type:'partial',qty:12,alt:'M3×12 内六角螺丝'})).code,200);
  const hold=more=>b('POST','/inquiry/'+i.id+'/hold',{offerId:i.offers[0].id,version:i.version,...more});
  const no=await hold();assert.equal(no.code,409);assert.equal(no.data.need,'accept');
  assert.equal((await hold({accept:true})).code,200);await b('POST','/inquiry/'+i.id+'/cancel');
  i=(await ask(b)).data;assert.equal((await reply(m,i.offers[0].id,{type:'out'})).code,200);
  assert.equal((await seek(b,need.mat)).data.items.find(x=>x.merchantId==='DEMO1').stock,'out');
  await b('POST','/inquiry/'+i.id+'/cancel');
  assert.equal((await b('POST','/inquiry/create',{...need,merchantId:'DEMO1'})).code,429)
 },
 async '两次爽约后再留货要确认'(){
  const env=await setup(),b=client(env);let i;
  for(const id of ['DEMO1','DEMO2','DEMO1']){
   const m=await signIn(env,id);await m('POST','/merchant/skus/confirm-all');
   i=(await ask(b,id)).data;await reply(m,i.offers[0].id,{holdMin:5});
   const r=await b('POST','/inquiry/'+i.id+'/hold',{offerId:i.offers[0].id,version:i.version});
   if(r.code===200)shift+=301000;else{assert.equal(r.data.need,'promise');assert.equal((await m('GET','/merchant/inquiries')).data.offers[0].noShow,2);
    assert.equal((await b('POST','/inquiry/'+i.id+'/hold',{offerId:i.offers[0].id,version:i.version,promise:true})).code,200);return}
  }
  assert.fail('没有出现爽约提醒')
 },
 async '批量导入与提醒地址'(){
  const env=await setup(),m=await signIn(env);
  const item={name:'M5 垫片',unit:'颗',qty:100};
  assert.equal((await m('POST','/merchant/skus',item)).code,200);assert.equal((await m('POST','/merchant/skus',item)).code,409);
  assert.equal((await m('POST','/merchant/skus/batch',{items:[{...item,qty:5},{name:'M6 垫片',unit:'颗'}]})).code,200);
  assert.equal((await m('GET','/merchant/skus')).data.skus.find(s=>s.name==='M5 垫片').qty,5);
  assert.equal((await m('POST','/merchant/skus/batch',{items:[item,{name:'无单位'}]})).code,400);
  assert.equal((await m('POST','/merchant/skus/batch',{items:Array.from({length:301},(_,i)=>({name:'p'+i,unit:'个'}))})).code,400);
  for(const url of ['http://qyapi.weixin.qq.com/x','https://127.0.0.1/x','https://qyapi.weixin.qq.com.evil.test/x'])assert.equal((await m('PUT','/merchant/webhook',{url})).code,400);
  assert.equal((await m('PUT','/merchant/webhook',{url:'https://open.feishu.cn/open-apis/bot/v2/hook/abc'})).code,200);
  assert.equal((await m('POST','/merchant/webhook/test')).code,200);hookOk=false;
  assert.equal((await m('POST','/merchant/webhook/test')).code,502);hookOk=true
 }
};
let bad=0;
for(const [name,run] of Object.entries(tests)){try{await run();console.log('通过  '+name)}catch(e){bad++;console.log('失败  '+name+'\n'+e.stack)}}
console.log(bad?bad+' 项失败':'全部 '+Object.keys(tests).length+' 项通过');process.exitCode=bad?1:0;
