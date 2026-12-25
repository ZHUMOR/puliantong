// 商家端本机服务。node server.mjs 用正式库，node server.mjs --demo 用虚构示例库。
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {existsSync,mkdirSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {parseEnv} from 'node:util';
import {handle,isMerchantPath} from './api.mjs';
import {openStore,seedDemo} from './store.mjs';

const demo=process.argv.includes('--demo');
const port=Number(process.env.MERCHANT_PORT||4191);
// 高德 Key 的读取顺序与主项目一致，只取地点搜索需要的一项。
let AMAP_WEB_KEY=process.env.AMAP_WEB_KEY||'';
if(!AMAP_WEB_KEY)for(const path of ['../.env','../../shop-location-assistant/.env']){
 const file=new URL(path,import.meta.url);
 if(existsSync(file)){AMAP_WEB_KEY=parseEnv(readFileSync(file,'utf8')).AMAP_WEB_KEY||'';break}
}
mkdirSync(new URL('./data/',import.meta.url),{recursive:true});
const DB=openStore(fileURLToPath(new URL(demo?'./data/demo.db':'./data/merchant.db',import.meta.url)));
if(demo)await seedDemo(DB);
const env={DB,AMAP_WEB_KEY,PUBLIC_ORIGIN:process.env.PUBLIC_ORIGIN||''};
const ctx={waitUntil(p){Promise.resolve(p).catch(()=>{})}};
const files={'/':['buyer.html','text/html'],'/merchant':['merchant.html','text/html'],'/merchant.js':['merchant.js','text/javascript'],'/buyer.js':['buyer.js','text/javascript'],'/merchant.css':['merchant.css','text/css'],'/core.mjs':['core.mjs','text/javascript']};
const hosts=['127.0.0.1:'+port,'localhost:'+port];

createServer(async(req,res)=>{
 const reply=(code,text)=>{res.writeHead(code,{'Content-Type':'text/plain;charset=utf-8'});res.end(text)};
 try{
  if(!hosts.includes(req.headers.host))return reply(403,'请从本机打开');
  const url=new URL(req.url,'http://'+req.headers.host);
  if(isMerchantPath(url.pathname)){
   const chunks=[];let size=0;
   for await(const c of req){size+=c.length;if(size>400000)return reply(413,'内容过长');chunks.push(c)}
   const headers=new Headers();
   for(const [k,v] of Object.entries(req.headers))if(typeof v==='string'&&k!=='cf-connecting-ip')headers.set(k,v);
   const out=await handle(new Request(url,{method:req.method,headers,body:['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(chunks)}),env,ctx,url);
   res.writeHead(out.status,Object.fromEntries(out.headers));
   return res.end(Buffer.from(await out.arrayBuffer()))
  }
  const file=Object.hasOwn(files,url.pathname)&&files[url.pathname];
  if(!file||req.method!=='GET')return reply(404,'没有此页面');
  const data=await readFile(new URL(file[0],import.meta.url));
  res.writeHead(200,{'Content-Type':file[1]+';charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'same-origin',
   'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'"});
  res.end(data)
 }catch(e){console.error(e.message);if(!res.headersSent)reply(500,'服务出错');else res.end()}
}).on('error',e=>{console.error(e.code==='EADDRINUSE'?'端口 '+port+' 已被使用，可设置 MERCHANT_PORT 后重试。':e.message);process.exit(1)})
 .listen(port,'127.0.0.1',()=>{
  console.log('商家工作台  http://127.0.0.1:'+port+'/merchant');
  console.log('买方联调页  http://127.0.0.1:'+port+'/');
  if(demo)console.log('演示账号 DEMO1，老板口令 DEMO-OWNER，店员口令 DEMO-STAFF')
 });
