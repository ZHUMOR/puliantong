// 体验版外壳：在网页里运行 api.mjs 和 SQLite，数据只在内存中，刷新即重置。
// 构建时由 build-demo.mjs 注入 core、makeApi、makeSeed、SCHEMA、WASM、PAGES。
const $=id=>document.getElementById(id);

/* 直接双击打开时，部分浏览器没有 crypto.subtle 和 randomUUID，这里自带实现。 */
function sha256(bytes){
 const K=[],H=[];
 for(let n=2;K.length<64;n++){let p=true;for(let i=2;i*i<=n;i++)if(n%i===0){p=false;break}if(p){const f=x=>(x-Math.floor(x))*4294967296|0;if(H.length<8)H.push(f(Math.sqrt(n)));K.push(f(Math.cbrt(n)))}}
 const size=(bytes.length+72>>6)*64,b=new Uint8Array(size),v=new DataView(b.buffer),w=new Int32Array(64),r=(x,n)=>x>>>n|x<<32-n;
 b.set(bytes);b[bytes.length]=128;v.setUint32(size-4,bytes.length*8);
 for(let o=0;o<size;o+=64){
  for(let i=0;i<16;i++)w[i]=v.getInt32(o+i*4);
  for(let i=16;i<64;i++){const x=w[i-15],y=w[i-2];w[i]=w[i-16]+(r(x,7)^r(x,18)^x>>>3)+w[i-7]+(r(y,17)^r(y,19)^y>>>10)}
  let [a,c,d,e,f,g,h,j]=H;
  for(let i=0;i<64;i++){const t=j+(r(f,6)^r(f,11)^r(f,25))+(f&g^~f&h)+K[i]+w[i]|0,u=(r(a,2)^r(a,13)^r(a,22))+(a&c^a&d^c&d)|0;j=h;h=g;g=f;f=e+t|0;e=d;d=c;c=a;a=t+u|0}
  [a,c,d,e,f,g,h,j].forEach((x,i)=>H[i]=H[i]+x|0)
 }
 const out=new DataView(new ArrayBuffer(32));H.forEach((x,i)=>out.setInt32(i*4,x));return out.buffer
}
const safeCrypto={
 getRandomValues:a=>crypto.getRandomValues(a),
 randomUUID(){const b=crypto.getRandomValues(new Uint8Array(16));b[6]=b[6]&15|64;b[8]=b[8]&63|128;const h=[...b].map(x=>x.toString(16).padStart(2,'0')).join('');return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-')},
 subtle:{digest:async(_,b)=>sha256(b)}
};
// 浏览器会丢掉 Response 里的 Set-Cookie，用普通对象代替。
const LocalResponse={json:(data,{status=200,headers={}}={})=>({status,ok:status>=200&&status<300,headers,json:async()=>JSON.parse(JSON.stringify(data))})};
const noNetwork=async()=>{throw Error('体验版不联网')};

function openDb(SQL){
 const raw=new SQL.Database();
 raw.exec('CREATE TABLE trip_usage (bucket TEXT PRIMARY KEY, expires INTEGER NOT NULL, used INTEGER NOT NULL)');raw.exec(SCHEMA);
 const rows=(sql,args)=>{const s=raw.prepare(sql);try{s.bind(args);const out=[];while(s.step())out.push(s.getAsObject());return out}finally{s.free()}};
 const change=(sql,args)=>{rows(sql,args);return {meta:{changes:raw.getRowsModified()}}};
 const statement=(sql,args=[])=>({bind:(...next)=>statement(sql,next),first:async()=>rows(sql,args)[0]??null,all:async()=>({results:rows(sql,args)}),run:async()=>change(sql,args),now:()=>change(sql,args)});
 return {rows,prepare:sql=>statement(sql),async batch(list){raw.exec('BEGIN');try{const out=list.map(s=>s.now());raw.exec('COMMIT');return out}catch(e){raw.exec('ROLLBACK');throw e}}}
}

async function boot(){
 const SQL=await initSqlJs({wasmBinary:Uint8Array.from(atob(WASM),c=>c.charCodeAt(0))});
 const DB=openDb(SQL),api=makeApi(core,safeCrypto,LocalResponse,noNetwork),seed=makeSeed(core,api,safeCrypto);
 await seed.seedDemo(DB);await seed.addMerchant(DB,'新开的店',{id:'DEMO4',code:'DEMO-OWNER',staff:'DEMO-STAFF'});
 const env={DB,AMAP_WEB_KEY:'',PUBLIC_ORIGIN:''},ctx={waitUntil(p){Promise.resolve(p).catch(()=>{})}},jar={};
 let shop='';

 const places=[['示例位置 · 天河体育中心旁',113.3262,23.1362],['示例位置 · 石牌桥附近',113.3338,23.1330],['示例位置 · 林和西附近',113.3221,23.1420]];
 window.PL={async call(path,init={}){
  const url=new URL(path,'https://demo.invalid'),method=init.method||'GET';
  if(url.pathname==='/merchant/places')return LocalResponse.json({items:places.map(([name,x,y],i)=>({id:'demo'+i,name,p:[x,y],area:'体验版没有连接高德，这里是固定示例'}))});
  if(url.pathname.startsWith('/merchant/webhook'))return LocalResponse.json({error:'体验版不联网，不会真的往群里发消息'},{status:400});
  const h={origin:url.origin,'content-type':init.headers?.['Content-Type']??null,cookie:Object.entries(jar).map(([k,v])=>k+'='+v).join('; ')};
  const res=await api.handle({url:url.href,method,headers:{get:k=>h[k.toLowerCase()]??null},text:async()=>init.body||''},env,ctx,url);
  const set=res.headers['Set-Cookie']?.match(/^([^=]+)=([^;]*)/);if(set){if(set[2])jar[set[1]]=set[2];else delete jar[set[1]]}
  if(method!=='GET'&&res.ok){
   if(url.pathname==='/merchant/auth/login'){const me=(await res.json()).me;shop=me.id;$('who').value=me.id+':'+me.role}
   if(url.pathname.startsWith('/inquiry/')){
    // 问了另一家店，就把商家手机换成那家的老板。
    const id=url.pathname==='/inquiry/create'&&JSON.parse(init.body).merchantId;
    if(id&&(id!==shop||!jar.pl_merchant))await enter(id,'owner');
    else $('merchant').contentDocument?.dispatchEvent(new Event('visibilitychange'))
   }
   guide()
  }
  return res
 }};
 async function enter(id,role){
  const token=(safeCrypto.randomUUID()+safeCrypto.randomUUID()).replace(/-/g,''),now=Date.now();
  await DB.prepare('INSERT INTO merchant_sessions(token_hash,merchant_id,role,expires_at,created_at) VALUES(?,?,?,?,?)').bind(await api.sha(token),id,role,now+86400000,now).run();
  jar.pl_merchant=token;shop=id;$('who').value=id+':'+role;$('merchant').srcdoc=PAGES.merchant
 }
 function show(side){for(const s of ['buyer','merchant'])$('s-'+s).classList.toggle('on',s===side);document.querySelectorAll('#tabs button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.side===side))}
 function guide(){
  const i=DB.rows('SELECT id,status FROM inquiries ORDER BY rowid DESC LIMIT 1',[])[0];
  const o=i&&DB.rows('SELECT o.status,m.name FROM inquiry_offers o JOIN merchants m ON m.id=o.merchant_id WHERE o.inquiry_id=? ORDER BY o.rowid DESC LIMIT 1',[i.id])[0];
  let side='buyer',text='第 1 步，买方点「找认证商家」，挑一家问有没有货';
  if(i?.status==='searching'){
   if(o.status==='pending'){side='merchant';text='第 2 步，商家 2 分钟内回复，先试试「有货可留」'}
   else if(o.status==='available')text='第 3 步，买方点「确认留货」';
   else if(o.status==='partial')text='第 3 步，买方勾选接受差异，再点「确认留货」';
   else text='这家没货或没回复，买方可以再问下一家'
  }else if(i?.status==='held'){side='merchant';text='第 4 步，把买方手机上的 4 位核销码填到商家这边'}
  else if(i?.status==='picked')text='一整单走完了！可以再发一单，这次让商家回「部分/替代」';
  if($('guide').textContent!==text)$('guide').textContent=text;
  for(const s of ['buyer','merchant']){$('s-'+s).classList.toggle('turn',s===side);document.querySelector('#tabs [data-side='+s+']').classList.toggle('turn',s===side)}
 }
 $('tabs').onclick=e=>{if(e.target.dataset.side)show(e.target.dataset.side)};
 $('who').onchange=e=>{const [id,role]=e.target.value.split(':');enter(id,role);show('merchant')};
 $('again').onclick=()=>location.reload();
 $('boot').remove();document.querySelector('header').hidden=$('stage').hidden=false;
 $('buyer').srcdoc=PAGES.buyer;await enter('DEMO1','owner');guide();setInterval(guide,1500)
}
boot().catch(e=>{console.error(e);if($('bootText'))$('bootText').textContent='这个浏览器打不开体验版，请换新版 Chrome、Edge 或 Safari。'});
