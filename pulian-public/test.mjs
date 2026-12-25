import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import worker from './dist/server/index.js';
import {parseSiteCheck,summarizeSiteCheck} from './site-check.mjs';
export function database(){
 const db=new DatabaseSync(':memory:');
 db.exec(readFileSync(new URL('./drizzle/0000_trips.sql',import.meta.url),'utf8'));
 return {prepare(sql){
  const stmt=db.prepare(sql);let args=[];
  return {bind(...params){args=params;return this},first(){return stmt.get(...args)},all(){return {results:stmt.all(...args)}},run(){return {meta:stmt.run(...args)}}}
 },batch(statements){db.exec('BEGIN');try{const out=statements.map(s=>s.run());db.exec('COMMIT');return out}catch(e){db.exec('ROLLBACK');throw e}}}
}
async function testSite(origin,key){
 const env={DB:database(),AMAP_WEB_KEY:key};
 const input={candidates:[{label:'片区 A',p:[113,23]},{label:'片区 B',p:[113.03,23]}],
  suppliers:[{p:[113.001,23],freq:3},{p:[113.009,23],freq:1}],radiusKm:2,goal:'avg'};
 const matrix=[[[4000,180],[1100,61]],[[2000,61],[2500,60]]];
 const result=summarizeSiteCheck(input,matrix);
 assert.deepEqual([result.frequency,result.lineFirst,result.roadFirst,result.reversed,result.savedKm,result.savedMin],[4,'片区 A','片区 B',true,9.2,8]);
 assert.deepEqual(result.rows.map(r=>[r.roadRank,r.roadKm,r.roadMin,r.roadFarKm,r.roadCover]),[[1,17,14,2.5,75],[2,26.2,22,4,25]]);
 assert.equal(result.rows[1].lineCover,100);
 const first=(goal,legs)=>summarizeSiteCheck({...input,goal},legs).roadFirst;
 const tied=[[[1000,120],[2000,61]],[[1000,60],[2000,60]]];
 assert.equal(first('avg',tied),'片区 B');
 assert.equal(first('cover',tied),'片区 A');
 const mixed=[[[500,30],[4000,60]],[[2200,60],[2300,60]]];
 assert.equal(first('max',mixed),'片区 B');
 const minimax=summarizeSiteCheck({...input,goal:'max'},mixed);
 assert.equal(minimax.savedKm,-6.8);
 assert.equal(minimax.roadFirst,'片区 B');
 assert.equal(first('cover',mixed),'片区 A');
 assert.equal(first('cover',[[[1600,10],[1800,10]],[[500,10],[1800,10]]]),'片区 B');
 const usage=()=>env.DB.prepare("SELECT COALESCE(sum(used),0) AS n FROM trip_usage WHERE bucket LIKE 'total:%'").first().n;
 const post=(params,from=origin,path='site-check')=>worker.fetch(new Request(origin+'/maps/'+path,{
  method:'POST',headers:{origin:from,'Content-Type':'text/plain'},body:JSON.stringify(params)
 }),env);
 const suppliers=input.suppliers,candidates=input.candidates;
 for(const bad of [{candidates:[]},{candidates:Array.from({length:7},(_,i)=>({label:String(i),p:[113,23]}))},
  {suppliers:suppliers.slice(0,1)},{suppliers:Array(26).fill(suppliers[0])},
  {candidates:[{label:'A',p:[140,23]}]},{suppliers:[...suppliers,{p:[113,0],freq:1}]},
  {candidates:[{label:'A',p:['113',23]}]},{goal:'unknown'},{radiusKm:.49},{radiusKm:15.1},
  ...[0,1000,1.2,'2'].map(freq=>({suppliers:[...suppliers,{p:[113,23],freq}]}))
 ])assert.equal((await post({...input,...bad})).status,400);
 assert.equal((await post(input,'https://other.example')).status,403);
 assert.equal(usage(),0);
 const calls=[];
 global.fetch=async url=>{
  const u=new URL(url),q=u.searchParams;
  calls.push([u.pathname,q.get('type'),q.get('origins'),q.get('destination')]);
  const legs=matrix[q.get('destination').startsWith('113.030')?1:0];
  return Response.json({status:'1',results:q.get('origins').split('|').map((_,i)=>({
   origin_id:String(i+1),distance:String(legs[i][0]),duration:String(legs[i][1]),info:'0'
  })).reverse()})
 };
 const ok=await post(input,'null');
 assert.equal(ok.status,200);
 assert.equal(ok.headers.get('Access-Control-Allow-Origin'),'null');
 assert.deepEqual(await ok.json(),result);
 assert.equal(usage(),2);
 assert.deepEqual(calls,candidates.map(c=>['/v3/distance','1','113.001000,23.000000|113.009000,23.000000',c.p[0].toFixed(6)+',23.000000']));
 const repeated=await post({...input,candidates:[candidates[0]],suppliers:[...suppliers.slice(0,1),{p:[113.001,23],freq:1},{p:[113.0001,23],freq:2}]});
 const one=await repeated.json();
 assert.equal(calls[2][2],'113.001000,23.000000');
 assert.equal(one.reversed,false);
 assert.deepEqual([one.rows[0].roadKm,one.rows[0].roadMin],[32,24]);
 assert.equal(usage(),3);
 const nearby=await post({...input,candidates:[candidates[0]],suppliers:[{p:[113,23],freq:2},{p:[113.0001,23],freq:1}]});
 const zero=(await nearby.json()).rows[0];
 assert.deepEqual([zero.roadKm,zero.roadMin,zero.roadCover,calls.length],[0,0,100,3]);
 assert.equal(usage(),4);
 const six={...input,candidates:[...candidates,...['片区 C','备选铺 1','备选铺 2','备选铺 3'].map((label,i)=>({label,p:[113.04+i*.01,23]}))]};
 assert.deepEqual(parseSiteCheck(JSON.stringify(six)),six);
 assert.throws(()=>parseSiteCheck(JSON.stringify({...six,candidates:[...six.candidates,{label:'第七点',p:[113.1,23]}]})),{code:400});
 const ranked=summarizeSiteCheck(six,[...matrix,matrix[0],matrix[0],matrix[0],[[1000,60],[1000,60]]]);
 assert.deepEqual([ranked.lineFirst,ranked.roadFirst,ranked.reversed,ranked.savedKm],['片区 A','备选铺 3',true,18.2]);
 assert.deepEqual(ranked.rows.map(r=>r.index),[5,1,0,2,3,4]);
 const checkSix=await post(six);
 assert.equal(checkSix.status,200);
 assert.equal((await checkSix.json()).rows.length,6);
 assert.equal(calls.length,9);assert.equal(usage(),10);
 let attempts=0;
 global.fetch=async()=>{attempts++;return Response.json({status:'1',results:[{origin_id:1,distance:100,duration:60}]})};
 const partial=await post(input);
 assert.equal(partial.status,503);assert.equal((await partial.json()).rows,undefined);
 assert.equal(attempts,1);assert.equal(usage(),12);
 global.fetch=async()=>{attempts++;throw Error('offline')};
 assert.equal((await post(input)).status,503);assert.equal(attempts,2);
 global.fetch=async()=>Response.json({status:'1',results:[{origin_id:1,distance:300,duration:120},{origin_id:2,distance:0,duration:0}]});
 assert.equal((await post(input)).status,503);
 global.fetch=async()=>Response.json({status:'0',infocode:'10003'});
 assert.equal((await post(input)).status,429);
 const route={mode:'bicycling',from:[113,23],to:[113.01,23]};
 global.fetch=async url=>{
  assert.equal(new URL(url).pathname,'/v5/direction/bicycling');
  return Response.json({status:'1',route:{paths:[{distance:'1600',cost:{duration:'501'}}]}})
 };
 assert.deepEqual(await (await post(route,origin,'route')).json(),{metres:1600,seconds:501});
 assert.equal((await post({...route,mode:'flight'},origin,'route')).status,400);
 global.fetch=async()=>Response.json({status:'1',route:{paths:[]}});
 assert.equal((await post(route,origin,'route')).status,503);
 env.DB.prepare("UPDATE trip_usage SET used=2000 WHERE bucket LIKE 'total:%'").run();
 assert.equal((await post(input)).status,429);
 console.log('Passed: site distance matrix, weighted round trips, ranking reversal, all goals, deduplication, validation, quota, incomplete roads and pickup routing.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const env={DB:database(),AMAP_WEB_KEY:'t'.repeat(32)},origin='https://test.example';
 const home=await worker.fetch(new Request(origin),env);
 const html=await home.text();
 assert.match(html,/<img src="hero-p1\.jpg"/);
 assert.doesNotMatch(html,/⌄/);
 assert.equal(html.match(/class="downIcon" aria-hidden="true"/g)?.length,4);
 const hero=await worker.fetch(new Request(origin+'/hero-p1.jpg'),env);
 assert.equal(hero.status,200);
 assert.equal(hero.headers.get('Content-Type'),'image/jpeg');
 assert.deepEqual(Buffer.from(await hero.arrayBuffer()),readFileSync(new URL('./public/hero-p1.jpg',import.meta.url)));
 function actor(){
  let cookie='';
  return async(path,params,expected=200)=>{
   const r=await worker.fetch(new Request(origin+'/hall/'+path,{method:params?'POST':'GET',headers:{'Content-Type':'application/json',cookie,origin},body:params?JSON.stringify(params):undefined}),env);
   if(r.headers.get('Set-Cookie'))cookie=r.headers.get('Set-Cookie').split(';')[0];
   const result=await r.json();assert.equal(r.status,expected,JSON.stringify(result).slice(0,120));return result
  }
 }
 const m=60000,cutoff=Math.ceil(Date.now()/m)*m+10*m;
 const spot=x=>({name:'公共点'+x,p:[113+x*.001,23]});
 const order=(a,b,dt)=>({item:'五金',unit:'盒',qty:5,size:[20,18,15],due:cutoff+dt*m,pickup:spot(a),drop:spot(b)});
 const A=actor(),B=actor(),C=actor();for(const actor of [A,B,C])await actor('list');
 const original=global.fetch;
 const mapRequest=(name,body,from=origin)=>worker.fetch(new Request(origin+'/maps/'+name,{
  method:'POST',headers:{origin:from,'Content-Type':'text/plain'},body
 }),env);
 let calls=0;
 global.fetch=async input=>{
  calls++;
  const url=new URL(input);
  if(url.pathname==='/v3/place/text'){
   assert.equal(url.searchParams.get('keywords'),'广州图书馆');
   return Response.json({status:'1',pois:[
    {name:'图书馆',cityname:'广州市',adname:'天河区',address:'示例路 1 号',location:'113.32,23.12'},
    {name:'图书馆分馆',cityname:'广州市',adname:'越秀区',address:[],location:'113.26,23.13'},
    {name:'无坐标',location:''}
   ]})
  }
  assert.equal(url.pathname,'/v3/assistant/coordinate/convert');
  assert.equal(url.searchParams.get('coordsys'),'gps');
  assert.equal(url.searchParams.get('locations'),'113.324200,23.139700');
  return Response.json({status:'1',locations:'113.3298768,23.1365432'})
 };
 const places=await mapRequest('places',JSON.stringify({query:'广州图书馆'}));
 assert.equal(places.status,200);
 assert.deepEqual((await places.json()).items,[
  {name:'图书馆',p:[113.32,23.12],area:'广州市 · 天河区 · 示例路 1 号'},
  {name:'图书馆分馆',p:[113.26,23.13],area:'广州市 · 越秀区'}
 ]);
 const gps='113.324200,23.139700';
 const converted=await mapRequest('locate',gps,'null');
 assert.equal(converted.status,200);
 assert.equal(converted.headers.get('Access-Control-Allow-Origin'),'null');
 assert.deepEqual(await converted.json(),{p:[113.329877,23.136543]});
 assert.equal((await mapRequest('locate',gps,'https://other.example')).status,403);
 assert.equal((await mapRequest('locate','23.139700,113.324200')).status,400);
 assert.equal((await mapRequest('places','{"query":"广"}')).status,400);
 assert.equal(calls,2);
 console.log('Passed: JPEG hero, aligned icon markup, place candidates, GPS conversion, invalid location and origin.');
 await testSite(origin,env.AMAP_WEB_KEY);
 global.fetch=async s=>{
  const u=new URL(s);const val=v=>+v.split(',')[0];
  const dest=val(u.searchParams.get('destination'));
  return Response.json({status:'1',results:u.searchParams.get('origins').split('|').map((v,i)=>{
   const d=Math.round(Math.abs(val(v)-dest)*1000);
   return {origin_id:i+1,duration:d*60,distance:d*100}
  })})
 };
 // Compare the exact scheduler with independent enumeration, including
 // asymmetric road lengths, tight deadlines and faster but longer alternatives.
 const appSource=readFileSync(new URL('./public/app.js',import.meta.url),'utf8');
 assert.doesNotMatch(appSource+html,/\/api\/|localhost|127\.0\.0\.1|caseReport|天河案例/);
 for(const phrase of ['用高德路网复核候选片区','/maps/site-check','/maps/route','生成千舆选址诊断提示词','生成千舆阻隔与替代寻源提示词','【专项诊断 · ','登记刚查到的商家','清除专项提示词']){
  assert((appSource+html).includes(phrase),'公开版缺少 '+phrase)
 }
 for(const fn of ['rememberCenter','chooseLocation','placeCandidates','locateDevice']){
  assert(appSource.includes('function '+fn+'('),'公开版缺少位置处理函数 '+fn)
 }
 assert.match(appSource,/'海鲜与水产'/);
 assert.match(appSource,/'水产档口'/);
 assert.match(appSource,/'海鲜餐厅'/);
 assert.match(appSource,/'海鲜冻品店'/);
 const sceneSource=appSource.split('// BEGIN SCENE HELPERS')[1].split('// END SCENE HELPERS')[0];
 const {columnHeight,sceneMode,sceneArc}=Function(sceneSource+'\nreturn {columnHeight,sceneMode,sceneArc}')();
 assert.equal(sceneMode(null,true),'3D');assert.equal(sceneMode('2D',true),'2D');
 assert.equal(sceneMode('3D',false),'2D');assert.equal(sceneMode('3D',true),'3D');
 assert.equal(columnHeight(4,false),0);assert.equal(columnHeight(0,true),0);
 const heights=[1,2,4,7,10,99,999].map(x=>columnHeight(x,true));
 assert(heights.every((v,i)=>v>=24&&v<=140&&(!i||v>heights[i-1])));
 assert.equal(columnHeight(999,true),columnHeight(1e7,true));
 assert.match(sceneArc(21,33,80,91),/^M21 33Q.* 80 91$/);
 assert.notEqual(sceneArc(21,33,80,91),sceneArc(21,33,81,95));
 assert.doesNotMatch(html,/src="site-scene.js"/);
 for(const id of ['network','cityMap','flatMap','sceneKey','decision','quickReview'])assert(html.includes('id="'+id+'"'));
 assert(appSource.includes('function createSiteScene()'));
 console.log('Passed: desktop scene bundle, 2D/3D preferences and fallback, log-scale columns, active state and arc destinations.');
 const siteHelpers=appSource.split('// BEGIN SITE HELPERS')[1].split('// END SITE HELPERS')[0];
 const {formatAreaName,monthlySupply,linkStyle}=Function(siteHelpers+'\nreturn {formatAreaName,monthlySupply,linkStyle}')();
 assert.equal(formatAreaName({addressComponent:{businessAreas:[{name:'天河北'}],township:'林和街道'}}),'天河北 · 林和一带');
 assert.equal(formatAreaName({businessAreas:[{name:'林和'}],township:'林和街道'}),'林和一带');
 assert.equal(formatAreaName({addressComponent:{township:'林和街道',streetNumber:{street:'林和西路'}}}),'林和西路附近');
 assert.equal(formatAreaName({district:'天河区',township:'林和街道'}),'天河区 · 林和一带');
 assert.equal(formatAreaName({addressComponent:{streetNumber:[],businessAreas:[]}}),'');
 assert.equal(formatAreaName(null),'');
 assert.equal(monthlySupply({lineKm:100,rate:2.5}),1407.25);
 assert.equal(monthlySupply({lineKm:100,roadKm:120,rate:2.5}),1299);
 assert.equal(monthlySupply({lineKm:100,roadKm:0,rate:3}),0);
 assert.equal(monthlySupply({lineKm:1,rate:null}),null);
 assert.equal(monthlySupply({lineKm:10,roadKm:20,rate:2.5,manualSupply:true,supply:777}),777);
 assert.equal(monthlySupply({lineKm:10,roadKm:20,rate:2.5,manualSupply:true,supply:0}),0);
 assert.deepEqual(linkStyle(7,7),{width:6,opacity:.88,dashed:false});
 assert.equal(linkStyle(3,5).dashed,false);assert.equal(linkStyle(1,1).dashed,true);
 assert.equal(linkStyle(1,3).width,3);
 for(const id of ['siteWeights','weightList','addShopSite','rentChoices','kmCost','roadToRent'])assert((appSource+html).includes('id="'+id+'"'));
 console.log('Passed: six site candidates, seven rejected, area labels, frequency line styles, road-first monthly costs and manual override.');
 const engineText=appSource.split('// BEGIN TRIP ENGINE')[1].split('// END TRIP ENGINE')[0];
 const scheduler=Function(engineText+'\nreturn tripEngine()')();
 const {cargo,volumeText}=scheduler;
 const batch=(size,qty=12)=>({size,qty});
 const one=size=>cargo({members:[batch(size)]});
 const tiny=one([10,20,25]),regular=one([90,60,80]);
 assert.equal(tiny.totalM3,.005);
 assert.equal(volumeText(tiny.peakM3),'0.005 m³');
 assert.equal(volumeText(.01),'0.01 m³');
 assert.equal(volumeText(.015),'0.02 m³');
 assert.equal(regular.totalM3,.432);
 assert.equal(regular.maxEdgeCm,90);
 assert.equal(volumeText(regular.batches[0].m3),'0.43 m³');
 assert.equal(cargo({members:[batch([90,60,80],900)]}).totalM3,regular.totalM3);
 const members=[batch([100,100,90]),batch([20,150,200]),batch([100,100,100])];
 const draft=cargo({members});
 assert.equal(draft.totalM3,2.5);
 assert.equal(draft.peakM3,draft.totalM3);
 assert.equal(cargo({members,route:{nodes:[]}}).peakM3,draft.totalM3);
 assert.deepEqual(draft.batches.map(b=>b.edgeLabel),['','超长件','']);
 assert.equal(draft.maxEdgeCm,200);
 assert.equal(draft.edgeLabel,'超长件');
 // 同一地点的取送也要按原顺序逐次计入。先卸 0.9 再装 1.0，峰值为 0.6 + 1.0。
 const nodes=[[0,true],[1,true],[0,false],[2,true],[1,false],[2,false]].map(([i,load])=>({i,load,p:[113,23]}));
 const planned=cargo({members,route:{nodes}});
 assert.equal(planned.totalM3,2.5);
 assert.equal(planned.peakM3,1.6);
 assert(planned.peakM3<planned.totalM3);
 assert.match(planned.volumeHint,/常规微面/);
 const staggered=cargo({members:[members[0],members[1],members[0]],route:{nodes}});
 assert.equal(staggered.totalM3,2.4);
 assert.equal(staggered.peakM3,1.5);
 assert.equal(staggered.volumeHint,'');
 for(const [edge,expected] of [[149.99,''],[150,'偏长件'],[199.99,'偏长件'],[200,'超长件']]){
  const info=one([5,edge,10]);
  assert.equal(info.edgeLabel,expected);
  assert.equal(info.batches[0].maxEdgeCm,edge)
 }
 assert.equal(one([150,100,100]).volumeHint,'');
 assert.match(one([150.001,100,100]).volumeHint,/中面/);
 assert.match(one([200,150,150]).volumeHint,/中面/);
 assert.match(one([200.001,150,150]).volumeHint,/轻卡/);
 const decimal=cargo({members:[10,10,10,110,10].map(h=>batch([100,100,h]))});
 assert.equal(decimal.totalM3,1.5);
 assert.equal(decimal.volumeHint,'');
 console.log('Passed: whole-batch volume, precision, peak load, same-stop unloading, length and vehicle thresholds.');
 function brute(t,matrix,path=[],time=t.cutoff,dist=0){
  if(path.length===matrix.length)return dist;
  let shortest=Infinity;
  for(let i=0;i<matrix.length;i++){
   if(path.includes(i)||(i%2&&!path.includes(i-1)))continue;
   const leg=path.length?matrix[path.at(-1)][i]:[0,0];
   if(!leg)continue;
   const finish=time+(3+Math.ceil(leg[1]/60))*m;
   if(i%2&&finish>t.members[i>>1].due)continue;
   shortest=Math.min(shortest,brute(t,matrix,[...path,i],finish,dist+leg[0]))
  }
  return shortest
 }
 for(let scenario=0;scenario<60;scenario++){
  const t={cutoff,members:[order(1,4,16+scenario%30),order(2,7,25+scenario%24),order(3,5,23+scenario%28)]};
  const mat=Array.from({length:6},(_,i)=>Array.from({length:6},(_,j)=>[111+(i*14+j*83+i*j*7+scenario*43)%577,30+(i*7+j*69+scenario*13+i*j*11)%425]));
  const result=scheduler.solve(t,mat,'test');
  const expected=brute(t,mat);
  assert.equal(result.ok,Number.isFinite(expected));
  if(result.ok)assert.equal(result.route.meters,expected);
  for(let i=0;i<3;i++)assert(result.route.nodes.find(n=>n.i===i&&n.load).time<result.route.eta[i])
 }
 const simulate=async members=>{
  const preview=await worker.fetch(new Request(origin+'/maps/preview',{method:'POST',headers:{origin,'Content-Type':'text/plain'},body:JSON.stringify({cutoff,members})}),env);
  assert.equal(preview.status,200);return (await preview.json()).result
 };
 const optimized=await simulate([order(3,5,80),order(1,4,80)]);
 assert.deepEqual(optimized.route.nodes.map(s=>s.i),[1,0,1,0]);
 assert.equal(optimized.route.meters,400);
 assert.equal((await B('list')).trips.length,0);
 const sharedStops=await simulate([order(2,6,60),order(2,6,80)]);
 assert.equal(sharedStops.route.meters,400);assert.equal(sharedStops.route.eta.length,2);
 const six={cutoff,members:Array.from({length:6},(_,i)=>order(12-i,20-i,200))};
 const full=scheduler.solve(six,scheduler.approx(scheduler.stops(six)),'estimate');
 assert.equal(full.route.nodes.length,12);assert(full.ok);
 const secretEnv={...env,AMAP_JS_KEY:'browser',AMAP_SECURITY_CODE:'private'};
 const config=await worker.fetch(new Request(origin+'/maps/config'),secretEnv);
 assert.deepEqual(await config.json(),{amapEnabled:true,amapJsKey:'browser'});
 const deny=await worker.fetch(new Request(origin+'/_AMapService/v3/distance?key=browser'),secretEnv);
 assert.equal(deny.status,403);
 const savedMapFetch=global.fetch;
 async function proxied(text,path='geocode/regeo',type='application/json'){
  global.fetch=async()=>new Response(text,{headers:{'Content-Type':type}});
  return worker.fetch(new Request(origin+'/_AMapService/v3/'+path+'?key=browser&callback=geo_123'),secretEnv)
 }
 try{
  const payload='geo_123({"regeocodes":[]});';
  const response=await proxied(payload);
  assert.match(response.headers.get('Content-Type'),/^application\/javascript/);
  assert.equal(await response.text(),payload);
  assert.match((await proxied(payload,'log/init','application/octet-stream')).headers.get('Content-Type'),/^application\/javascript/);
  for(const other of ['{"status":"1"}','other_123({"status":"1"})','geo_123(notJSON)','geo_123({"status":"1"});extra()']){
   assert.equal((await proxied(other)).headers.get('Content-Type'),'application/json')
  }
  assert.equal((await proxied(payload,'place/text')).headers.get('Content-Type'),'application/json');
  assert.equal((await proxied('geo_123({"code":"private"})')).status,502);
  console.log('Passed: AMap reverse geocoding callback type, plain JSON, callback matching, allowed routes and server key isolation.')
 }finally{global.fetch=savedMapFetch}
 console.log('Passed: 60 exhaustive comparisons, arbitrary start, shared stops, 6 shipments, preview only, JS configuration.');
 const create=await A('quote',{order:order(1,4,11),cutoff});assert(create.result.ok);
 assert.equal((await B('list')).trips.length,0);
 await B('commit',{id:create.token},409);
 const trip=(await A('commit',{id:create.token})).trip;
 await A('commit',{id:create.token},409);
 assert.equal((await B('list')).trips[0].mine,-1);
 assert.equal((await A('list')).trips[0].mine,0);
 const join={id:trip.id,version:1,order:order(2,7,10)};
 await A('quote',join,409);
 const bad=await B('quote',join);assert.equal(bad.result.ok,false);assert(!bad.token);
 assert.deepEqual((await A('list')).trips[0],trip);
 const ownerLate=await B('quote',{...join,order:order(2,3,11)});
 assert.equal(ownerLate.result.ok,false);assert(!ownerLate.token);
 assert(ownerLate.result.route.eta[0]>trip.members[0].due);
 assert(ownerLate.result.route.eta[1]<=ownerLate.result.members[1].due);
 assert.deepEqual((await A('list')).trips[0],trip);
 const ok={...join,order:order(2,7,30)};
 const b=await B('quote',ok),c=await C('quote',ok);
 assert(b.result.ok&&c.result.ok);
 assert.deepEqual(b.result.route.nodes.map(s=>[s.i,s.load]),[[0,true],[0,false],[1,true],[1,false]]);
 const saved=(await C('commit',{id:c.token})).trip;
 assert.equal(saved.members.length,2);assert.equal(saved.version,2);
 const savedCargo=cargo(saved);
 assert.equal(savedCargo.peakM3,.0054);
 assert.equal(savedCargo.totalM3,.0108);
 assert.deepEqual(cargo((await B('list')).trips[0]),savedCargo);
 await B('commit',{id:b.token},409);
 assert.equal((await B('list')).trips[0].version,2);
 await A('cancel',{id:trip.id},409);
 await B('quote',{order:order(1,7,45),cutoff:Date.now()-1},400);
 const exact=await B('quote',{order:order(1,4,9),cutoff});assert(exact.result.ok);
 const late=await B('quote',{order:order(1,4,8),cutoff});assert(!late.result.ok);
 await B('quote',{order:{...order(1,4,11),qty:0},cutoff},400);
 const single=(await B('commit',{id:exact.token})).trip;
 await A('cancel',{id:single.id},409);await B('cancel',{id:single.id});
 global.fetch=async()=>{throw Error('offline')};
 await C('quote',{order:order(1,4,11),cutoff},503);
 assert.equal((await B('list')).trips.length,1);
 const backup=await B('quote',{order:order(1,4,45),cutoff,estimate:true});
 assert.equal(backup.result.route.source,'距离估算');
 await B('quote',{...ok,version:2,estimate:true},503);
 global.fetch=original;
 console.log('Passed: shared D1, all deadlines, pickup order, equal/late, ownership, concurrent edits, unavailable routing, cancellation, closed trips.');
}
