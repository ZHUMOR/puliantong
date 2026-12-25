// 界面回归：两个独立浏览器走完闭环。需要能解析 Playwright，默认用 Edge，可设 BROWSER_PATH。加 --shots 更新截图。
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {existsSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {handle,isMerchantPath} from './api.mjs';
import {openStore,addMerchant,seedDemo} from './store.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const DB=openStore();await seedDemo(DB);const fresh=await addMerchant(DB,'新开的店');
const env={DB},ctx={waitUntil(){}};
const types={html:'text/html',js:'text/javascript',mjs:'text/javascript',css:'text/css'};
const server=createServer(async(q,s)=>{
 const url=new URL(q.url,'http://'+q.headers.host);
 if(isMerchantPath(url.pathname)){const c=[];for await(const x of q)c.push(x);const r=await handle(new Request(url,{method:q.method,headers:q.headers,body:q.method==='GET'?undefined:Buffer.concat(c)}),env,ctx,url);s.writeHead(r.status,Object.fromEntries(r.headers));return s.end(await r.text())}
 const f={'/':'buyer.html','/merchant':'merchant.html'}[url.pathname]||url.pathname.slice(1);
 if(!['buyer.html','merchant.html','merchant.js','buyer.js','merchant.css','core.mjs'].includes(f)){s.writeHead(404);return s.end()}
 s.writeHead(200,{'Content-Type':types[f.split('.').pop()]+';charset=utf-8'});s.end(readFileSync(new URL(f,import.meta.url)))
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const edge='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||(existsSync(edge)?edge:undefined),headless:true});
const shots=process.argv.includes('--shots'),dir=fileURLToPath(new URL('./截图/',import.meta.url));if(shots)mkdirSync(dir,{recursive:true});
const errors=[];
const page=async(o={})=>{const c=await browser.newContext({viewport:{width:390,height:844},...o}),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!m.text().includes('401'))errors.push(m.text())});return p};
const shot=async(p,n)=>{if(shots){await p.waitForTimeout(500);await p.screenshot({path:dir+n+'.png'})}};
const login=async(p,id,code)=>{await p.goto(base+'/merchant');await p.fill('[name=id]',id);await p.fill('[name=code]',code);await p.click('[type=submit]')};
const fits=async(p,n)=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),n+' 横向溢出');
// 计算可见文字与最近的不透明背景之间的对比度。渐变按各色标取最低值，半透明色叠在下层颜色上。
const contrast=(p,n)=>p.evaluate(()=>{
 const parse=s=>[...s.matchAll(/rgba?\(([^)]+)\)/g)].map(m=>{const v=m[1].split(/[, /]+/).map(Number);return [v[0],v[1],v[2],v[3]??1]});
 const over=(a,b)=>[0,1,2].map(i=>a[i]*a[3]+b[i]*(1-a[3])).concat(1);
 const lum=c=>{const f=c.slice(0,3).map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4});return .2126*f[0]+.7152*f[1]+.0722*f[2]};
 const base=parse(getComputedStyle(document.body).backgroundColor)[0],bad=[];
 const layers=el=>{let list=[];for(let x=el;x&&x!==document.body;x=x.parentElement){const s=getComputedStyle(x),g=parse(s.backgroundImage),c=parse(s.backgroundColor)[0];if(g.length)list.push(g);else if(c?.[3])list.push([c]);if((g.length?g:[c||[0,0,0,0]]).every(v=>v[3]===1))break}
  return list.reverse().reduce((bg,l)=>bg.flatMap(b=>l.map(c=>over(c,b))),[base])};
 for(const el of document.querySelectorAll('body *')){
  if(el.disabled||!el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})||![...el.childNodes].some(t=>t.nodeType===3&&t.data.trim()))continue;
  const fg=parse(getComputedStyle(el).color)[0];
  for(const b of layers(el)){const x=lum(over(fg,b)),y=lum(b),r=(Math.max(x,y)+.05)/(Math.min(x,y)+.05);if(r<4.5){bad.push(el.textContent.trim().slice(0,20)+' '+r.toFixed(2));break}}
 }
 return bad
}).then(b=>assert.deepEqual(b,[],n+' 对比度不足'));
try{
 const m=await page(),b=await page();
 await m.goto(base+'/merchant');await m.waitForSelector('form');await contrast(m,'登录');await shot(m,'01-登录');
 await login(m,'DEMO1','DEMO-OWNER');await m.waitForSelector('text=暂时没有急单');
 await b.goto(base+'/');await b.click('text=找认证商家');await b.waitForSelector('#found .card');
 await b.locator('#found .card',{hasText:'恒达'}).getByRole('button').first().click();
 await m.waitForSelector('.urgent',{timeout:9000});await fits(m,'急单');await contrast(m,'急单');await shot(m,'02-急单来了');
 await m.click('[data-reply=partial]');await m.fill('[name=qty]','12');await m.fill('[name=alt]','M3×12 内六角螺丝');await contrast(m,'回复');await shot(m,'03-替代规格');
 await m.click('#sheet [type=submit]');
 await b.waitForSelector('[data-hold]',{timeout:6000});await b.click('[data-hold]');await b.waitForSelector('text=请先确认接受');
 await b.check('[data-accept]');await shot(b,'04-买方核对差异');await b.click('[data-hold]');
 const code=(await b.locator('#live .code').textContent()).trim();assert.match(code,/^\d{4}$/);await shot(b,'05-买方核销码');
 await m.waitForSelector('[data-verify]',{timeout:9000});await m.click('[data-verify]');await m.fill('[name=code]',code==='0000'?'1111':'0000');await m.click('#sheet [type=submit]');await m.waitForSelector('text=核销码不对');
 await m.fill('[name=code]',code);await m.click('#sheet [type=submit]');await m.waitForSelector('text=已交货');
 await b.waitForSelector('text=交易完成',{timeout:6000});
 console.log('通过  买卖双方闭环');

 await m.click('[data-tab=stock]');await m.waitForSelector('[data-sku]');await fits(m,'现货');await contrast(m,'现货');await shot(m,'06-现货');
 await m.locator('[data-sku]').first().locator('[data-stock=out]').click();await m.waitForSelector('text=今天缺货');
 await m.click('[data-import]');await m.fill('[name=text]','物料规格\t单位\t可供数量\nM8 螺母\t颗\t90\n"带""引号"" <b>件</b>"\t个\t1');await m.click('#sheet [type=submit]');await m.waitForSelector('text=M8 螺母');
 assert.equal(await m.locator('[data-sku] h3 b').count(),0);
 await m.fill('#query','M8');assert.equal(await m.locator('[data-sku]').count(),1);assert.equal(await m.evaluate(()=>document.activeElement.id),'query');
 await m.click('[data-tab=shop]');await m.waitForSelector('text=2 分钟回复率');await contrast(m,'店铺');await shot(m,'07-店铺');
 await m.check('[data-pref=large]');for(const t of ['orders','stock','shop']){await m.click('[data-tab='+t+']');await fits(m,'放大文字 '+t)}
 await m.check('[data-pref=contrast]');await contrast(m,'强光');
 assert.equal(await m.evaluate(()=>getComputedStyle(document.querySelector('.dock')).backdropFilter),'none');
 await m.evaluate(()=>scrollTo(0,document.body.scrollHeight));
 const gap=await m.evaluate(()=>document.querySelector('.dock').getBoundingClientRect().top-document.querySelector('[data-logout]').getBoundingClientRect().bottom);assert.ok(gap>=0,'底栏遮挡 '+gap);
 // 用过弹层再退出，登录表单仍要能提交，口令不能进网址
 await m.click('[data-logout]');await m.fill('#main [name=id]','DEMO1');await m.fill('#main [name=code]','DEMO-OWNER');await m.click('#main [type=submit]');await m.waitForSelector('#dock:not([hidden])');assert.ok(!m.url().includes('code='));
 console.log('通过  现货、店铺、放大文字与强光模式');

 const n=await page();await login(n,fresh.id,fresh.code);await n.waitForSelector('text=三分钟开张');await fits(n,'建档');
 await n.fill('[name=lng]','113.32');await n.fill('[name=lat]','23.13');await n.check('[name=permission]');await n.click('[type=submit]');
 await n.waitForSelector('text=店里常备哪些');await n.check('[name=s0]');await n.click('[type=submit]');await n.waitForSelector('text=暂时没有急单');
 console.log('通过  新店建档');

 const s=await page({colorScheme:'dark',reducedMotion:'reduce'});await login(s,'DEMO2','DEMO-STAFF');await s.waitForSelector('text=暂时没有急单');
 await contrast(s,'暗色急单');await s.click('[data-tab=stock]');await s.waitForSelector('[data-sku]');await contrast(s,'暗色现货');await shot(s,'08-暗色店员');
 assert.equal(await s.locator('[data-add],[data-edit]').count(),0);
 assert.equal(await s.evaluate(()=>getComputedStyle(document.querySelector('#drop')).transitionDuration),'0s');
 const w=await page({viewport:{width:1440,height:900}});await login(w,'DEMO1','DEMO-OWNER');await w.waitForSelector('#dock:not([hidden])');await w.click('[data-tab=stock]');await w.waitForSelector('[data-sku]');await fits(w,'桌面');await shot(w,'09-桌面');
 const blur=await w.evaluate(()=>[...document.querySelectorAll('*')].filter(e=>e.checkVisibility()&&getComputedStyle(e).backdropFilter!=='none').length);assert.ok(blur<=4,'模糊节点 '+blur);
 console.log('通过  暗色、店员、减少动态、桌面');
 assert.deepEqual(errors.filter(e=>!/40[09]|Conflict|Bad Request/.test(e)),[]);
 console.log('界面回归全部通过')
}finally{await browser.close();server.close()}
