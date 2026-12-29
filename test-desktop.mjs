// Desktop browser regression. Test-only Playwright (never included in either product).
// Run after both builds, with node server.mjs on 4190. --live enables real JS map tiles/geocoding only.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {readFileSync,existsSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {summarizeSiteCheck} from './pulian-public/site-check.mjs';
import worker from './pulian-public/dist/server/index.js';
const {chromium}=createRequire(import.meta.url)('playwright');
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const live=process.argv.includes('--live');
const shots=process.argv.includes('--shots');
if(shots&&!live)throw Error('Use --live --shots for actual AMap screenshots.');
const edge='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const local='http://127.0.0.1:4190/',testOrigin='https://desk.test/';
const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||(existsSync(edge)?edge:undefined),headless:true});
const errors=[];
// A deterministic, non-geographic projection for offline interaction tests. Never used for screenshots.
function mapStub(){
 class LngLat{constructor(lng,lat){this.lng=lng;this.lat=lat}getLng(){return this.lng}getLat(){return this.lat}}
 class MapStub{
  constructor(el,o){this.center=o.center;this.zoom=o.zoom;this.pitch=0;this.angle=0;this.events={};this.mode=o.viewMode;setTimeout(()=>this.emit('complete'),15)}
  on(k,f){(this.events[k]??=new Set()).add(f)}off(k,f){this.events[k]?.delete(f)}emit(k){this.events[k]?.forEach(f=>f())}
  add(){}remove(){}resize(){this.emit('resize')}setFeatures(){}setStatus(){}destroy(){this.events={}}
  setPitch(v){this.pitch=v;this.emit('pitchchange')}getPitch(){return this.pitch}
  setRotation(v){this.angle=v;this.emit('rotatechange')}getRotation(){return this.angle}
  setZoom(v){this.zoom=v;this.emit('zoomchange')}getZoom(){return this.zoom}
  setCenter(v){this.center=v;this.emit('mapmove')}getCenter(){return new LngLat(...this.center)}
  setZoomAndCenter(z,c){this.setZoom(z);this.setCenter(c)}
  setFitView(shapes){this.fitted=shapes;this.setZoom(13)}
  lngLatToContainer(p){
   const el=document.getElementById('plot'),t=this.angle*Math.PI/180,s=2**this.zoom*.68;
   const x=(p.lng-this.center[0])*s,y=(this.center[1]-p.lat)*s;
   return {x:el.clientWidth/2+x*Math.cos(t)-y*Math.sin(t),y:el.clientHeight/2+(x*Math.sin(t)+y*Math.cos(t))*Math.cos(this.pitch*Math.PI/180)}
  }
 }
 class Overlay{constructor(options){this.options=options}on(){}setOptions(opts){Object.assign(this.options,opts)}}
 window.AMap={Map:MapStub,LngLat,Polyline:class extends Overlay{},Circle:class extends Overlay{},
  Polygon:class extends Overlay{},Marker:class extends Overlay{},Text:class extends Overlay{},plugin(){}};
}
async function open({variant='local',webgl=true,real=false,dpi=1,motion=false}={}){
 const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:dpi,reducedMotion:motion?'no-preference':'reduce'});
 page.setDefaultTimeout(real?30000:16000);
 page.on('pageerror',e=>errors.push(e.name+': '+e.message.replace(/https?:\S+|[a-f0-9]{30,}/gi,'[redacted]')));
 page.on('console',m=>{
  if(m.type()==='error')errors.push('console: '+m.text().replace(/https?:\S+|[a-f0-9]{30,}/gi,'[redacted]').slice(0,140))
 });
 page.on('dialog',d=>d.accept());
 let reviews=0,delay=0;
 if(!real)await page.addInitScript(mapStub);
 if(!webgl)await page.addInitScript(()=>{
  const ctx=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(type,...args){return type.includes('webgl')?null:ctx.call(this,type,...args)}
 });
 await page.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.pathname.endsWith('/site-check')){
   reviews++;
   const body=JSON.parse(req.postData());
   const matrix=body.candidates.map((c,i)=>body.suppliers.map(()=>[i===1?2500:5500,600]));
   const result=summarizeSiteCheck(body,matrix);
   if(delay)await new Promise(r=>setTimeout(r,delay));
   return route.fulfill({json:result,headers:{'Access-Control-Allow-Origin':'*'}}).catch(()=>{})
  }
  if(u.href.startsWith(testOrigin)){
   if(variant==='worker'){
    const res=await worker.fetch(new Request(u.href),{});
    return route.fulfill({status:res.status,contentType:res.headers.get('Content-Type'),body:Buffer.from(await res.arrayBuffer())})
   }
   const name=u.pathname==='/'?'index.html':u.pathname.slice(1);
   assert(name==='hero-p1.jpg'||/^[a-z]+\.(js|css|html)$/.test(name));
   return route.fulfill({path:resolve('pulian-public/public',name)})
  }
  if(u.protocol==='file:'||u.href.startsWith(local)||real&&u.hostname.endsWith('.amap.com'))return route.continue();
  return route.abort()
 });
 const location=variant==='local'?local:variant.endsWith('.html')?pathToFileURL(resolve('发布单文件',variant)).href:testOrigin;
 await page.goto(location+'#site');
 await page.waitForFunction(()=>online&&document.querySelector('.sceneTag'));
 return {page,reviews:()=>reviews,slow:ms=>{delay=ms}}
}
async function projection(p){
 await p.waitForFunction(()=>{
  const box=$('network').getBoundingClientRect(),pins=[...document.querySelectorAll('.scenePin:not([hidden])')];
  return pins.length>0&&pins.every(el=>{
   const s=el.dataset.supply?points.find(r=>r.id===+el.dataset.supply):ranks.find(r=>r.label===el.dataset.key);
   const q=amap.lngLatToContainer(new AMap.LngLat(...s.p)),b=el.getBoundingClientRect();
   return Math.hypot(b.left+b.width/2-box.left-q.x,b.bottom-box.top-q.y)<1
  })
 });
 const count=await p.evaluate(()=>{
  const tags=[...document.querySelectorAll('.sceneTag:not([hidden])')].map(e=>e.getBoundingClientRect());
  return tags.filter((t,i)=>tags.slice(0,i).some(u=>t.left<u.right&&t.right>u.left&&t.top<u.bottom&&t.bottom>u.top)).length
 });
 assert.equal(count,0,'overlapping labels')
}
async function exercise(){
 const {page:p,reviews,slow}=await open({real:live});
 const click=s=>p.locator(s).first().click(),ev=f=>p.evaluate(f);
 assert.equal(await ev(()=>scene.tilted&&amap.getPitch()===46),true);
 const baseline=await ev(()=>[ranks[0].km,ranks[0].far,ranks[0].cover]);
 assert.deepEqual(baseline.map((n,i)=>+n.toFixed([1,2,0][i])),[110.7,3.65,63]);
 for(const [width,height] of [[1366,768],[1920,1080],[1440,900]]){
  await p.setViewportSize({width,height});await p.waitForTimeout(330);await projection(p);
  const ok=await ev(()=>{
   const b=id=>$(id).getBoundingClientRect();
   return Math.abs(b('site').top-b('plot').top)<2&&b('decision').bottom<innerHeight&&b('addShopSite').bottom<innerHeight&&b('site').width/b('workGrid').width<.28&&b('sceneKey').right<b('decision').left&&scrollY===0
  });assert(ok,'above fold '+width)
 }
 await click('.sceneTag[data-key="片区 B"]');
 assert(await ev(()=>selected===1&&[...document.querySelectorAll('.relation')].every(g=>g.dataset.to==='片区 B')&&$('siteCoverage').textContent===ranks[1].cover+'%'));
 const view=()=>ev(()=>[amap.getCenter().getLng(),amap.getCenter().getLat(),amap.getZoom(),selected,$('rad').value,$('goal').value]);
 const before=await view();await click('#flatMap');assert.equal(await ev(()=>amap.getPitch()),0);assert.deepEqual(await view(),before);
 await p.reload();await p.waitForFunction(()=>online);assert.equal(await ev(()=>scene.tilted),false);
 await click('#cityMap');await p.reload();await p.waitForFunction(()=>online&&scene.tilted);
 await ev(()=>{amap.setCenter([113.329,23.141],true);amap.setRotation(28,true);amap.setPitch(41,true);amap.setZoom(14.1,true)});
 await projection(p);await click('#expandScene');await p.waitForTimeout(250);await projection(p);
 await p.keyboard.press('Escape');await click('#workFit');await p.waitForTimeout(400);await projection(p);
 const freq=p.locator('.weightRow input[type=number]').first();
 const h=()=>ev(()=>document.querySelector('.scenePin[data-kind=bar]').offsetHeight),oldHeight=await h();
 await freq.fill('1');await freq.fill('11');await freq.fill('10');await p.waitForTimeout(260);
 assert(await h()>oldHeight);assert(await ev(()=>rows[1].freq===10&&siteShift?.dir==='西'&&Math.abs(siteShift.moveKm-1.774)<.01&&$('weeklyKm').textContent==='123.3 km'));
 await click('#resetWeights');assert.deepEqual(await ev(()=>[ranks[0].km,ranks[0].far,ranks[0].cover]),baseline);
 await click('.weightRow input[type=checkbox]');assert.equal(await p.locator('.relation').count(),6);await click('#resetWeights');
 await click('#moreWeights');assert(await p.locator('#weightList').evaluate(el=>el.scrollHeight>el.clientHeight));await click('#moreWeights');
 await p.locator('.scenePin[data-kind=bar]').first().hover();assert(await ev(()=>!!document.querySelector('.weightRow.linked')&&!!document.querySelector('.relation.hot')));
 await click('.scenePin[data-kind=bar]');assert(await p.locator('#pinInfo').isVisible());
 await click('#addShopSite');await click('#locationPicker details:last-of-type summary');
 await p.fill('#lng','113.34');await p.fill('#lat','23.135');await click('#originForm button');
 await p.fill('#siteShopName','测试铺');await p.fill('#siteShopRent','8888');await click('#saveSiteShop');
 assert(await ev(()=>ranks[selected].shop?.rent==='8888'&&$('choiceDetail').textContent.includes('测试铺')&&document.querySelector('.scenePin[data-kind=store]')));
 await click('[data-shop-edit]');await p.fill('#siteShopName','改名铺');await p.fill('#siteShopRent','9999');await click('#saveSiteShop');
 assert(await ev(()=>shortlist[0].name==='改名铺'&&shortlist[0].rent==='9999'));
 await click('[data-shop-remove]');assert.equal(await ev(()=>shortlist.length),0);await ev(()=>scrollTo(0,0));
 await click('#quickReview');await p.waitForFunction(()=>siteReview?.result?.reversed);
 assert(await ev(()=>$('network').textContent.includes('路网反超')&&$('drivingKm').textContent.includes('高德路网')&&$('siteRoad').textContent.includes('片区 B')));
 await click('#flatMap');await click('#cityMap');await click('.sceneTag[data-key="片区 B"]');await click('#workFit');
 assert.equal(reviews(),1);assert.equal(await ev(()=>$('quickReview').textContent),'路网第 1 ↓');
 await click('#roadToRent');assert(await ev(()=>rentSelection[0]==='片区 B'&&$('basis0').textContent.includes('高德路网')));
 await ev(()=>scrollTo(0,0));await click('.weightRow [data-step="1"]');slow(450);await click('#quickReview');await click('.weightRow [data-step="1"]');
 await p.waitForTimeout(600);assert(await ev(()=>!siteReview&&$('siteRoad').hidden&&$('drivingKm').textContent===''));
 await click('#findTab');assert(await ev(()=>amap.getPitch()===0&&!$('find').hidden&&$('pinLayer').childElementCount>0&&!$('network').childElementCount));
 await click('#siteTab');assert(await ev(()=>scene.tilted&&rows[1].freq===6));
 await click('.head [data-page=home]');assert(await ev(()=>!$('home').hidden&&document.querySelector('.visual img').naturalWidth>0));
 await click('#siteTab');await click('#uploadSites');await p.fill('#text','名称,经度,纬度,每周次数\n甲,113.33,23.14,0\n乙,113.31,23.13,999\n丙,113.35,23.15,1');await p.check('#permission');await click('#upload button.primary');
 assert(await ev(()=>rows.length===3&&document.querySelectorAll('.scenePin[data-kind=idle]').length===1&&document.querySelectorAll('.relation').length===2));
 await p.close();console.log('Passed: three viewports, view persistence, rotation, zoom, pan, fullscreen, label collisions, selection, weights, shifts, shops, mocked ranking reversal, cancellation, ledger, home, find and CSV.')
}
async function motionChecks(){
 const {page:p,reviews}=await open({real:live,motion:true});
 const capture=async name=>{
  await projection(p);
  if(!shots)return;
  const dir=resolve('宣传与截图/3D选址验收');mkdirSync(dir,{recursive:true});
  await p.screenshot({path:resolve(dir,name+'.png'),timeout:15000})
 };
 await p.waitForFunction(()=>online&&$('sceneStatus').hidden&&amap.getPitch()===46&&!$('siteScene').classList.contains('establish'));
 await p.waitForTimeout(900);
 assert(await p.evaluate(()=>document.querySelector('.parcel').getAnimations().length>0));
 await capture('02-桌面1440x900-3D-调频前');
 const freq=p.locator('.weightRow input[type=number]').first();
 await freq.fill('10');await p.waitForFunction(()=>siteShift&&$('weeklyKm').textContent==='123.3 km');
 await freq.blur();await p.waitForTimeout(1000);await capture('03-桌面1440x900-3D-调频后');
 assert(await p.evaluate(()=>$('sceneMessage').textContent.includes('向西')&&!!document.querySelector('.shiftArrow')));
 await p.click('#streetView');await p.waitForFunction(()=>amap.getZoom()>16.8);await p.waitForTimeout(2200);
 await capture('06-调频后-高德街区楼块');
 await p.click('#resetWeights');await p.waitForTimeout(1100);
 assert(await p.evaluate(()=>!document.querySelector('.scenePin[data-kind=primaryZone]').hidden),'new target escaped street view');
 await p.click('#workFit');await p.click('#flatMap');await p.waitForFunction(()=>amap.getPitch()===0);
 await p.waitForTimeout(950);await capture('04-桌面1440x900-2D');
 await p.click('#cityMap');await p.waitForFunction(()=>amap.getPitch()===46);
 for(const [width,height,name] of [[1366,768,'01-桌面1366x768'],[1920,1080,'05-桌面1920x1080']]){
  await p.setViewportSize({width,height});await p.waitForTimeout(1200);await capture(name)
 }
 await p.click('#streetView');await p.waitForFunction(()=>amap.getZoom()>16.8);
 await p.evaluate(()=>amap.setRotation(28,true));await p.waitForTimeout(2200);await capture('09-街区旋转-1920x1080');
 await p.click('#workFit');await p.waitForTimeout(400);await p.click('#sceneKey summary');await p.waitForTimeout(100);
 assert(await p.evaluate(()=>{
  const k=$('sceneKey').getBoundingClientRect();
  return [...document.querySelectorAll('.sceneTag:not([hidden])')].every(el=>{const t=el.getBoundingClientRect();return t.right<=k.left||t.left>=k.right||t.bottom<=k.top||t.top>=k.bottom})
 }),'legend covers a label');
 assert.equal(reviews(),0);
 if(!live){
  // Dense synthetic data never goes to the map service.
  await p.evaluate(()=>{
   const seed=rows[1];
   rows=Array.from({length:300},(_,i)=>({...seed,id:i+1,name:'测试点'+i,p:[113.31+i%20*.002,23.13+Math.floor(i/20)*.002],freq:i+1}));
   lastFit='';render()
  });
  await p.waitForTimeout(900);await projection(p);
  assert(await p.evaluate(()=>document.querySelectorAll('.relation').length===300&&document.querySelectorAll('.parcel').length===20&&document.querySelectorAll('.sceneTag[data-supply]:not([hidden])').length<=5));
  await p.evaluate(()=>$('live').dispatchEvent(new Event('webglcontextlost')));
  await p.waitForFunction(()=>online&&amap.mode==='2D'&&$('cityMap').disabled);await projection(p);
  assert.equal(await p.evaluate(()=>localStorage.getItem('puliantong.site.view.v1')),'3D');
  await p.evaluate(()=>$('live').dispatchEvent(new Event('webglcontextlost')));
  await p.waitForFunction(()=>!online&&mapFailed&&!$('graph').hidden);
  await p.click('#sceneStatus button');await p.waitForFunction(()=>online&&amap.mode==='2D');await projection(p)
 }
 await p.close();console.log('Passed: animated entry, particles, frequency transition, street zoom, follow target, camera, legend, no route calls; '+(live?'live AMap':'simulated context loss'))
}
async function qianyuChecks(){
 const {page:p}=await open();
 const click=s=>p.locator(s).first().click();
 const text=s=>p.locator(s).innerText();
 assert.equal(await p.evaluate(()=>qianyuStore),null);
 await click('.head [data-page=insight]');
 await click('#qianyuSample');
 await p.waitForSelector('#qyGridChart [data-cell]',{state:'attached'});
 await click('#qianyuImport');
 assert.equal(await p.locator('#qianyuForm').count(),0);
 await click('.head [data-page=site]');
 await p.waitForFunction(()=>qyLiveOverlays.some(o=>o instanceof AMap.Polygon&&o.options.path.length===4));
 await click('.head [data-page=insight]');
 assert.match(await text('#qianyuStage'),/阶段/);
 assert.doesNotMatch(await text('#qianyuStatus'),/失败/);
 assert((await p.inputValue('#qianyuPrompt')).includes('pulian.qianyu.v2'));
 assert.equal(await p.locator('#qianyuVisual .qyAdviceCard').count(),4);
 assert.equal(await p.locator('#qyGridChart [data-cell]').count(),9);
 assert.match(await text('#qyGridChart'),/单格峰值 18/);
 await p.waitForSelector('#qyGridZoom');
 assert.match(await text('#qyGridState'),/高德地图.*9/);
 assert(await p.locator('#qyGridFallback').isHidden());
 await click('#qyGridPeak');
 assert.match(await text('#qyCellInfo'),/竞品 18/);
 await click('#qyGridFit');
 for(const key of ['supply','keyword','gap','competitor']){
  await click('#qyGridControls [data-value='+key+']');
  assert.equal(await p.locator('#qyGridControls [aria-pressed=true]').getAttribute('data-value'),key)
  assert(await p.locator('#qyGridMap').isVisible());
  if(key==='supply')assert.match(await text('#qyGridLegend'),/12/)
 }
 await p.context().setOffline(true);
 await p.waitForSelector('#qyGridFallback');
 await click('#qyGridChart [data-cell]');
 assert.match(await text('#qyCellInfo'),/竞品 18/);
 await p.context().setOffline(false);
 await p.waitForSelector('#qyGridZoom');
 const initial=await text('#qyTideChart .qyTideLegend');
 await click('#qyTidePlay');
 await p.waitForFunction(()=>$('qyTideSlot').value!=='9');
 await click('#qyTidePlay');
 assert.notEqual(await text('#qyTideChart .qyTideLegend'),initial);
 await click('[data-day=weekend]');
 assert.match(await text('#qyTideHint'),/估算/);
 await click('#qySourceControls [data-value=active]');
 assert.match(await text('#qyOriginChart'),/示例商圈/);
 assert.equal(await p.locator('#qyBarrierChart .qyRouteBar').count(),3);
 assert.match(await text('#qyBarrierChart'),/1\.25/);
 await click('#qianyuFollowups [data-qy-gap=driving]');
 assert.match(await p.inputValue('#qianyuPrompt'),/驾车补货路线/);
 await click('#qyResetPrompt');
 await p.setViewportSize({width:390,height:844});
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await p.setViewportSize({width:1440,height:900});
 await click('.head [data-page=site]');
 await p.context().setOffline(true);
 await p.waitForFunction(()=>!online);
 await click('#qyBarrierToggle');
 assert.match(await text('#qySiteReadout'),/示例中心/);
 assert.match(await text('#qySiteReadout'),/示例商圈/);
 assert(await p.locator('#graph rect[fill-opacity]').count()>0);
 await click('#siteQianyuClear');
 assert(await p.locator('#qianyuSitePanel').isHidden());
 assert(await p.locator('#qySiteReadout').isHidden());
 await p.evaluate(()=>{zoneCosts.set('片区 A',{rent:'8750'});go('insight')});
 assert.match(await p.inputValue('#qianyuPrompt'),/8750/);
 assert.match(await text('#qianyuStage'),/阶段 4/);
 await click('#qianyuImport');
 await p.fill('#qianyuText',JSON.stringify({schemaVersion:'pulian.qianyu.v2',area:'测试区',
  poiGrid:{gridSizeM:500,rows:[{lng:113.3,lat:23.12,counts:{'050700':7},keywords:{饮品:3}}]},
  tide:{zones:[{zoneId:'测试片区',values:Array(24).fill(1/24)}]}}));
 await click('#qianyuForm button');
 await p.waitForSelector('#qyGridChart [data-cell]');
 assert(await p.locator('#qyGridRetry').isVisible());
 assert.equal(await p.locator('#qyGridChart [data-cell]').count(),1);
 assert.equal(await p.locator('#qyTideSlot').getAttribute('max'),'23');
 assert(await p.locator('#qyOriginCard').isHidden());
 await p.close();
 console.log('Passed: Qianyu workbench, 500m grid, tide playback, sources, barriers, advice, offline map, clear and reimport.')
}
async function landingChecks(){
 const p=await browser.newPage({viewport:{width:1280,height:800}});
 p.setDefaultTimeout(8000);
 p.on('pageerror',e=>errors.push(e.name+': '+e.message.slice(0,120)));
 p.on('dialog',d=>d.accept());
 const requests=[];
 await p.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.href===testOrigin)return route.fulfill({path:resolve('dist/netlify/index.html')});
  requests.push(u.href);
  if(u.href===testOrigin+'maps/config')return route.fulfill({json:{amapEnabled:false}});
  return route.abort()
 });
 for(const width of [1280,390]){
  await p.setViewportSize({width,height:840});
  await p.goto(testOrigin);
  await p.locator('#qyGridChart [data-cell]').first().waitFor();
  assert.equal(await p.locator('#qyGridChart [data-cell]').count(),106);
  assert.match(await p.innerText('#qyIntro'),/虚构/);
  assert.deepEqual(await p.evaluate(()=>[current,profile.label,qianyuStore.tide.zones.length,document.documentElement.scrollWidth]),['insight','奶茶店',3,width]);
  await p.click('#qyGridControls [data-value=supply]');
  await p.click('#qyViewTide');
  await p.click('#qyTidePlay');
  await p.waitForFunction(v=>$('qyTideTime').innerText!==v,await p.innerText('#qyTideTime'));
  await p.click('#qyTidePlay');
  await p.click('#qianyuClear');
  assert(await p.locator('#qyUseForSite').isHidden());
  await p.click('#qianyuSample');
  assert.equal(await p.locator('#qyGridChart [data-cell]').count(),106);
  await p.click('#qyUseForSite');
  assert(await p.evaluate(()=>current==='site'&&$('goal').value==='qianyu'&&ranks.length>=2&&ranks.every(c=>Number.isFinite(c.qianyuScore))));
 }
 assert(requests.includes(testOrigin+'maps/config'));
 assert(requests.every(url=>url.startsWith(testOrigin)));
 await p.close();
 console.log('Passed: preloaded Qianyu landing, empty map configuration, mobile, restore and ranking.');
}
try{
 if(!live){await landingChecks();await qianyuChecks()}
 await motionChecks();
 await exercise();
 const {page}=await open({webgl:false,dpi:2});
 assert(await page.evaluate(()=>!scene.tilted&&$('cityMap').disabled&&!$('sceneStatus').hidden&&amap.mode==='2D'));await projection(page);
 await page.context().setOffline(true);await page.waitForFunction(()=>!online&&!$('graph').hidden);assert.equal(await page.locator('.relation').count(),7);
 await page.context().setOffline(false);await page.waitForFunction(()=>online);await projection(page);await page.close();
 console.log('Passed: WebGL fallback, 2x pixel ratio, offline diagram, reconnection.');
 for(const variant of ['public','worker','铺链通-单文件演示版.html']){
  if(variant.endsWith('.html')){
   const content=readFileSync('发布单文件/'+variant,'utf8');
   assert.doesNotMatch(content,/<script src=|href="style.css"|127\.0\.0\.1|localhost|\/api\/|AMAP_[A-Z_]+|DEEPSEEK/);
   assert.doesNotMatch(content,/caseReport|LOCAL TIANHE/)
  }
  const {page:p}=await open({variant});await projection(p);
  assert.equal(await p.evaluate(()=>document.documentElement.dataset.pool==='shared'),variant==='worker');
  assert.equal(await p.evaluate(()=>document.querySelectorAll('.relation').length),7);
  await p.click('#flatMap');assert.equal(await p.evaluate(()=>amap.getPitch()),0);await p.close();console.log('Passed: '+variant)
 }
 assert.deepEqual(errors,[])
}finally{await browser.close()}
