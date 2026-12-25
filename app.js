
'use strict';
const portable=location.protocol==='file:' || !['127.0.0.1','localhost'].includes(location.hostname) || location.port!=='4190';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const F=(p,n=5)=>p.map(x=>x.toFixed(n)).join(', ');
const colors={blue:'#245cc0',mint:'#007e6b',orange:'#c44c00',gray:'#607793',red:'#bc4415'};
const fields=['名称','经度','纬度','类型','物料规格','可供数量','备货分钟','每周次数','授权电话','交接点','库存确认时间'];
const first=[113.3242,23.1397], presets=[['M3×10 内六角螺丝',12],['608ZZ 轴承',2],['500ml PET 杯',200]];
const defaultPlace='广州 · 天河体育中心附近';
let originName='';
let rows,origin,site=false,pick,selected=0,ranks=[],points=[],geo=null,online=false,amap=null,amapOverlays=[],lastFit='',keyCounter=0,toastTimer;
function toast(t){clearTimeout(toastTimer);$('notice').textContent=t;toastTimer=setTimeout(()=>$('notice').textContent='',3500)}
function dialog(t,html){$('dlgTitle').textContent=t;$('dlg').innerHTML=html;if(!$('modal').open)$('modal').showModal()}
$('close').onclick=()=>$('modal').close();
function makeExamples(){
 const sample=[
 ['知行创客 · 小林',.006,.003,0,18,4,0,'赛场东侧服务台',3],
 ['恒达紧固件',-.014,.006,0,240,6,4,'五金区 A 口',8],
 ['精工五金',-.004,-.008,0,6,2,2,'商场南门',5],
 ['科创标准件',.030,-.010,0,100,5,3,'园区接待台',76],
 ['飞轮机电',-.022,-.015,1,16,5,2,'门店自提',7],
 ['小周 · 机械社',.010,-.018,1,2,6,0,'公共服务站',4],
 ['云杉包材',.021,.014,2,500,9,7,'仓库提货处',10],
 ['合盛包装',-.019,.019,2,1200,7,4,'档口自提',22],
 ['启明五金',.017,-.001,3,80,4,2,'门店自提',9]
 ];
 return populateShopExamples(sample).map(([name,x,y,k,qty,prep,freq,place,age])=>({id:++keyCounter,name,p:[first[0]+x,first[1]+y],kind:freq?'商家':'个人',mat:presets[k]?.[0]||'M3×12 内六角螺丝',qty,prep,freq:freq||1,active:!!freq,place,stamp:Date.now()-age*60000,demo:true,phone:''}));
}
function reset(){
 clearSnapshot();notes.clear();demoByShop.clear();rows=makeExamples();$('scopeOnly').checked=!!profile;
 origin=first.slice();originName='';pick=null;clearSite();selected=0;lastFit='';$('goal').value='avg';$('rad').value=2;$('speed').value=12;$('deadline').value=profile?30:20;setCase(0);table();switchMode(false)
}
function setCase(i){$('q').value=presets[i][0];$('qty').value=presets[i][1];$('kind').value='全部';pick=null;render()}
function switchMode(v){site=v;$('find').hidden=v;$('lookup').hidden=v;$('site').hidden=!v;$('findTab').setAttribute('aria-pressed',!v);$('siteTab').setAttribute('aria-pressed',v);render()}

document.querySelectorAll('[data-case]').forEach(b=>b.onclick=()=>setCase(+b.dataset.case));
$('reset').onclick=()=>{if((rows.every(s=>s.demo)&&!shortlist.length)||confirm('恢复示例将清除本页的货源、备选铺位和试算金额，继续吗？')){reset();openView(current)}};

for(const id of ['q','qty','deadline','speed','kind','goal','rad'])$(id).oninput=()=>{pick=null;selected=0;siteShift=null;render()};
const dx=lat=>111.32*Math.cos(lat*Math.PI/180);
const dist=(a,b)=>Math.hypot((a[0]-b[0])*dx((a[1]+b[1])/2),(a[1]-b[1])*111.2);
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[＊×✕*]/g,'x').replace(/\s/g,'');
function find(){
 const q=norm($('q').value),qty=+$('qty').value,speed=+$('speed').value,deadline=+$('deadline').value,kind=$('kind').value;
 if(!q||!$('qty').value||!$('qty').validity.valid)return [];
 return rows.filter(s=>matches(s.mat,q)&&(kind==='全部'||s.kind===kind)).map(s=>{
  const d=dist(origin,s.p),eta=Math.ceil(Math.max(d*1.3/speed*60,s.prep||0)+2),age=s.stamp===null?null:Math.max(0,Math.floor((Date.now()-s.stamp)/60000));
  const note=inquiry(s);
  const reason=note?.state==='无货'?'卖家无货':note?.state==='部分有货'?'部分有货':note?.state==='已留货'&&note.until<=Date.now()?'留货已过期':s.qty!==null&&s.qty<qty?'数量不足':norm(s.mat)!==q?'核对规格':s.qty===null?'库存未知':age===null||age>30?'库存待核':s.prep===null?'备货待核':eta>deadline?'可能超时':'预计可取';
  const ok=reason==='预计可取',level=ok?0:['数量不足','可能超时','卖家无货','部分有货'].includes(reason)?2:1;
  return {...s,d,eta,age,reason,ok,level}
 }).sort((a,b)=>a.level-b.level||a.eta-b.eta||a.d-b.d)
}
function box(ps){
 const xs=ps.map(p=>p[0]),ys=ps.map(p=>p[1]);
 const a=Math.min(...xs),b=Math.max(...xs),c=Math.min(...ys),d=Math.max(...ys);
 return {a,b,c,d,mid:[(a+b)/2,(c+d)/2]}
}
// BEGIN SITE HELPERS
function formatAreaName(regeocode){
 const part=regeocode?.addressComponent||regeocode||{};
 const clean=v=>typeof v==='string'?v.trim():'';
 const business=clean((part.businessAreas||regeocode?.businessAreas)?.[0]?.name);
 const town=clean(part.township).replace(/街道$/,'');
 if(business)return business+(town&&!business.includes(town)?' · '+town:'')+'一带';
 const street=clean(part.streetNumber?.street)||clean(part.street);
 if(street)return street+'附近';
 const area=[clean(part.district),town].filter(Boolean).join(' · ');
 return area?area+'一带':''
}
function monthlySupply({lineKm,roadKm,rate,manualSupply,supply}){
 if(manualSupply)return supply;
 const km=Number.isFinite(roadKm)?roadKm:Number.isFinite(lineKm)?lineKm*1.3:null;
 if(km===null||!Number.isFinite(rate)||rate<0)return null;
 return Math.round(km*4.33*rate*100+1e-8)/100
}
function linkStyle(freq,maxFreq){
 const high=maxFreq>1&&freq>=maxFreq*.6;
 return {width:1.5+4.5*Math.min(1,freq/Math.max(1,maxFreq)),opacity:high?.88:.55,dashed:!high}
}
// END SITE HELPERS

const shortlist=[],regeoCache=new Map(),weightChanges=new Map();
let siteShift=null,regeoSeq=0,regeoTimer,areaRequest='';
const areaKey=p=>p.map(x=>x.toFixed(4)).join(',');
const areaText=c=>online?regeoCache.get(areaKey(c.p))||'':'';
const siteName=c=>c.shop?.name&&c.shop.name!==c.label?c.label+' · '+c.shop.name:c.label;
const areaMark=c=>'<span class="areaName" data-area="'+areaKey(c.p)+'">'+esc(areaText(c))+'</span>';
const roadRow=c=>siteReview?.result?.rows.find(r=>r.label===c.label);
function updateAreaLabels(){
 scene.describe();
 for(const shop of shortlist)shop.area=areaText(shop);
 document.querySelectorAll('[data-area]').forEach(el=>el.textContent=online?regeoCache.get(el.dataset.area)||'':'');
 if(siteReview?.result&&$('siteRoad').querySelector('.roadOutcome'))$('siteRoad').querySelector('.roadOutcome').textContent=localConclusion(siteReview.result)
}
function scheduleAreas(){
 const pending=new Map();
 if(current==='site'&&online&&window.AMap){
  for(const {p} of ranks)if(!regeoCache.has(areaKey(p)))pending.set(areaKey(p),p)
 }
 const key=[...pending.keys()].join('|');
 if(key&&key===areaRequest)return;
 const seq=++regeoSeq;
 clearTimeout(regeoTimer);areaRequest=key;
 if(!key)return;
 regeoTimer=setTimeout(()=>{
  const done=()=>{if(seq===regeoSeq)areaRequest=''};
  const timeout=setTimeout(()=>{if(seq===regeoSeq){done();regeoSeq++}},12000);
  function finish(status,data){
   clearTimeout(timeout);
   if(seq!==regeoSeq)return;
   done();
   const results=data?.regeocodes||(data?.regeocode?[data.regeocode]:[]);
   if(status!=='complete'||!Array.isArray(results)||results.length!==pending.size)return;
   [...pending.keys()].forEach((k,i)=>{
    const name=formatAreaName(results[i]);
    if(name)regeoCache.set(k,name)
   });
   updateAreaLabels()
  }
  try{
   AMap.plugin('AMap.Geocoder',()=>{
    if(seq!==regeoSeq)return;
    try{
     const coords=[...pending.values()].map(p=>new AMap.LngLat(...p));
     new AMap.Geocoder({extensions:'all'}).getAddress(coords.length===1?coords[0]:coords,finish)
    }catch{finish('error')}
   })
  }catch{finish('error')}
 },350)
}

function renderWeights(){
 const visible=rows.filter(s=>(s.kind==='商家'||s.active)&&(!filterSite()||inSector(s)));
 const active=visible.filter(s=>s.active),list=$('weightList');
 $('weightTotal').textContent=active.length+' 家供应商 · '+active.reduce((n,s)=>n+s.freq,0)+' 次/周';
 $('resetWeights').disabled=!weightChanges.size;
 const key=visible.map(s=>s.id+'-'+(s.version||0)).join(',');
 if(list.dataset.key!==key){
  const scroll=list.scrollTop;
  list.dataset.key=key;
  list.innerHTML=visible.map(s=>{
   const name=esc(s.name);
   return '<div class="weightRow" data-seller="'+s.id+'"><label class="check" title="'+name+'"><input type="checkbox" aria-label="'+name+'参与选址"><span><b>'+name+'</b><small>'+esc(s.mat||'未填物料')+'</small></span></label>'+
    '<div class="stepper"><button data-step="-1" aria-label="'+name+'减少每周次数">−</button><input type="number" min="1" max="999" step="1" placeholder="待填" aria-label="'+name+'每周次数"><button data-step="1" aria-label="'+name+'增加每周次数">＋</button></div><small class="stepUnit">次/周</small></div>'
  }).join('')||'<p class="hint">当前范围内没有商家或已勾选的个人供货点。</p>';
  list.scrollTop=scroll
 }
 scene.weights();
 visible.forEach((s,i)=>{
  const row=list.children[i],input=row.querySelector('[type=number]');
  row.querySelector('[type=checkbox]').checked=s.active;
  if(document.activeElement!==input)input.value=s.freq||'';
  row.querySelector('[data-step="-1"]').disabled=s.freq<=1;
  row.querySelector('[data-step="1"]').disabled=s.freq>=999
 })
}
function changeWeight(control){
 const row=control.closest('[data-seller]'),s=rows.find(s=>s.id===+row.dataset.seller);
 if(!s)return;
 const input=row.querySelector('[type=number]'),toggle=control.type==='checkbox';
 if(toggle&&control.checked&&!s.freq){
  control.checked=false;input.focus();toast('请先填写每周次数，再勾选参与选址');return
 }
 const value=toggle?s.freq:control.dataset.step?s.freq+Number(control.dataset.step):Number(input.value);
 if(!toggle&&(!Number.isInteger(value)||value<1||value>999)){
  input.value=s.freq||'';toast('每周次数请填写 1 至 999 的整数');return
 }
 if(!toggle&&s.freq===value)return;
 if(!weightChanges.has(s.id))weightChanges.set(s.id,{freq:s.freq,active:s.active});
 const from=ranks[0]?.p;
 if(toggle)s.active=control.checked;else s.freq=value;
 const before=weightChanges.get(s.id);
 if(s.freq===before.freq&&s.active===before.active)weightChanges.delete(s.id);
 const reason='「'+s.name+'」'+(toggle?s.active?'参与选址':'取消参与':'调至 '+value+' 次/周');
 selected=0;focusSupplier=null;table();render({from,reason})
}
let typingWeight;
$('weightList').oninput=e=>{
 clearTimeout(typingWeight);
 const input=e.target;
 if(input.type==='number'&&input.value&&input.validity.valid){
  if(!scene.enabled())changeWeight(input);
  else typingWeight=setTimeout(()=>{if(input.isConnected&&current==='site')changeWeight(input)},180)
 }
};
$('weightList').onchange=e=>{clearTimeout(typingWeight);changeWeight(e.target)};
$('weightList').onclick=e=>{const b=e.target.closest('[data-step]');if(b)changeWeight(b)};
$('resetWeights').onclick=()=>{
 for(const s of rows)if(weightChanges.has(s.id))Object.assign(s,weightChanges.get(s.id));
 weightChanges.clear();siteShift=null;selected=0;table();render()
};
function showSiteInfo(change){
 if(change){
  const to=ranks[0]?.p,moveKm=change.from&&to?dist(change.from,to):0;
  siteShift=moveKm>=.08?{...change,to,moveKm,dir:bearing(change.from,to).replace(/侧$/,'')}:null
 }
 const shift=siteShift;
 $('siteInfo').textContent=shift?shift.reason+'后，首选片区 A 向'+shift.dir+'偏移 '+(shift.moveKm<1?Math.round(shift.moveKm*1000)+' 米':shift.moveKm.toFixed(2)+' 公里')+'。':'比较 1,369 个网格中心。覆盖率按半径内的补货次数计算。';
 $('siteInfo').classList.toggle('shiftNotice',!!shift);
 if(change)scene.weightFeedback();
 $('shopCount').textContent=shortlist.length+' / 3 个备选铺位';
 $('addShopSite').textContent='＋ 添加备选铺位'+(shortlist.length?'  ('+shortlist.length+'/3)':'');
 renderWeights()
}

function canAddShop(){
 if(shortlist.length<3)return true;
 toast('最多同时对比 3 个备选铺位，可移除其中一个或编辑现有铺位。');return false
}
function saveShop(p,name='',rent=''){
 if(!canAddShop())return;
 const id=[1,2,3].find(id=>!shortlist.some(s=>s.id===id));
 const shop={id,name:name||'备选铺 '+id,p:p.slice(),rent,area:areaText({p})};
 shortlist.push(shop);
 siteShift=null;selected=shortlist.length+2;lastFit='';focusSupplier=null;render()
}
$('addShopSite').onclick=()=>{if(canAddShop())chooseLocation(false,false,true)};
function shopForm(shop){
 return '<form class="stack" id="siteShopForm">'+(!shop?'<p class="hint" id="chosenShop" role="status">请先选择地点或确认坐标。</p>':'')+
  '<div class="cols"><label>铺位简称<input id="siteShopName" maxlength="32" placeholder="如 石牌东 45㎡" value="'+esc(shop?.name||'')+'"></label>'+
  '<label>月租金（元，可选）<input id="siteShopRent" type="number" min="0" max="10000000" step="0.01" placeholder="待核实" value="'+esc(shop?.rent||'')+'"></label></div>'+
  '<button class="primary" id="saveSiteShop" '+(shop?'':'disabled')+'>'+(shop?'保存修改':'添加到备选铺位')+'</button></form>'
}
function editShop(shop){
 dialog('修改名称 / 租金',shopForm(shop));
 $('siteShopForm').onsubmit=e=>{
  e.preventDefault();shop.name=$('siteShopName').value.trim()||'备选铺 '+shop.id;shop.rent=$('siteShopRent').value;
  $('modal').close();render()
 }
}
function removeShop(shop){
 if(!confirm('移除“'+shop.name+'”及其对比金额？'))return;
 shortlist.splice(shortlist.indexOf(shop),1);
 rentSelection=rentSelection.filter(label=>label!=='备选铺 '+shop.id);
 selected=0;siteShift=null;lastFit='';render()
}
function bindShopActions(){
 $('detail').querySelectorAll('[data-shop-edit],[data-shop-remove]').forEach(button=>button.onclick=()=>{
  const shop=shortlist.find(s=>s.id===Number(button.dataset.shopEdit||button.dataset.shopRemove));
  if(shop)(button.dataset.shopEdit?editShop:removeShop)(shop)
 })
}
function shopActions(shop){
 return '<button data-shop-edit="'+shop.id+'">修改名称 / 租金</button><button data-shop-remove="'+shop.id+'">移除该铺位</button>'
}
function siteItem(c,i,siteSupplierCount){
 const road=roadRow(c),first=road?.roadRank===1;
 const badge=road?'<span class="tag '+(first?'good':'')+'">'+(first&&siteReview.result.reversed?'路网反超 · 第 1':'路网第 '+road.roadRank)+'</span>':'';
 return '<button class="item siteItem" aria-pressed="'+(selected===i)+'" data-choice="'+i+'"><span class="rank'+(c.shop?' shopRank':'')+'">'+(c.shop?'铺'+c.shop.id:'ABC'[i])+'</span>'+
  '<span class="grow"><span class="flex between"><strong>'+esc(c.shop?.name||c.label)+'</strong>'+badge+'</span>'+areaMark(c)+
  '<small>直线周往返 '+c.km.toFixed(1)+' km · 最远 '+c.far.toFixed(2)+' km · 覆盖 '+c.cover+'%</small>'+
  (road?'<small class="roadMetric">高德路网 '+road.roadKm.toFixed(1)+' km / '+road.roadMin+' 分钟'+(siteSupplierCount>25?' · 仅前 25 点':'')+'</small>':'')+
  '<small class="siteCoords">'+F(c.p,4)+'</small></span></button>'
}
function siteDetails(r){
 const cur=rows.filter(siteRow).reduce((v,s)=>v+2*s.freq*dist(s.p,origin),0),diff=cur-r.km;
 const shop=r.shop;
 return '<div class="detailhead"><div><h2>'+esc(siteName(r))+areaMark(r)+'</h2><small>高德坐标 '+F(r.p,5)+(shop?'<span id="detailRent">'+(shop.rent!==''?' · 月租 '+money(+shop.rent):'')+'</span>':'')+'</small></div>'+
  '<div class="flex"><button data-locate>定位到片区</button>'+marker(r.p,r.label,shop?'高德看铺导航':'高德看铺')+'</div></div>'+
  (shop?'<div class="flex shopEdit">'+shopActions(shop)+'</div>':'')+
  '<div class="subgrid">'+[[r.km.toFixed(1)+' km','每周往返直线总长'],[r.far.toFixed(2)+' km','距最远供货点'],[r.cover+'%','半径内补货占比']].map(([n,t])=>'<div><div class="big">'+n+'</div><small>'+t+'</small></div>').join('')+'</div>'+
  '<p class="hint">与出发点相比，每周直线往返'+(diff>=0?'少':'多')+Math.abs(diff).toFixed(1)+' 公里。圆圈仅示意考察范围，地名取自附近区域，实际铺位需到场核实。</p>'
}

function plan(){
 const list=rows.filter(siteRow),rad=+$('rad').value,goal=$('goal').value;
 if(list.length<2)return [];
 const {a,b,c,d,mid}=box(list.map(s=>s.p)),x=dx(mid[1]),span=Math.max((b-a)*x,(d-c)*111.2);
 if(span<.02||span>180)return [];
 const freq=list.reduce((n,s)=>n+s.freq,0);
 function score(p){
  let sum=0,far=0,covered=0;
  for(const s of list){const k=dist(p,s.p);sum+=k*s.freq;far=Math.max(far,k);if(k<=rad)covered+=s.freq}
  return {p,km:sum*2,far,cover:Math.round(covered/freq*100),cost:goal==='avg'?sum/freq:goal==='cover'?-covered:far}
 }
 const cells=[];
 const step=span/36;
 for(let i=-18;i<=18;i++)for(let j=-18;j<=18;j++){
  const p=[mid[0]+step*i/x,mid[1]+step*j/111.2];cells.push(score(p))
 }
 cells.sort((a,b)=>a.cost-b.cost||b.cover-a.cover||a.km-b.km);
 const best=[];
 for(const c of cells){
  if(best.every(t=>dist(c.p,t.p)>=span*.17))best.push({...c,label:'片区 '+'ABC'[best.length],radius:span*.076});
  if(best.length===3)break
 }
 for(const shop of shortlist)best.push({...score(shop.p),label:'备选铺 '+shop.id,shop,radius:span*.05});
 return best
}

function render(change){
 invalidateReview(!!change);syncHome();scopeText();
 const demo=rows.length&&rows.every(s=>s.demo),active=rows.filter(siteRow).length;
 $('source').className='tag '+(demo?'warm':'good');$('source').textContent=(demo?'天河示例 · 虚构货源':'本次登记 · 自有数据')+' / '+rows.length+' 条';
 $('heading').textContent=site?'把店开在哪一带，补货更方便？':'附近谁有这款物料？';
 $('intro').textContent=site?'对比每周往返、最远距离和补货覆盖率，再到候选片区看铺。':'核对规格、数量和取货时间，再联系卖家。';
 $('mapNote').textContent=noteText();
 $('mapTitle').textContent=site?'建议考察片区':'供货点与交接位置';
 $('loc').textContent='出发点 '+(originName?originName+' · ':'')+F(origin,4);
 $('radText').textContent=$('rad').value+' km';
 $('legend').innerHTML=(site?[[colors.blue,'合作点'],['#3b52b8','备选铺位'],[colors.orange,'所选区域'],[colors.mint,'其他候选'],[colors.gray,'未参与']]:[[colors.blue,'出发点'],[colors.mint,'预计可取'],[colors.orange,'待核或不符'],[colors.gray,'其他货源']]).map(([c,t])=>'<span><i style="background:'+c+'"></i>'+t+'</span>').join('');
 if(site)$('legend').insertAdjacentHTML('beforeend','<span class="weightKey">线粗 = 每周补货频次</span>');
 $('resultTitle').textContent=site?'区域建议':'匹配结果';
 let out='',detail='',hits;
 if(!site){
  hits=find();const r=hits.find(x=>x.id===pick)||hits[0];pick=r?.id;
  $('count').textContent=hits.length+' 条线索 · '+hits.filter(x=>x.ok).length+' 条预计可取';
  points=rows.map((s,i)=>{const h=hits.findIndex(y=>y.id===s.id);return{...s,tag:h<0?'':String(h+1),color:h<0?colors.gray:hits[h].ok?colors.mint:colors.orange,on:s.id===pick}});
  hits.forEach((s,i)=>{
   out+='<button class="item" data-id="'+s.id+'" aria-pressed="'+(r.id===s.id)+'"><span class="rank">'+(i+1)+'</span><span class="grow"><span class="flex between"><strong>'+esc(s.name)+'</strong><span class="num">'+(s.prep===null?'待询时间':'约 '+s.eta+' 分钟')+'</span></span><small>'+esc(s.mat)+' · '+s.kind+'</small><small class="flex between">'+s.d.toFixed(2)+' km · '+(s.qty===null?'库存未知':'可供 '+s.qty)+' <span class="tag '+(s.ok?'good':'warm')+'">'+s.reason+'</span></small></span></button>'
  });
  if(r){
   const age=r.age===null?'未填确认时间':r.age>1440?'超过一天未确认':r.age+' 分钟前确认';
   detail='<div class="detailhead"><h2>'+esc(r.name)+' · '+r.kind+'</h2><span class="tag '+(r.ok?'good':'warm')+'">'+r.reason+'</span></div><p>'+esc(r.mat)+'　'+(r.qty===null?'库存未知':'可供 '+r.qty)+'</p><p class="hint">'+esc(r.place||'交接点待确认')+' · '+age+' · '+(r.prep===null?'备货时间待核实':'备货 '+r.prep+' 分钟')+'</p><div class="flex">'+(r.phone?'<a class="btn primary" href="tel:'+r.phone+'">拨打授权电话</a>':'')+'<button id="ask" class="'+(!r.phone?'primary':'')+'">生成询货消息</button><button data-locate>定位到地图</button></div><p class="hint">'+(r.demo?'示例不含真实电话，可预览询货流程。':r.phone?'请先向卖家确认规格、余量和留货时限。':'未提供授权电话，需通过已有联系渠道询货。')+'</p>'
  }else{
   out='<div class="box hint">没有匹配记录。可缩短关键词，或在下方补查高德商家。</div>';
   detail='<h2>找不到完全匹配的规格？</h2><p class="hint">先核对型号，再向可能供货的商家确认数量。未知库存不计入预计可取。</p><button id="ask" class="primary">生成通用询货消息</button>'
  }
  $('detail').innerHTML=detail;$('ask').onclick=()=>ask(r);if(r)follow(r);
 }else{
  ranks=plan();selected=Math.min(selected,Math.max(0,ranks.length-1));
  const r=ranks[selected];points=rows.map((s,i)=>({...s,tag:String(i+1),active:siteRow(s),color:siteRow(s)?colors.blue:colors.gray,on:false}));
  $('count').textContent=active+' 条参与';
  showSiteInfo(change);
  out=ranks.map((c,i)=>siteItem(c,i,active)).join('');
  if(!r){
   out='<p class="box hint">'+(filterSite()&&active<2?'本行业可用地点不足。请导入相关货源或取消上方行业筛选。':'请在货源表勾选至少两个不同地点，间距需超过 20 米，区域跨度不超过 180 公里。')+'</p>';
   detail='<h2>等待选定供应商</h2><p class="hint">建议从长期合作的仓库或提货点开始。</p>'
   for(const shop of shortlist)detail+='<div class="flex shopEdit"><strong>'+esc(shop.name)+'</strong>'+shopActions(shop)+'</div>';
  }else detail=siteDetails(r);
  $('detail').innerHTML=detail;bindShopActions();renderRent();scheduleAreas();
 }
 if(current==='registry'){$('heading').textContent='我的货源';$('intro').textContent='管理供货位置、可供数量与补货频次。未授权的地址和电话请留空。'}
 $('results').innerHTML=out;
 $('results').querySelectorAll('.item').forEach(b=>b.onclick=()=>{if(site)selected=+b.dataset.choice;else pick=+b.dataset.id;focusSupplier=site?null:pick;render();$('results').querySelector('[aria-pressed=true]')?.focus({preventScroll:true});if(innerWidth<=1020)$('detail').scrollIntoView({block:'center'})});
 showMethod(hits);draw()
}
function marker(p,name,text){return '<a class="btn" rel="noopener noreferrer" target="_blank" href="https://uri.amap.com/marker?position='+F(p,6).replace(' ','')+'&name='+encodeURIComponent(name)+'&coordinate=gaode&src=locchain">'+text+' ↗</a>'}
function touchPoint(p){
 if(!valid(p))return;
 if(site)return saveShop(p);
 origin=p;originName='';pick=null;
 render()
}
function layers(){
 const dot=site?ranks[selected]?.p:origin;
 const active=points.filter(s=>dot&&(site?s.active:s.on));
 const maxFreq=Math.max(1,...active.map(s=>s.freq));
 const links=active.map(s=>({path:[dot,s.p],freq:s.freq,maxFreq}));
 const zones=site?ranks.map((s,i)=>({...s,color:s.shop?'#3b52b8':i===selected?colors.orange:colors.mint,
  winner:siteReview?.result?.reversed&&roadRow(s)?.roadRank===1,on:i===selected})):[];
 const pins=site?[...points,...zones]:[...points,{p:origin,tag:'起',color:colors.blue,origin:true}];
 return {dot,links,zones,pins}
}
function routeStyle(link){
 return site?linkStyle(link.freq,link.maxFreq):{width:3,opacity:.74,dashed:true}
}
// 两种底图共用投影后的位移标记，缩放或拖动后与点位一同重绘。
function shiftOverlay(){
 if(!site||!siteShift)return '';
 const a=projectPoint(siteShift.from),b=projectPoint(siteShift.to);
 if(!a||!b)return '';
 const [x,y]=a,[u,v]=b;
 const angle=Math.atan2(v-y,u-x),pad=Math.min(12,Math.hypot(v-y,u-x)*.25);
 return '<g class="shiftArrow" fill="none" stroke="#576375" stroke-width="2"><defs><marker id="shiftHead" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10Z" fill="#576375" stroke="none"/></marker></defs>'+
  '<circle cx="'+x+'" cy="'+y+'" r="15" fill="#a1aabc" fill-opacity=".2" stroke-dasharray="4 4"/>'+
  '<path d="M'+x+' '+y+'L'+(u-pad*Math.cos(angle))+' '+(v-pad*Math.sin(angle))+'" stroke-dasharray="6 4" marker-end="url(#shiftHead)"/></g>'
}
function draw(){
 if($('work').hidden||$('workGrid').hidden)return;
 const {dot,links,zones,pins}=layers();
 if(online){drawLive(links,zones,pins);return}
 const w=$('plot').clientWidth,h=$('plot').clientHeight;
 if(!w||!h)return;
 const desk=scene.enabled();
 workPins=pins;pinInfo();if(!pins.length&&desk){$('graph').innerHTML='';geo=null;scene.draw();return}
 if(!pins.length){$('graph').innerHTML='';$('pinLayer').replaceChildren();geo=null;return}
 const {mid,a,b,c,d}=box(pins.map(t=>t.p)),x=dx(mid[1]);
 const scale=Math.min((w-(desk?205:86))/Math.max(.6,(b-a)*x),(h-(desk?300:82))/Math.max(.6,(d-c)*111.2));
 const xy=p=>[w/2+(p[0]-mid[0])*x*scale,h/2-(p[1]-mid[1])*111.2*scale];
 geo=(u,v)=>[mid[0]+(u-w/2)/x/scale,mid[1]-(v-h/2)/111.2/scale];
 let html='<defs><pattern id="grid" width="36" height="36" patternUnits="userSpaceOnUse"><path d="M 0 36 V0 H36" stroke="var(--grid)" fill="none" stroke-width="1.2"/></pattern></defs><rect width="100%" height="100%" fill="url(#grid)"/>';
 const len=Math.pow(10,Math.floor(Math.log10(92/scale)))*([5,2,1].find(n=>n*scale*Math.pow(10,Math.floor(Math.log10(92/scale)))<=92)||1);
 const label=(u,v,t,color='var(--sub)',size=14,anchor='middle')=>'<text x="'+u+'" y="'+v+'" font-size="'+size+'" font-weight="600" text-anchor="'+anchor+'" fill="'+color+'">'+esc(t)+'</text>';
 if(dot&&!site){
  const [u,v]=xy(dot);
  for(let i=1;i<4;i++){const l=len*i*scale;html+='<circle cx="'+u+'" cy="'+v+'" r="'+l+'" fill="#1a66cc" fill-opacity=".033" stroke="var(--grid)" stroke-dasharray="4 4"/>'}
 }
 for(const link of desk?[]:links){
  const [[x1,y1],[x2,y2]]=link.path.map(xy),style=routeStyle(link);
  html+='<path class="workLink" d="M'+x1+' '+y1+' L'+x2+' '+y2+'" stroke="'+(site?colors.orange:colors.blue)+'" stroke-width="'+style.width+'" stroke-dasharray="'+(style.dashed?'6 4':'none')+'" opacity="'+style.opacity+'"/>'
 }
 for(const z of desk?[]:zones){const [u,v]=xy(z.p);html+='<circle cx="'+u+'" cy="'+v+'" r="'+z.radius*scale+'" stroke="'+z.color+'" stroke-width="2" fill="'+z.color+'" fill-opacity="'+(z.on?.21:.08)+'"/>'}
 projectPoint=xy;if(desk)scene.draw();else layoutPins();
 html+='<path d="M17 '+(h-20)+' v5 h'+len*scale+' v-5" stroke="var(--sub)" stroke-width="2" fill="none"/>'+label(17,h-25,len>=1?len+' km':Math.round(len*1000)+' m','var(--sub)',12,'start')+label(w-22,25,'N')+'<path d="M'+(w-22)+' 29 l-5 14 5-3 5 3Z" fill="var(--sub)"/>';
 $('graph').innerHTML=html
}
function choosePoint(id){
 const s=rows.find(x=>x.id===id);if(!s)return;
 if(site){toast(s.name+' · '+(siteRow(s)?s.freq+' 次 / 周':s.active?'已被行业筛选排除':'未勾选'));return}
 if(!s.mat){toast(s.name+' · 尚未登记物料');return}
 if(!find().some(x=>x.id===id)){$('q').value=s.mat;$('kind').value='全部'}
 pick=id;render()
}
$('graph').onclick=e=>{
 if(!geo)return;
 const t=e.target.closest('[data-point],[data-zone]');if(t){if(t.dataset.point)choosePoint(+t.dataset.point);else{selected=+t.dataset.zone;render()}return}
 const rect=$('graph').getBoundingClientRect();touchPoint(geo(e.clientX-rect.left,e.clientY-rect.top))
};
new ResizeObserver(()=>{if(!rows||!['site','find'].includes(current))return;lastFit='';amap?.resize?.();draw()}).observe($('plot'));
function ask(s){
 dialog('确认现货与留货','<div class="stack"><p class="hint">确认螺纹、材质、包装单位等细节。复制后自行发送，本页不会自动联系任何人。</p><textarea aria-label="询货消息" id="msg" rows="5"></textarea><div class="flex"><button class="primary" id="copy">复制询货消息</button>'+(s?.phone?'<a href="tel:'+s.phone+'" class="btn">拨打授权电话</a>':'')+'</div><span id="copyStatus" role="status" class="hint"></span></div>');
 $('msg').value='您好，我急需「'+($('q').value.trim()||'请填物料规格')+'」，数量 '+($('qty').value||'待确认')+'，希望 '+$('deadline').value+' 分钟内到场自提（约 '+new Date(Date.now()+60000*+$('deadline').value).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})+' 前）。请问有完全相同规格的现货吗？能否确认单位、价格和最早交接时间，并帮我暂留？'+(s?.place?'可在'+s.place+'交接吗？':'');
 $('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('msg').value);$('copyStatus').textContent='已复制，尚未发送。'}catch{$('msg').select();$('copyStatus').textContent='已选中，请手动复制。'}}
}
function table(){
 $('names').innerHTML=[...new Set(rows.map(s=>s.mat).filter(Boolean))].map(t=>'<option value="'+esc(t)+'"></option>').join('');
 $('records').innerHTML=rows.map((s,i)=>'<tr data-index="'+i+'"><td><label class="check"><input type="checkbox" '+(s.active?'checked':'')+' aria-label="选择货源 '+(i+1)+'"></label></td><td><b>'+(i+1)+' · '+esc(s.name)+'</b> <span class="tag">'+s.kind+'</span><br><small>'+esc(s.place||'未填交接点')+'</small></td><td>'+esc(s.mat||'未填')+(profile&&inSector(s)?' <span class="tag good">行业匹配</span>':'')+'</td><td>'+(s.qty??'未知')+'</td><td><input type="number" aria-label="货源 '+(i+1)+' 每周次数" value="'+s.freq+'" min="0" max="999"></td><td>'+F(s.p)+'</td><td><button data-edit="'+i+'">编辑</button></td></tr>').join('')
}
$('records').onchange=e=>{
 const row=e.target.closest('tr'),s=rows[+row.dataset.index];
 if(e.target.type==='checkbox'){
  if(e.target.checked&&!s.freq){
   e.target.checked=false;row.querySelector('[type=number]').focus();toast('请先填写每周次数，再勾选参与选址');return
  }
  s.active=e.target.checked
 }
 else if(e.target.value&&e.target.validity.valid){
  s.freq=+e.target.value;
  if(!s.freq){s.active=false;row.querySelector('[type=checkbox]').checked=false}
 }
 else{e.target.value=s.freq;toast('请填写 0 到 999 的整数')}
 weightChanges.delete(s.id);selected=0;render()
};
$('records').onclick=e=>{if(e.target.dataset.edit!==undefined)edit(+e.target.dataset.edit)};

const valid=p=>p.length===2&&p.every(Number.isFinite)&&p[0]>70&&p[0]<140&&p[1]>0&&p[1]<56;
function dateText(t){if(!t)return '';const d=new Date(t);return new Date(t-d.getTimezoneOffset()*60000).toISOString().slice(0,16).replace('T',' ')}
function parseRow(a){
 const [name,lng,lat,k,mat,qty,prep,n,tel,place,stamp]=fields.map((_,i)=>String(a[i]??'').trim());
 const p=[+lng,+lat],kind=k||'商家',phone=tel.replace(/[\s-]/g,'');
 if(!name||name.length>64||mat.length>100||place.length>100)throw Error('请填名称，名称限 64 字，物料和交接点限 100 字');
 if(!valid(p))throw Error('请核对高德坐标，经度在 70 到 140 之间，纬度在 0 到 56 之间');
 if(!['个人','商家'].includes(kind))throw Error('类型请填个人或商家');
 if(kind==='个人'&&!place)throw Error('个人需填公共交接点，勿填住址');
 if(phone&&!/^\+?\d{6,16}$/.test(phone))throw Error('授权电话格式不正确');
 for(const [v,max] of [[qty,1e7],[prep,1440],[n,999]])if(v&&(!/^\d+$/.test(v)||+v>max))throw Error('数量、分钟和次数请填范围内的非负整数');
 const t=stamp?new Date(stamp.replace(' ','T')).getTime():null;
 if(stamp&&(!Number.isFinite(t)||t>Date.now()||dateText(t)!==stamp.replace('T',' ')))throw Error('确认时间请使用非未来的本地日期时间 YYYY-MM-DD HH:mm');
 const freq=n===''?(kind==='商家'?1:0):+n;
 return {id:++keyCounter,name,p,kind,mat,qty:qty===''?null:+qty,prep:prep===''?null:+prep,freq,active:freq>0,phone,place,stamp:t,demo:false}
}
function csv(text){
 text=text.replace(/^\ufeff/,'').trim();
 if(!text||text.length>200000)throw Error('请输入不超过 20 万字符的表格');
 const sep=text.split(/\r?\n/)[0].includes('\t')?'\t':',';
 let lines=[],line=[],cell='',quoted=false;
 for(let i=0;i<=text.length;i++){
  const c=text[i]??'\n';
  if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++}else quoted=!quoted}
  else if(!quoted&&(c===sep||c==='\n')){line.push(cell.trim());cell='';if(c==='\n'){if(line.some(Boolean))lines.push(line);line=[]}}
  else cell+=c
 }
 if(quoted)throw Error('双引号未闭合');
 const head=lines.shift()||[];
 if(new Set(head).size!==head.length)throw Error('表头有重复字段');
 if(head.includes('虚构示例'))throw Error('示例表仅供演示，不能作为实际货源导入。');
 if(!fields.slice(0,3).every(f=>head.includes(f)))throw Error('首行必须含 名称、经度、纬度。请使用模板。');
 if(!lines.length||lines.length>300)throw Error('请导入 1 至 300 条记录');
 return lines.map((line,i)=>{try{if(line.length>head.length)throw Error('列数超出表头');return parseRow(fields.map(f=>line[head.indexOf(f)]?.replace(/^'(?=[+@=\-])/,'')))}catch(e){throw Error('第 '+(i+2)+' 行 · '+e.message)}})
}
function useData(list,stay=false){
 if(!stay){clearSnapshot();notes.clear()}
 demoByShop.clear();rows=list;siteShift=null;weightChanges.clear();pick=null;selected=0;lastFit='';
 const center=box(rows.map(s=>s.p)).mid;
 if(dist(origin,center)>30){origin=center;originName='货源分布中心';toast('出发点已暂设为货源分布中心，请按实际位置修改')}
 $('kind').value='全部';$('q').value=rows.find(s=>s.mat&&inSector(s))?.mat||rows.find(s=>s.mat)?.mat||'';$('qty').value=1;
 $('modal').close();table();go(stay?'registry':rows.filter(s=>s.active).length>1?'site':rows.some(s=>s.mat)?'find':'registry')
}
const auth='<label class="check"><input id="permission" type="checkbox" required>我有权使用这些资料，个人只填自愿提供的联系方式和公共交接点。</label>';
$('import').onclick=()=>{
 dialog('导入供应商位置','<form id="upload" class="stack"><p class="hint">从 Excel 复制带表头的行，或选择 UTF-8 CSV。仅需名称、经度、纬度，使用高德坐标。商家每周次数留空按 1 次试算，个人留空按 0 次，0 次不参与选址。库存确认时间格式为 YYYY-MM-DD HH:mm。</p><button type="button" id="download">下载空白 CSV 模板</button><label>选择 CSV / TSV 文件<input id="file" type="file" accept=".csv,.tsv,.txt"></label><label>或粘贴表格<textarea id="text" rows="5" placeholder="名称&#9;经度&#9;纬度"></textarea></label>'+auth+'<p class="hint">成功导入将替换本页货源，关闭或刷新后清除。请保留自己的原始表格。</p><p role="alert" class="error" id="err"></p><button class="primary">替换并分析</button></form>');
 $('download').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+fields.join(',')+'\r\n'],{type:'text/csv;charset=utf-8'}));a.download='铺链通-供应商模板.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)};
 $('file').onchange=async()=>{const f=$('file').files[0];if(!f)return;const target=$('text'),err=$('err');target.value='';if(f.size>600000){err.textContent='文件过大，限 600 KB';return}try{target.value=await f.text();err.textContent=''}catch{err.textContent='文件读取失败，请粘贴表格'}};
 $('upload').onsubmit=e=>{e.preventDefault();try{useData(csv($('text').value))}catch(e){$('err').textContent=e.message}}
};
$('add').onclick=()=>edit(-1);
function knownShop(name,p){
 const key=norm(name.slice(0,64));
 return rows.findIndex(s=>!s.demo&&norm(s.name)===key&&dist(s.p,p)<.065)
}
function savedLead(r){
 $('modal').close();table();selected=0;pick=null;lastFit='';render();
 const note=r.active?'已加入我的货源。已按填写的周频次勾选，请核对行业筛选。':'已加入我的货源（待核线索），未自动参与选址。';
 dialog('登记成功','<div class="stack"><p role="status">'+note+'</p><p class="hint">资料只保留在本页，刷新前请导出。确认合作后，可在货源表填写每周次数并勾选参与选址。</p><div class="flex"><button id="nextLead">继续挑选</button><button class="primary" id="seeLead">查看我的货源</button></div></div>');
 $('nextLead').onclick=()=>$('modal').close();
 $('seeLead').onclick=()=>go('registry')
}
async function resolveLead(){
 const addr=$('f9'),query=addr.value.trim(),list=$('leadPlaces'),btn=$('geo');
 if(query.length>48){list.textContent='请用 48 字以内的城市和公开地标查找。';return}
 if(query.length<2){list.textContent='请先填含城市的公开商家地址。';addr.focus();return}
 btn.disabled=true;list.textContent='正在查找公开地点…';
 try{
  const places=await placeCandidates(query,AbortSignal.timeout(12000));
  if(!list.isConnected||query!==addr.value.trim())return;
  list.textContent=places.length?'选择对应地点以更新经纬度。':'未找到地点，请补全地名或手动填写坐标。';
  for(const {name,area,p} of places){
   const option=document.createElement('button');
   option.type='button';option.textContent=name+' · '+(area||F(p));
   option.onclick=()=>{
    $('f1').value=p[0];$('f2').value=p[1];list.textContent='已选 '+name+'，请核对坐标和交接点。'
   };
   list.append(option)
  }
 }catch{list.textContent='地点暂不可用，请手动填写高德坐标。'}finally{btn.disabled=false}
}
function edit(i,lead=null,onSave=null){
 const s=rows[i],example=s?.demo,replace=!s&&rows.length>0&&rows.every(s=>s.demo);
 const vals=s?[s.name,...s.p,s.kind,s.mat,s.qty,s.prep,s.active?s.freq:0,s.phone,s.place,dateText(s.stamp)]:lead?
  [(lead.name||'').slice(0,64),...lead.p,'商家',(lead.mat||'').slice(0,100),'','',0,lead.phone||'',(lead.place||'').slice(0,100),'']:['','','','商家','','','','1','','',''];
 const inputs=fields.map((t,j)=>'<label>'+t+(j<3?' *':'')+(j===3?'<select id="f3"><option>商家</option><option>个人</option></select>':'<input id="f'+j+'" '+(j<3?'required ':'')+(j===8&&example?'disabled ':'')+'value="'+esc(vals[j]??'')+'" '+(j===10?'placeholder="YYYY-MM-DD HH:mm"':'')+'>')+'</label>').join('');
 const hint=lead?'<p class="leadHint">'+(lead.guest?'无法读取高德内嵌页的商家。请填写名称和公开交接点，当前坐标只是搜索中心，须手动核对或点“高德解析交接点”选取商家。':'电话来自高德公开字段，仅在获准使用并核实后保存，否则请清空。')+'物料为检索提示，请电话核实型号和单位。库存与备货未知请留空。</p>':'';
 dialog(s?'修改货源':lead?'登记备用货源':'登记货源','<form class="stack" id="edit">'+hint+'<p class="hint">'+(replace?'首条真实登记将替换整组虚构示例。':example?'正在编辑示例，授权电话不可用。':'')+'库存确认时间仅在确已核对时填写，超过 30 分钟将提示复核。每周次数为 0 时不参与选址。</p><div class="cols">'+inputs+'</div><div class="flex"><button type="button" id="setTime">刚刚核过库存</button><button type="button" id="coord">使用出发点坐标</button>'+(online||lead?.guest?'<button type="button" id="geo">高德解析交接点</button>':'')+'</div>'+(lead?.guest?'<div id="leadPlaces" class="stack hint" role="status"></div>':'')+(example?'':auth)+'<p class="error" role="alert" id="err"></p><button class="primary">保存到本页</button></form>');
 $('f3').value=vals[3];$('f3').onchange=()=>{$('f7').value=(lead||$('f3').value==='个人')?0:1};
 $('setTime').onclick=()=>$('f10').value=dateText(Date.now());
 $('coord').onclick=()=>{$('f1').value=origin[0].toFixed(6);$('f2').value=origin[1].toFixed(6)};
 if(lead?.guest){
  $('geo').onclick=resolveLead;
  $('f9').oninput=()=>$('leadPlaces').replaceChildren()
 }else if(online)$('geo').onclick=()=>geocode($('f9').value,$('f1'),$('f2'),$('err'));
 $('edit').onsubmit=e=>{e.preventDefault();try{
  const values=fields.map((_,i)=>$('f'+i).value);
  if(lead&&!values[7].trim())values[7]='0';
  const r=parseRow(values);r.demo=!!example;
  if(lead){
   const known=knownShop(r.name,r.p);
   if(known!==-1){
    if(confirm('这家商家已在我的货源中。打开原记录编辑吗？'))edit(known,null,onSave);
    return
   }
   if(lead.guest&&dist(r.p,lead.p)===0&&!confirm('经纬度仍为搜索中心。已确认这里就是商家交接点吗？'))return
  }
  if(s){weightChanges.delete(s.id);r.id=s.id;r.version=(s.version||0)+1;rows[i]=r;$('modal').close();table();selected=0;render()}
  else if(rows.length>=300&&!replace)throw Error('最多 300 条货源');
  else if(lead){
   if(replace){clearSnapshot();demoByShop.clear();notes.clear();rows=[];siteShift=null;weightChanges.clear()}
   rows.push(r);savedLead(r)
  }else{useData(replace?[r]:[...rows,r],true)}
  onSave?.()
 }catch(e){$('err').textContent=e.message}}
}
function geocode(addr,lng,lat,err){
 if(!addr.trim()){err.textContent='请先填含城市的完整公开地址';return}
 err.textContent='解析中…';
 const timer=setTimeout(()=>err.textContent='解析超时，请手动核对',8000);
 AMap.plugin('AMap.Geocoder',()=>new AMap.Geocoder().getLocation(addr,(status,result)=>{
  clearTimeout(timer);const p=result?.geocodes?.[0];
  if(status!=='complete'||!p){err.textContent='无法匹配，请手动填写坐标';return}
  lng.value=p.location.getLng();lat.value=p.location.getLat();err.textContent='请核对匹配地址　'+p.formattedAddress
 }))
}
$('originBtn').onclick=()=>chooseLocation();
const localHelp=portable?'在附近供应商页可直接查高德商家。商家电话以其公开信息为准。':'如无法连接，请检查本机服务或使用单文件体验版。';
$('near').onclick=()=>findMore($('q').value.trim());
// Work maps keep supplier details on the page. Labels are anchored to the
// original positions, with leader lines when several points are close together.
let mapBusy=false,mapFailed=false,frame=0,focusSupplier=null,workPins=[],projectPoint=null;
const mapOrigin=document.documentElement.dataset.pool==='shared'||!portable?location.origin:'https://pulian-tong.zhu30164.chatgpt.site';
const mapURL=path=>mapOrigin+path;
function pinName(s){
 if(s.origin)return '出发点';
 if(s.label)return (s.shop?'铺'+s.shop.id:s.label)+(s.winner?' · 路网反超':'');
 const full=(s.name||'供货点').replace(/\s+/g,'').replace(/(有限责任公司|股份有限公司|有限公司)$/,'');
 let short=full.replace(/^.{2,4}市(?=.{4})/,'').replace(/^.{2,4}区(?=.{4})/,'');
 if(short.includes('·')&&short.length>8)short=short.split('·')[0].slice(0,4)+'·'+short.split('·').at(-1).slice(-3);
 if(/供货点$/.test(short)&&s.mat)short=short.replace(/供货点$/,'')+'·'+s.mat.slice(0,4);
 if(short.length>8)short=short.slice(0,4)+'…'+short.slice(-3);
 return short||full.slice(0,7)
}
function noteText(){
 const kind=online?'高德地图':mapBusy?'加载高德地图中…':mapFailed?'离线示意图':'位置示意图';
 return kind+(site?' · 点击空白处添加备选铺位':' · 点击空白处更改出发点')
}
function pinInfo(){
 const s=points.find(r=>r.id===focusSupplier);
 const bar=$('pinInfo');bar.hidden=!s;
 if(!s)return;
 bar.innerHTML='<div><strong>'+esc(s.name)+'</strong><span>'+esc(s.mat||'未登记物料')+'　'+(site?(s.active?s.freq+' 次 / 周':'未参与选址'):(s.qty==null?'余量待确认':'登记数量 '+s.qty))+'</span></div><button class="mini" aria-label="收起供应商信息">收起</button>';
 bar.querySelector('button').onclick=()=>{focusSupplier=null;pinInfo();if(scene.enabled())scene.draw();else layoutPins()}
}
function selectWorkPin(s){
 if(s.id){
  focusSupplier=s.id;
  if(!site&&s.mat)choosePoint(s.id);
  pinInfo();layoutPins()
 }else if(s.label){
  focusSupplier=null;selected=ranks.findIndex(c=>c.label===s.label);if(selected<0)selected=0;render()
 }else if(s.origin)$('originBtn').click()
}
function layoutPins(){
 if(frame)return;
 frame=requestAnimationFrame(()=>{
  frame=0;
  if(current!=='find'&&current!=='site'||!projectPoint)return;
  if(scene.enabled()){scene.project();return}
  const panel=$('pinLayer'),w=panel.clientWidth,h=panel.clientHeight;
  if(!w||!h)return;
  const info=[];
  for(const s of workPins){
   const pos=projectPoint(s.p);if(!pos)continue;
   const [x,y]=pos.map(Math.round);if(!Number.isFinite(x+y)||x<0||y<0||x>w||y>h)continue;
   const active=!!s.on||s.id===focusSupplier;
   info.push({x,y,s,active,score:active?0:s.origin?1:s.label?2:s.color===colors.gray?4:3})
  }
  info.sort((a,b)=>a.score-b.score);
  const used=online?[{x:w-70,y:0,r:w,b:170}]:[];
  if(site&&siteShift){
   const old=projectPoint(siteShift.from);
   if(old)used.push({x:old[0]-17,y:old[1]-17,r:old[0]+17,b:old[1]+17})
  }
  let parts='',lines=shiftOverlay();
  const font=w<490?14:15,height=32,margin=6;
  for(const {x,y,s,active} of info){
   const title=s.id?s.name+' · '+(s.mat||'物料待核实'):s.shop?siteName(s)+(s.winner?' · 路网反超':''):pinName(s);
   const label=pinName(s),width=Math.min(w-20,Math.ceil([...label].reduce((v,ch)=>v+(ch.charCodeAt(0)>255?1:.66),0)*font)+23);
   let best=null;
   const options=[[0,-1],[0,1],[1,0],[-1,0],[1,-1],[-1,-1],[1,1],[-1,1]];
   for(let gap=10;gap<125;gap+=18){
    for(const [dx,dy] of options){
     let u=Math.round(x+dx*(width/2+gap)-width/2),v=Math.round(y+dy*(height/2+gap)-height/2);
     u=Math.max(margin,Math.min(w-width-margin,u));v=Math.max(margin,Math.min(h-height-(online?32:8),v));
     if(used.some(q=>u<q.r+4&&u+width>q.x-4&&v<q.b+4&&v+height>q.y-4))continue;
     if(info.some(q=>q.x>=u-7&&q.x<=u+width+7&&q.y>=v-7&&q.y<=v+height+7))continue;
     const endX=Math.max(u+6,Math.min(u+width-6,x)),endY=Math.max(v+4,Math.min(v+height-4,y));
     const score=Math.hypot(endX-x,endY-y)+(dx?3:0);
     if(!best||score<best.score)best={u,v,endX,endY,score}
    }
    if(best)break
   }
   const idx=workPins.indexOf(s),css='--tone:'+s.color+';',attrs=' data-work-pin="'+idx+'" title="'+esc(title)+'" aria-label="'+esc(title)+'"';
   parts+='<button class="pinDot'+(active?' isSelected':'')+'"'+attrs+(best?' tabindex="-1"':'')+' style="'+css+'left:'+x+'px;top:'+y+'px"></button>';
   if(!best)continue;
   const {u,v,endX,endY}=best;
   used.push({x:u,y:v,r:u+width,b:v+height});
   lines+='<path d="M'+x+' '+y+'L'+endX+' '+endY+'" stroke="'+s.color+'" stroke-width="1.6"/>';
   parts+='<button class="pinLabel'+(active||s.origin||s.label?' filled':'')+'"'+attrs+' style="'+css+'left:'+u+'px;top:'+v+'px;width:'+width+'px;font-size:'+font+'px">'+esc(label)+'</button>'
  }
  panel.innerHTML='<svg width="100%" height="100%" aria-hidden="true">'+lines+'</svg>'+parts
 })
}
$('pinLayer').onclick=e=>{
 const btn=e.target.closest('button[data-work-pin]');if(btn&&workPins[Number(btn.dataset.workPin)])selectWorkPin(workPins[Number(btn.dataset.workPin)])
};
function drawLive(links,zones,pins){
 if(!amap)return;
 if(amapOverlays.length)amap.remove(amapOverlays);
 amapOverlays=[];workPins=pins;pinInfo();
 const desk=scene.enabled();
 for(const link of desk?[]:links){
  const style=routeStyle(link);
  amapOverlays.push(new AMap.Polyline({path:link.path,strokeColor:site?colors.orange:colors.blue,strokeWeight:style.width,strokeOpacity:style.opacity,strokeStyle:style.dashed?'dashed':'solid',bubble:true}))
 }
 for(const z of desk?[]:zones)amapOverlays.push(new AMap.Circle({center:z.p,radius:z.radius*1000,strokeColor:z.color,strokeWeight:2,fillColor:z.color,fillOpacity:z.on?.18:.07,bubble:true}));
 if(amapOverlays.length)amap.add(amapOverlays);
 const key=String(site)+(desk?pins.filter(s=>s.id||s.shop):pins).map(s=>F(s.p)).join(';');
 if(key!==lastFit&&pins.length){
  lastFit=key;
  const {a,b,c,d,mid}=box(pins.map(s=>s.p));
  const w=Math.max(120,$('plot').clientWidth-(desk?216:$('plot').clientWidth<490?98:156));
  const h=Math.max(120,$('plot').clientHeight-(desk?242:145));
  const z=Math.log2(156543*Math.cos(mid[1]*Math.PI/180)/Math.max(1,(b-a)*dx(mid[1])*1000/w,(d-c)*111200/h));
  // Use the same safe extent in both views (including top controls and the lower card).
  amap.setZoomAndCenter(Math.min(17,Math.max(3,Math.floor(z*10)/10)),mid,true)
 }
 projectPoint=p=>{if(!amap)return null;const q=amap.lngLatToContainer(new AMap.LngLat(...p));return q&&[q.x,q.y]};
 if(desk)scene.draw();else layoutPins()
}
function setMapState(state){
 online=state;$('graph').hidden=state;$('live').hidden=!state;$('workZoom').hidden=!state;
 if(!state)scene.mapReady(false);
 $('mapNote').textContent=noteText();$('mapRetry').hidden=state||!mapFailed;lastFit='';updateAreaLabels();scheduleAreas()
}
let loadGuard,disposeMap;
function releaseWorkMap(){
 clearTimeout(loadGuard);cancelAnimationFrame(frame);frame=0;
 disposeMap?.();disposeMap=null;
 const old=amap;amap=null;amapOverlays=[];projectPoint=null;
 try{old?.destroy()}catch{}
 $('live').replaceChildren();online=false
}
function recreateWorkMap(){releaseWorkMap();enableWorkMap()}
function fallbackMap(instance){
 if(!instance||amap!==instance)return;
 const three=scene.native3D;
 releaseWorkMap();
 if(three){scene.block();setMapState(false);draw();queueMicrotask(enableWorkMap)}
 else{mapFailed=true;setMapState(false);draw()}
}
function mountWorkMap(three){
 const el=$('live');el.hidden=false;
 const instance=amap=new AMap.Map('live',{
  center:origin,viewMode:three?'3D':'2D',zoom:13,resizeEnable:true,zooms:[3,19],
  features:['bg','road','building','point'],showIndoorMap:false,dragEnable:true,scrollWheel:true,touchZoom:true,
  showBuildingBlock:three,wallColor:'#b2bfce',roofColor:'#fffaf2',skyColor:'#f3f6fa'
 });
 const click=e=>{focusSupplier=null;touchPoint([e.lnglat.getLng(),e.lnglat.getLat()])};
 const complete=()=>{if(amap===instance){clearTimeout(loadGuard);scene.completed();layoutPins()}};
 const lost=()=>setTimeout(()=>fallbackMap(instance),0);
 const events=['mapmove','moveend','zoomchange','zoomend','resize','rotatechange','pitchchange','viewchange'];
 disposeMap=()=>{
  for(const event of events)instance.off(event,layoutPins);
  instance.off('click',click);instance.off('complete',complete);
  el.removeEventListener('webglcontextlost',lost,true)
 };
 instance.on('click',click);instance.on('complete',complete);
 for(const event of events)instance.on(event,layoutPins);
 el.addEventListener('webglcontextlost',lost,true);
 loadGuard=setTimeout(()=>fallbackMap(instance),18000);
 setMapState(true);instance.resize?.();scene.mapReady(three);draw()
}
async function enableWorkMap(){
 if(mapBusy||online||!['site','find'].includes(current))return;
 if(!navigator.onLine){mapFailed=true;setMapState(false);draw();return}
 mapBusy=true;mapFailed=false;$('mapRetry').hidden=true;$('mapNote').textContent=noteText();
 try{
  await loadMapAPI();
  if(!['site','find'].includes(current))return;
  if(!navigator.onLine)throw Error('离线');
  if(scene.enabled()&&scene.supported()){
   try{mountWorkMap(true);return}catch{releaseWorkMap();scene.block()}
  }
  mountWorkMap(false)
 }catch{
  releaseWorkMap();mapFailed=true;setMapState(false);draw()
 }finally{mapBusy=false;$('mapNote').textContent=noteText();scene.status()}
}
function fullMap(enable){
 $('workMapPanel').classList.toggle('wideMap',enable);$('mapBtn').textContent=enable?'退出大图':'放大查看';
 $('mapBtn').setAttribute('aria-expanded',String(enable));scene.expand(enable);
 requestAnimationFrame(()=>{lastFit='';amap?.resize?.();draw()})
}
$('mapBtn').onclick=()=>fullMap(!$('workMapPanel').classList.contains('wideMap'));
$('mapRetry').onclick=()=>enableWorkMap();
$('detail').addEventListener('click',e=>{
 if(!e.target.closest('[data-locate]'))return;
 const p=site?ranks[selected]?.p:points.find(s=>s.id===pick)?.p;if(!p)return;
 $('plot').scrollIntoView({block:'center',behavior:'smooth'});
 if(online)amap.setZoomAndCenter(Math.max(scene.enabled()?16.9:15,amap.getZoom()),p,true)
});
addEventListener('keydown',e=>{if(e.key==='Escape'&&$('workMapPanel').classList.contains('wideMap')&&!$('modal').open)fullMap(false)});
addEventListener('online',()=>enableWorkMap());
addEventListener('offline',()=>{releaseWorkMap();mapFailed=true;setMapState(false);draw()});

// One shared, in-memory supply list across all views.
let current='home';
const pages={home:'首页',discover:'附近供应商',find:'急需找料',site:'供应链选址',registry:'我的货源',insight:'千舆分析',pool:'顺路拼单'};
function openView(next){
 siteShift=null;
 current=Object.hasOwn(pages,next)?next:'home';
 clearTimeout(typingWeight);scene.activate();
 if(current!=='site')scheduleAreas();
 for(const v of ['home','insight','pool','discover'])$(v).hidden=current!==v;
 $('work').hidden=!['site','find','registry'].includes(current);
 $('workGrid').hidden=current==='registry';
 $('registry').hidden=current!=='registry';
 $('storeCalc').hidden=current!=='site';
 $('caseFromWork').hidden=!['site','find'].includes(current);
 $('caseFromWork').textContent=current==='site'?'查看天河选址模拟':'查看步行绕行案例';
 document.querySelectorAll('.head [data-page]').forEach(b=>{
  const on=b.dataset.page===current;
  b.classList.toggle('active',on);
  if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
 });
 document.title='铺链通 · '+(current==='home'?'找料、选址与顺路拼单':pages[current]);
 focusSupplier=null;
 if($('workMapPanel').classList.contains('wideMap'))fullMap(false);
 if(scene.enabled()&&online&&!scene.native3D&&scene.supported())releaseWorkMap();
 if(!$('work').hidden){lastFit='';switchMode(current==='site');if(current!=='registry'){amap?.resize?.();enableWorkMap()}}
 syncHome();
 if($('modal').open)$('modal').close();
 if($('shopDialog').open)$('shopDialog').close();
 window.scrollTo(0,0);
 if(current==='discover')enterMarket();else cancelMarketPick();
 if(current==='pool')tripHall.enter();else tripHall.leave();
 syncProfileRibbon();
}
function go(next){
 if(location.hash!=='#'+next){try{history.pushState(null,'','#'+next)}catch{location.hash=next}}
 openView(next)
}
addEventListener('popstate',()=>openView(location.hash.slice(1)));
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>go(b.dataset.page));
function syncHome(){
 $('homeCount').textContent=(rows.length&&rows.every(x=>x.demo)?'示例货源':'我的货源')+' '+rows.length+' 条  ›';
 if(!originName&&dist(first,origin)<.001)$('locTitle').innerHTML='<span class="locCity">广州 · </span>天河体育中心附近';
 else $('locTitle').textContent=originName||'出发点 '+F(origin,4);
 $('homeLocation').title=$('locTitle').textContent+'，点击更换出发点';
}
$('jump').onclick=()=>go('registry');
$('back').onclick=()=>go('site');
$('startImport').onclick=$('uploadSites').onclick=()=>$('import').click();
$('homeLocation').onclick=()=>chooseLocation();
$('erase').onclick=()=>{
 if(!rows.length||!confirm('清空本页货源、备选铺位和试算金额？还未导出的登记将丢失。'))return;
 clearSnapshot();notes.clear();demoByShop.clear();rows=[];clearSite();pick=null;lastFit='';table();render()
};
function saveCSV(data,name){
 const cell=x=>{
  let t=String(x??'').replace(/[\r\n\t]/g,' ');
  if(typeof x==='string'&&/^\s*[=@+\-]/.test(t))t="'"+t;
  return '"'+t.replaceAll('"','""')+'"'
 };
 const a=document.createElement('a');
 const str=data.map(line=>line.map(cell).join(',')).join('\r\n');
 a.href=URL.createObjectURL(new Blob(['\ufeff'+str],{type:'text/csv;charset=utf-8'}));
 a.download='铺链通-'+name+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
$('export').onclick=()=>{
 if(!rows.length){toast('还没有可导出的货源');return}
 const demo=rows.every(x=>x.demo);
 const phone=rows.some(x=>x.phone)&&confirm('是否在本地 CSV 中包含授权电话？选择取消仍可导出无电话的表格。');
 const list=rows.map(x=>[x.name,...x.p,x.kind,x.mat,x.qty,x.prep,x.active?x.freq:0,phone?x.phone:'',x.place,dateText(x.stamp),...(demo?['是']:[])]);
 saveCSV([[...fields,...(demo?['虚构示例']:[])],...list],demo?'虚构示例':'我的货源')
};
$('size').onclick=()=>{
 const large=document.documentElement.classList.toggle('large');
 $('size').textContent=large?'恢复字号 －':'放大文字 ＋';
 $('size').setAttribute('aria-pressed',large);toast(large?'已放大页面文字':'已恢复默认字号')
};
$('help').onclick=()=>dialog('使用与数据说明','<div class="stack"><h3>先试用，再替换示例</h3><p>首次打开会载入 9 条广州天河虚构货源。首页可直接测试螺丝、轴承与包材。登记自有货源时会移除示例，也可整表导入。换设备或刷新前请导出，浏览器不保存本页记录。</p><h3>位置和库存如何核实</h3><p>选址和找料使用高德地图，离线时按 GCJ-02 坐标显示相对位置。备货和出发按同步估算，未包括回复与返程。状态仅由登记资料计算。联系对方确认库存、单位和留货时限后再出发。</p><h3>拼单信息</h3><p>公开大厅中的取送点、时间和物料信息会向其他访客展示。仅填写公共交接点。系统通过当前浏览器的 Cookie 识别参与人。示例和单文件版只在当前标签页模拟。</p><h3>联网能力</h3><p>货源记录在浏览器中处理。打开高德链接或启用地图、搜索商家、核对路线时，相关位置和查询条件会交给高德。'+(portable?'定位可能有偏差，可用公共地标或高德坐标复核。':'云端解析仅在点击相应按钮后提交需求句子。')+'请勿输入住址、私人电话等敏感信息。</p><p>'+localHelp+'</p><button id="restoreHelp" class="black">查看千舆提示词</button></div>')||($('restoreHelp').onclick=()=>go('insight'));

function matches(mat,q){
 const s=norm(mat);
 if(s.includes(q))return true;
 const keys=q.match(/[a-z]*\d+(?:x\d+)?[a-z]*|[a-z]+|[\u4e00-\u9fa5]+/g);
 return !!keys?.length&&keys.every(k=>s.includes(k))
}
function readIntent(text){
 let value=text.normalize('NFKC').trim().replace(/半小时/g,'30分钟');
 const time=value.match(/(\d+)\s*(分钟|小时|分)/);
 const amount=value.match(/(\d+)\s*(颗|粒|枚|只|个|件|套|根|张|包|盒|箱|支|把|瓶|袋|块|卷|条|片|桶|斤|盆|米)/);
 const minutes=time?+time[1]*(time[2]==='小时'?60:1):null;
 if(amount)value=value.replace(amount[0],' ');
 if(time)value=value.replace(/\d+\s*(分钟|小时|分)\s*(?:之内|以内|内)?/,' ');
 const mat=value.replace(/(?:请帮我|能不能|我在赛场|在赛场|饮品店|奶茶店|比赛时|比赛现场|我要|我想|急需|需要|找一下|帮我|帮忙|想要|附近|以内|之内|拿到|送到|自提|取到|赶到|取货|骑行|步行|开车|驾车|送货|有没有|哪里有|[找缺要急我在买求有吗])/g,' ').replace(/[\s，,。!！?？、]+/g,' ').trim();
 return {mat,qty:amount?.[1]||'',unit:amount?.[2]||'',minutes:minutes||'',mode:/步行/.test(text)?'4.5':/开车|驾车/.test(text)?'25':'12'}
}
function applyQuery({mat,qty,minutes,mode}){
 if(![...$('deadline').options].some(o=>+o.value===+minutes))$('deadline').add(new Option(minutes+' 分钟',minutes));
 $('deadline').value=minutes;$('qty').value=qty;$('q').value=mat;
 $('kind').value='全部';$('speed').value=mode||'12';pick=null;go('find');
 if(!find().length)toast('本页暂未匹配。可以补查高德商家或修改关键词。')
}
function intentDialog(t){
 dialog('确认找料需求','<form class="stack" id="intentForm"><label>一句话描述<textarea id="phrase" rows="2" maxlength="180" placeholder="20 分钟内要 12 颗 M3×10 内六角螺丝"></textarea></label><div class="flex"><button type="button" id="localParse">本地识别</button><button type="button" id="cloudParse" '+(portable?'hidden':'')+'>云端识别</button></div><p class="hint">先在本地提取数字与关键词。'+(portable?'':'云端识别需配置服务，会把这句话交给 DeepSeek。')+'请勿填写个人信息。</p><label>品名与规格<input id="intentMat" required maxlength="100" list="names"></label><div class="cols"><label>数量<input id="intentQty" type="number" min="1" max="1000000" required></label><label>自提时限（分钟）<input id="intentMinutes" type="number" min="1" max="1440" required></label></div><label>出发方式<select id="intentMode">'+$('speed').innerHTML+'</select></label><p role="status" class="hint" id="parserMsg"></p><button class="primary">确认并查找</button></form>');
 const form=$('intentForm');if(profile)$('phrase').placeholder=exampleText();
 $('phrase').value=t;
 function fill(v){
  $('intentMat').value=String(v.mat??'').slice(0,100);$('intentQty').value=v.qty??'';$('intentMinutes').value=v.minutes??'';$('intentMode').value=['4.5','12','25'].includes(String(v.mode))?v.mode:'12';
  $('parserMsg').textContent='请补齐空缺并确认规格。数量按同一单位比较，箱、盒与单件不能直接互换。'
 }
 $('localParse').onclick=()=>fill(readIntent($('phrase').value));
 $('phrase').oninput=$('localParse').onclick;
 if(t)$('localParse').click();
 $('cloudParse').onclick=async e=>{
  const text=$('phrase').value.trim();
  if(!text){$('parserMsg').textContent='请填写需求';return}
  if(portable)return;
  if(!confirm('仅将当前一句话发送至 DeepSeek 解析，继续吗？'))return;
  const btn=e.currentTarget;btn.disabled=true;$('parserMsg').textContent='云端识别中…';
  try{
   const res=await fetch('/api/parse',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text}),signal:AbortSignal.timeout(20000)});
   const out=await res.json();if(!res.ok)throw Error(out.error);
   if(form.isConnected&&$('phrase').value.trim()===text)fill(out)
  }catch(err){if(form.isConnected)$('parserMsg').textContent='未完成云端解析。'+err.message}finally{btn.disabled=false}
 };
 form.onsubmit=e=>{
  e.preventDefault();if(!$('intentMat').value.trim()){$('parserMsg').textContent='请填入物料名称';return}
  applyQuery({mat:$('intentMat').value.trim(),qty:$('intentQty').value,minutes:$('intentMinutes').value,mode:$('intentMode').value})
 }
}
$('assist').onclick=()=>intentDialog($('sentence').value);
$('intent').onsubmit=e=>{
 e.preventDefault();
 const t=$('sentence').value.trim(),v=readIntent(t);
 if(!v.mat||!v.qty||!v.minutes||+v.qty<1||+v.qty>1e6||+v.minutes>1440||v.mat.length>100||/箱|袋|盒|包|送货|送到/.test(t)){intentDialog(t);return}
 applyQuery(v)
};
document.querySelectorAll('[data-preset]').forEach(btn=>btn.onclick=()=>{
 const i=+btn.dataset.preset;$('deadline').value=profile||i===2?'30':'20';$('speed').value=12;setCase(i);go('find')
});
let siteReview=null;
const roadScope='按普通驾车单程 × 2 往返近似，不含装卸等待、实际货车限行、租金与客流，请实地复核。';
function siteKey(){
 return JSON.stringify([shopKey(),!!filterSite(),$('goal').value,$('rad').value,shortlist.map(s=>[s.id,s.p]),
  rows.filter(siteRow).map(s=>[s.id,s.version,s.p,s.freq])])
}
// 仅本页显示自填名称。千舆摘要使用默认编号。
function localConclusion(result){
 return roadConclusion(result,label=>{
  const c=ranks.find(c=>c.label===label);
  return c?[siteName(c),areaText(c)].filter(Boolean).join(' · '):label
 })
}
function roadConclusion(result,name=label=>label){
 const {reversed,rows:[first],savedKm,savedMin}=result;
 const lineFirst=name(result.lineFirst),roadFirst=name(result.roadFirst);
 if(!reversed)return '路网复核与直线首选一致（'+roadFirst+'），每周驾车往返约 '+first.roadKm.toFixed(1)+' 公里 / '+first.roadMin+' 分钟。';
 const km=savedKm===0?'里程持平':(savedKm>0?'少跑 ':'多跑 ')+Math.abs(savedKm).toFixed(1)+' 公里';
 const min=savedMin===0?'耗时持平':(savedMin>0?'省 ':'多用 ')+Math.abs(savedMin)+' 分钟';
 return '路网排名发生反转。直线首选'+lineFirst+'，高德驾车路网首选'+roadFirst+'。每周'+km+'，'+min+'。'
}
function siteAction(result){
 const [one,two]=result?.rows||[];
 const close=two&&Math.abs(two.roadKm-one.roadKm)<=Math.min(one.roadKm,two.roadKm)*.1+1e-9;
 const label=result?.reversed?'用千舆诊断排名反转与客流':close?'用千舆比较前两名的客流与通行':'生成千舆选址诊断提示词';
 return '<button data-site-task class="'+(close||result?.reversed?'primary':'')+'">'+label+'</button>'
}
function drawReview(list){
 const panel=$('siteRoad'),result=siteReview?.result;
 panel.hidden=!result;
 if(!result){panel.replaceChildren();return}
 const scope=list.length>25?'仅按周频次最高的 25 个合作点比较两列，左侧仍按全部合作点初筛。':'共 '+list.length+' 个合作点。';
 panel.innerHTML='<div class="flex between"><h2 id="roadHeading">高德路网复核结果</h2><span class="tag">'+result.frequency+' 次补货 / 周</span></div>'+
  '<p class="roadOutcome'+(result.reversed?' reversed':'')+'">'+esc(localConclusion(result))+'</p>'+
  '<p class="hint">'+scope+'供货点至片区直线不足 20 米按零计，单程分钟向上取整。点行查看片区。</p>'+
  '<div class="tablewrap" tabindex="0" role="region" aria-label="候选片区路网对照表"><table><thead><tr><th>路网<br>排名</th><th>候选片区 / 铺位</th><th>直线<br>周往返</th><th>路网<br>周往返</th><th>路网<br>周耗时</th><th>最远<br>路网单程</th><th>路网<br>覆盖率</th></tr></thead><tbody>'+
  result.rows.map(r=>'<tr data-road="'+r.index+'"><td>'+r.roadRank+'</td><td class="roadName"><button aria-pressed="'+(r.index===selected)+'">'+esc(siteName(ranks[r.index]))+'</button>'+areaMark(ranks[r.index])+'</td><td>'+r.lineKm.toFixed(1)+' km</td><td><b>'+r.roadKm.toFixed(1)+' km</b></td><td>'+r.roadMin+' 分钟</td><td>'+r.roadFarKm.toFixed(2)+' km</td><td>'+r.roadCover.toFixed(1)+'%</td></tr>').join('')+
  '</tbody></table></div><p class="hint">'+roadScope+'</p><div class="flex">'+siteAction(result)+'<button id="roadToRent">用路网里程对比前两名成本 ↓</button></div>';
 $('roadToRent').onclick=()=>compareSites(result.rows.slice(0,2).map(r=>r.label),true);
 panel.querySelector('[data-site-task]').onclick=siteDiagnosis;
 panel.querySelector('tbody').onclick=e=>{
  const row=e.target.closest('[data-road]');if(!row)return;
  const offset=panel.querySelector('.tablewrap').scrollLeft;
  selected=+row.dataset.road;render();
  panel.querySelector('.tablewrap').scrollLeft=offset;
  panel.querySelector('[aria-pressed=true]').focus({preventScroll:true})
 }
}
async function requestReview(){
 if(siteReview?.pending||!ranks.length||!confirm('仅将候选片区与参与选址的供货点坐标提交给高德核对驾车路网。超过 25 个合作点时仅复核周频次最高的 25 个，继续吗？'))return;
 const payload={candidates:ranks.map(({label,p})=>({label,p})),
  suppliers:rows.filter(siteRow).sort((a,b)=>b.freq-a.freq).slice(0,25).map(({p,freq})=>({p,freq})),
  radiusKm:+$('rad').value,goal:$('goal').value};
 const state=siteReview={key:siteKey(),pending:true,controller:new AbortController()};
 render();
 const timer=setTimeout(()=>state.controller.abort(),85000);
 try{
  const url=portable?mapURL('/maps/site-check'):'/api/site-check';
  const resp=await fetch(url,{method:'POST',credentials:'omit',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify(payload),signal:state.controller.signal});
  const data=await resp.json();
  if(!resp.ok||data.rows?.length!==payload.candidates.length)throw Error(data.error||'未取得完整路段');
  state.result=data
 }catch(e){state.error='未生成路网排名。'+(state.controller.signal.aborted?'复核超时，请稍后重试。':e.message)}
 finally{
  clearTimeout(timer);state.pending=false;
  if(siteReview===state&&current==='site')render()
 }
}
function showSiteMethod(el){
 const list=rows.filter(siteRow),busy=siteReview?.pending;
 el.innerHTML='<p>按每周补货频次计算直线往返距离。点击地图空白处或搜索地点，最多添加 3 个备选铺位。</p>'+
  '<div class="flex"><button id="baseBtn">修改比较基准</button>'+F(origin,4)+'</div>'+
  (ranks.length?'<p>'+(list.length>25?'共 '+list.length+' 个合作点，仅复核周频次最高的 25 个。':'')+'按供货点到片区的普通驾车单程 × 2 估算往返，左侧保留直线排序。</p>'+
   '<div class="flex"><button id="reviewSite" '+(busy?'disabled':'')+'>'+(busy?'正在核对 '+ranks.length+' 个片区…':'用高德路网复核候选片区')+'</button>'+siteAction(siteReview?.result)+'</div>'+
   '<p id="reviewStatus" role="status">'+(busy?'正在请求高德驾车路网，请稍候。':esc(siteReview?.error))+'</p>':'');
 $('baseBtn').onclick=()=>$('originBtn').click();
 if(ranks.length){
  $('reviewSite').onclick=requestReview;
  el.querySelector('[data-site-task]').onclick=siteDiagnosis
 }
 drawReview(list)
}

const pickupMode=()=>({'4.5':'walking',12:'bicycling',25:'driving'})[$('speed').value];
function pickupAction(r,measurement,hits){
 const btn=$('findTask');
 const hasDemand=$('q').value.trim()&&$('qty').value&&$('qty').validity.valid;
 btn.hidden=!measurement&&(!hasDemand||(hits||find()).some(s=>s.ok));
 btn.onclick=()=>findDiagnosis(r,measurement)
}
async function checkPickup(r,request){
 const btn=$('route'),status=$('routeStatus'),deadline=+$('deadline').value;
 btn.disabled=true;status.textContent='正在核对路线…';pickupAction(r);
 try{
  const resp=await request(),data=await resp.json();
  if(!status.isConnected)return;
  if(!resp.ok||!Number.isFinite(data.seconds)||!Number.isFinite(data.metres))throw Error(data.error||'未取得可用路线');
  const km=data.metres/1000,mins=Math.ceil(data.seconds/60),eta=Math.ceil(Math.max(data.seconds/60,r.prep||0)+2);
  const detour=km>r.d*1.5;
  status.textContent='高德去程 '+km.toFixed(2)+' km，约 '+mins+' 分钟。'+(detour?'超过直线距离的 1.5 倍。':'')+
   (r.prep===null?'备货待核，含交接至少 ':'计入备货及交接约 ')+eta+' 分钟。'+(eta>deadline?'超出时限。':'')+'此次复核不改变列表的估算顺序。';
  if(detour||eta>deadline||!$('findTask').hidden)pickupAction(r,{km,mins,eta})
 }catch(e){status.textContent='未取得路线。'+e.message}finally{btn.disabled=false}
}
function invalidateReview(force){
 if(siteReview&&(force||siteReview.key!==siteKey())){
  siteReview.controller.abort();siteReview=null;$('siteRoad').replaceChildren()
 }
}
function showMethod(hits){
 const box=$('method');
 if(site)return showSiteMethod(box);
 $('siteRoad').hidden=true;
 const r=hits.find(s=>s.id===pick);
 box.innerHTML='<p>本地估计按直线距离的 1.3 倍计算路程。假设备货和出发同步，另加 2 分钟交接，不含回复和返程。库存确认超过 30 分钟请再核实。</p>'+
  '<div class="flex">'+(r?'<button id="route">用高德核对去程</button>'+(portable?'<button id="navPickup">在高德导航</button>':''):'')+
  '<button id="findTask" hidden>生成千舆阻隔与替代寻源提示词</button></div><p id="routeStatus" role="status"></p>';
 pickupAction(r,null,hits);
 if(!r)return;
 if(portable)$('navPickup').onclick=()=>{
  if(confirm('将在高德打开出发点至交接点的导航，继续吗？'))openGuestNavigation(r)
 };
 $('route').onclick=()=>{
  if(!confirm('仅将出发点、交接点坐标和出行方式提交给高德核对路线，继续吗？'))return;
  if(portable)return guestRoute(r);
  const q=new URLSearchParams({origin:origin.join(','),destination:r.p.join(','),mode:pickupMode()});
  return checkPickup(r,()=>fetch('/api/route?'+q,{signal:AbortSignal.timeout(17000)}))
 }
}
// Manual notes are tied to one seller, specification and amount. Never send or reserve.
const notes=new Map();
const demandKey=()=>[norm($('q').value),$('qty').value,$('deadline').value].join('|');
const inquiryKey=r=>[r.id,r.version||0,demandKey()].join('|');
const inquiry=r=>notes.get(inquiryKey(r));
const clockText=t=>new Date(t).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});
function follow(r){
 const note=inquiry(r);
 const box=document.createElement('div');
 box.className='flex between checknote';box.id='follow';
 box.innerHTML='<span class="hint" id="reply"></span><button class="mini" id="manual">记录询货进度</button>';
 $('detail').append(box);
 const paint=()=>{
  if(!box.isConnected)return;
  const now=Date.now();
  let t=note?.state||'尚未记录卖家答复';
  if(note?.state==='等回复')t=now-note.at>=120000?'已等候 2 分钟，可联系备选':'等待回复 · '+Math.ceil((120000-now+note.at)/1000)+' 秒后提醒';
  if(note?.state==='已留货')t=note.until>now?'对方留货至 '+clockText(note.until)+'，请及时自提':'留货时间已过，请重新确认';
  $('reply').textContent=(r.demo?'模拟 · ':'手动记录 · ')+t
 };
 paint();
 $('manual').onclick=()=>{
  const states=['等回复','有货','部分有货','无货','已留货','已取货','清除本条记录'];
  dialog('记录询货进度','<form id="noteForm" class="stack"><p>'+esc(r.name)+' · '+esc($('q').value)+' × '+esc($('qty').value)+'</p><p class="hint">仅记录你已在线下完成的沟通。本页不会发消息、锁定库存或取消订单。变更品名、数量或时限会切换到新的记录。</p><label>本次进度<select id="state">'+states.map(k=>'<option>'+k+'</option>').join('')+'</select></label><label id="minutesLabel">对方承诺再留货几分钟<input type="number" min="1" max="720" id="hold"></label><label class="check"><input id="ack" type="checkbox" required>我已核对上述情况，留货时已确认规格、数量与交接点。</label><p class="error" role="alert" id="noteError"></p><button class="primary">保存记录</button></form>');
  $('state').value=note?.state||'等回复';
  $('state').onchange=()=>{
   const hold=$('state').value==='已留货';
   $('minutesLabel').hidden=!hold;$('hold').required=hold;$('hold').disabled=!hold;
   $('ack').required=$('state').value!=='清除本条记录'
  };
  $('state').onchange();
  $('noteForm').onsubmit=e=>{
   e.preventDefault();const state=$('state').value,key=inquiryKey(r),at=Date.now();
   if(['已留货','等回复'].includes(state)){
    const other=rows.find(x=>x.id!==r.id&&inquiry(x)?.state==='已留货'&&inquiry(x).until>at);
    if(other){$('noteError').textContent='已有 '+other.name+' 留货。请先联系对方处理并更新记录。';return}
   }
   if(state==='清除本条记录')notes.delete(key);else notes.set(key,{state,at,until:at+60000*+$('hold').value});
   $('modal').close();render()
  }
 };
 if(note&&['等回复','已留货'].includes(note.state)){
  const timer=setInterval(()=>{
   if(!box.isConnected){clearInterval(timer);return}
   paint();
   if(note.state==='已留货'&&Date.now()>=note.until){clearInterval(timer);if(r.reason!=='留货已过期')render()}
   if(note.state==='等回复'&&Date.now()-note.at>=120000)clearInterval(timer)
  },1000)
 }
}


// Trial cost comparisons. No ordering or dispatch.
const money=n=>'¥'+n.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
function field(id,title,value,max=1e7,step=.01){
 return '<label>'+title+'<input type="number" id="'+id+'" min="0" max="'+max+'" step="'+step+'" value="'+value+'" required></label>'
}
function invalid(el){return [...el.querySelectorAll('input[type=number]')].some(i=>!i.validity.valid)}
const num=id=>Number($(id).value);
const zoneCosts=new Map();
let rentSelection=[],rentDemo=[];
function resetRentDemo(){
 rentSelection=[];
 rentDemo=['甲','乙'].map((name,i)=>({label:'铺位'+name,rent:i?14000:12000,supply:i?1200:4500,margin:0,manualSupply:true}))
}
function clearSite(){
 siteShift=null;weightChanges.clear();shortlist.length=0;zoneCosts.clear();resetRentDemo();
 $('kmCost').value='2.50'
}
function costsFor(c){
 if(c.shop)return c.shop;
 if(!zoneCosts.has(c.label))zoneCosts.set(c.label,{rent:''});
 return zoneCosts.get(c.label)
}
function rentColumns(){
 if(!rentSelection.length)return rentDemo.map(data=>({data,name:data.label}));
 return rentSelection.map(label=>{
  const c=ranks.find(r=>r.label===label);
  return c&&{c,data:costsFor(c),name:siteName(c),road:roadRow(c)}
 })
}
function compareSites(labels,scroll=false){
 rentSelection=labels;
 renderRent();
 if(scroll){
  $('storeCalc').scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
 }
}
$('compareShops').onclick=()=>compareSites(ranks.filter(c=>c.shop).map(c=>c.label));
$('restoreRents').onclick=()=>{resetRentDemo();renderRent()};
$('rentChoices').onclick=e=>{
 const button=e.target.closest('[data-rent-choice]');if(!button)return;
 const label=ranks[+button.dataset.rentChoice].label;
 if(rentSelection.includes(label))rentSelection=rentSelection.filter(v=>v!==label);
 else if(rentSelection.length<3)rentSelection.push(label);
 else return toast('最多对比 3 个铺位，请先取消一个。');
 renderRent();$('rentChoices').children[+button.dataset.rentChoice].focus({preventScroll:true})
};
function renderRent(){
 const demo=!rentSelection.length;
 $('compareShops').hidden=shortlist.length<2||!ranks.length;
 $('rentChoices').innerHTML=ranks.map((c,i)=>'<button data-rent-choice="'+i+'" aria-pressed="'+rentSelection.includes(c.label)+'">'+esc(siteName(c))+areaMark(c)+'</button>').join('');
 const cols=rentColumns(),container=$('rentFields');
 const road=siteReview?.result;
 $('rentBasis').textContent=demo?'甲乙示例使用演示金额，选择上方片区或铺位后按里程折算。':
  !ranks.length?'暂时没有有效的候选片区。请先调整合作点。':
  road?'已采用高德路网周往返里程'+(rows.filter(siteRow).length>25?'，仅计周频次最高的 25 个合作点。':'。'):
  '当前按直线周往返 × 1.3 近似，建议先点上方高德路网复核。';
 $('rentBasis').className=demo?'hint':road?'verified':'estimate';
 $('kmCost').disabled=demo;
 if(cols.some(c=>!c)){
  container.replaceChildren();$('rentResult').textContent='恢复有效的片区后可继续比较。';return
 }
 container.innerHTML=cols.map(({c,data,name},i)=>'<section class="rentColumn"><div class="rentTitle"><h3>'+esc(name)+'</h3>'+
  (c?areaMark(c):'<span class="tag warm">演示</span>')+'</div>'+
  (c&&data.at&&data.at!==areaKey(c.p)?'<small class="tag warm">片区位置有变化，请复核沿用的手填金额。</small>':'')+
  field('rent'+i,'月租金（元）',data.rent)+field('supply'+i,'月补货开支（元）',data.supply??'',1e13)+
  (c?'<div class="supplyLine"><small id="basis'+i+'"></small><button class="mini" data-recalc="'+i+'">按里程重算</button></div>':'')+
  field('margin'+i,'月销售毛利（元）',data.margin??0)+'<div id="net'+i+'" class="netValue"></div></section>').join('')+
  (cols.length===1?'<p class="rentEmpty">再选择一个片区或铺位进行比较</p>':'');
 calcRent()
}
function calcRent(){
 const cols=rentColumns(),result=$('rentResult');
 if(!cols.length||cols.some(c=>!c))return;
 const rate=$('kmCost').validity.valid?num('kmCost'):null;
 const totals=cols.map(({name,c,data,road},i)=>{
  if(c){
   const value=monthlySupply({lineKm:c.km,roadKm:road?.roadKm,rate,manualSupply:data.manualSupply,supply:data.supply});
   if(!data.manualSupply)$('supply'+i).value=value===null?'':value.toFixed(2);
   $('basis'+i).textContent=data.manualSupply?'手动填写':(road?'高德路网 '+road.roadKm.toFixed(1):'直线折算 '+(c.km*1.3).toFixed(1))+' km/周'
  }
  const el=$('net'+i);
  el.closest('section').classList.remove('bestCost');
  if(['rent','supply','margin'].some(k=>!$(k+i).validity.valid)){
   el.textContent='金额待补齐';return null
  }
  const cost=num('rent'+i)+num('supply'+i),net=Math.round((num('margin'+i)-cost)*100);
  el.textContent='月支出 '+money(cost)+' · 月净额 '+money(net/100);
  return {name,net,i,minutes:road?.roadMin}
 });
 if(totals.length<2||totals.includes(null)){
  result.textContent=totals.length<2?'请选择至少两个铺位。':'请核实并补齐金额，最多两位小数。租金未知时暂不判断优劣。';return
 }
 const best=totals.reduce((a,b)=>a.net>=b.net?a:b);
 const winners=totals.filter(t=>t.net===best.net);
 for(const t of winners)$('net'+t.i).closest('section').classList.add('bestCost');
 const title=winners.length===totals.length?'按本组数据，各铺位月净额相同':winners.map(w=>esc(w.name)).join('、')+(winners.length>1?'并列':'')+'月净额最高';
 result.innerHTML='<h3>'+title+'</h3>'+totals.filter(t=>t!==best).map(t=>{
  const diff=(best.net-t.net)/100,minutes=t.minutes-best.minutes;
  const time=Number.isFinite(minutes)?(minutes?'，每周补货'+(minutes>0?'少花 ':'多花 ')+Math.abs(minutes)+' 分钟':'，每周补货用时相同'):'';
  return '<p>'+esc(best.name)+' 对比 '+esc(t.name)+'，每月多留 '+money(diff)+'，全年多留 '+money(diff*12)+time+'。</p>'
 }).join('')
}
$('rentFields').oninput=e=>{
 const m=/^(rent|supply|margin)(\d+)$/.exec(e.target.id);if(!m)return;
 const {data,c}=rentColumns()[+m[2]];
 data[m[1]]=e.target.value;
 if(c&&!c.shop)data.at=areaKey(c.p);
 if(m[1]==='rent'&&c?.shop&&c.shop===ranks[selected]?.shop){
  scene.describe();
  $('detailRent').textContent=data.rent!==''&&e.target.validity.valid?' · 月租 '+money(+data.rent):''
 }
 if(m[1]==='supply')data.manualSupply=true;
 calcRent()
};
$('rentFields').onclick=e=>{
 const i=e.target.closest('[data-recalc]')?.dataset.recalc;
 if(i===undefined)return;
 const data=rentColumns()[+i].data;
 data.manualSupply=false;calcRent()
};
$('kmCost').oninput=calcRent;

let stopCount=0,bills=[];
function addStop(name,distance,travel,open=true){
 if($('stops').childElementCount>=12){toast('每次最多试算 12 个停靠点');return}
 const id='stop'+(++stopCount);
 const line=document.createElement('div');line.className='stop';line.id=id;
 line.innerHTML='<div class="flex between"><label class="check"><input id="'+id+'use" type="checkbox" checked>纳入试算</label><button class="mini" data-remove="'+id+'">移除</button></div>'+
 '<label>门店名称<input id="'+id+'name" value="'+esc(name)+'" maxlength="36"></label>'+
 '<details '+(open?'open':'')+'><summary>绕行、停靠与报价</summary><div class="cols">'+
 [['dist','距路线（km）',distance],['travel','增驶（分钟）',travel],['park','停靠（分钟）',5],['kg','重量（kg）',20],['volume','体积（m³）',.4],['old','原送到价（元）',1200],['price','新货值（元）',1150],['fee','配送费（元）',35],['sub','停靠补贴（元）',25],['other','其他支出（元）',0]].map(([k,t,v])=>field(id+k,t,v)).join('')+
 '</div></details>';
 $('stops').append(line);
 line.querySelector('[data-remove]').onclick=()=>{line.remove();calcPool()};
 calcPool()
}
function calcPool(){
 const stops=[...$('stops').children].filter(el=>$(el.id+'use').checked);
 const warning=invalid($('truckSettings'))||stops.some(invalid);
 bills=[];$('savePool').disabled=warning||!stops.length;
 if(warning){$('bill').innerHTML='请检查参与试算的门店及车辆输入，金额及数量须为非负数，最多两位小数。';$('poolResult').textContent='有数据待补齐';return}
 let remain=num('extra'),kg=num('kg'),volume=num('volume'),count=0,save=0,keep=0;
 const precise=v=>Math.round(v*100)/100;
 $('bill').innerHTML=stops.map(({id},i)=>{
  const name=$(id+'name').value||'门店 '+(i+1),v=k=>num(id+k);
  const time=precise(v('travel')+v('park')),cost=precise(v('price')+v('fee')),saved=precise(v('old')-cost),margin=precise(v('price')*num('cut')/100+v('fee')-v('sub')-v('other'));
  const reasons=[];
  if(time>remain)reasons.push('超过余量 '+precise(time-remain)+' 分钟');
  if(kg<v('kg'))reasons.push('载重不足');
  if(volume<v('volume'))reasons.push('容积不足');
  if(saved<=0)reasons.push('门店未节省费用');
  if(margin<=0)reasons.push('平台留存非正');
  const ok=!reasons.length;
  if(ok){remain=precise(remain-time);kg=precise(kg-v('kg'));volume=precise(volume-v('volume'));count++;save+=saved;keep+=margin}
  const result=ok?'可询价':reasons.join('、');
  bills.push([name,v('dist'),v('travel'),v('park'),time,v('kg'),v('volume'),v('old'),v('price'),v('fee'),v('sub'),v('other'),num('cut'),saved,margin,result,remain,kg,volume]);
  return '<div class="box '+(ok?'billgood':'billbad')+'"><div class="flex between"><h3>'+esc(name)+'</h3><b>'+(ok?'可询价':'暂不接单')+'</b></div><p>距原路线 '+v('dist')+' km，增驶 '+v('travel')+' + 停靠 '+v('park')+' = '+time+' 分钟。</p><p>'+(ok?'满足当前限制，尚余 '+remain+' 分钟。':result+'。')+'</p><p class="hint">送到价 '+money(cost)+'，门店节省 '+money(saved)+'，平台留存 '+money(margin)+'。</p></div>'
 }).join('')||'请选择左侧门店或新增停靠点。';
 $('poolResult').innerHTML='<h2>'+count+' / '+stops.length+' 家可继续询价</h2><div class="subgrid">'+[[remain+' 分钟','剩余时间'],[kg+' kg','剩余载重'],[volume+' m³','剩余容积'],[money(save),'门店合计节省'],[money(keep),'平台合计留存']].map(([n,l])=>'<div><div class="big">'+n+'</div><small>'+l+'</small></div>').join('')+'</div>'
}
function resetPool(){
 $('truckSettings').innerHTML=field('extra','时间余量（分钟）',12)+field('kg','余载（kg）',80)+field('volume','余量（m³）',1.2)+field('cut','佣金率（%）',3,100);
 $('stops').innerHTML='';stopCount=0;addStop('门店甲',.4,22,false);addStop('门店乙',1.5,4,false)
}
$('savePool').onclick=()=>saveCSV([['门店','距线路km','增驶分钟','停靠分钟','合计分钟','重量kg','体积m³','原送到价','新货值','配送费','补贴','其他支出','佣金%','门店节省','平台留存','试算结论','剩余分钟','余载kg','余量m³'],...bills],'顺路拼单试算');
$('moreStop').onclick=()=>addStop('新增门店 '+(stopCount+1),0,0);
$('poolReset').onclick=resetPool;
$('oldCalc').oninput=calcPool;resetPool();


// Industry suggestions are search terms, never assertions about an individual store's inventory.
// Each material has a dedicated keyword and an optional broader supplier category.
const industries=[
 ['五金与机械',['螺丝螺母','紧固件','五金店'],['轴承','轴承','机电配件'],['铝型材','铝型材','铝材'],['齿轮与皮带','传动配件','机电配件'],['工具耗材','五金工具','五金店']],
 ['茶饮与咖啡',['奶茶原料','奶茶原料批发','饮品原料','茶叶批发'],['咖啡豆','咖啡豆批发','咖啡原料'],['杯子杯盖','一次性餐具','食品包装','塑料包装'],['鲜奶乳品','乳制品批发','牛奶批发','奶品店'],['茶叶','茶叶批发','茶叶市场']],
 ['烘焙与甜品',['烘焙原料','烘焙原料','烘焙用品'],['奶油黄油','乳制品批发','烘焙原料'],['面粉','面粉批发','粮油批发'],['蛋糕盒','蛋糕包装','食品包装'],['巧克力','巧克力原料','烘焙原料']],
 ['餐饮与快餐',['蔬果','蔬菜批发','农贸市场'],['冻品肉类','冻品批发','肉类批发'],['米面粮油','粮油批发','粮油店'],['调味品','调味品批发','副食品批发'],['外卖餐盒','一次性餐具','食品包装']],
 ['电子与创客',['电子元件','电子元器件','电子配件'],['线材接头','接插件','电线电缆'],['开发板','电子市场','电子元器件'],['电机','电机配件','机电配件'],['螺丝紧固件','紧固件','五金店']],
 ['服装与缝纫',['面料','布料批发','布料市场'],['纽扣拉链','服装辅料','拉链'],['缝纫线','缝纫线','缝纫用品'],['衬布','衬布','服装辅料'],['包装袋','塑料包装','包装材料']],
 ['装修与木作',['板材','木材市场','板材'],['门窗五金','五金建材','五金店'],['油漆涂料','涂料','油漆店'],['管材','水暖器材','管材'],['电线','电线电缆','电工器材']],
 ['汽修与养护',['汽车配件','汽车配件','汽配城'],['轮胎','轮胎批发','轮胎店'],['机油','润滑油','汽配店'],['蓄电池','汽车电瓶','蓄电池'],['刹车片','刹车片','汽车配件']],
 ['花艺与礼品',['鲜切花','鲜花批发','花卉市场'],['花器','花盆批发','花卉用品'],['丝带包装','包装材料','礼品包装'],['绿植','园艺批发','花木市场']],
 ['电商与打包',['纸箱','纸箱厂','纸箱包装'],['气泡膜','气泡膜','包装材料'],['封箱胶带','胶带批发','包装材料'],['标签耗材','标签印刷','办公耗材']],
 ['海鲜与水产',['活鲜虾蟹','水产批发','海鲜市场'],['冰鲜鱼类','海鲜批发','冻品批发'],['贝类生蚝','水产市场','海鲜水产'],['保鲜冰块','制冰厂','冰块批发'],['泡沫保温箱','泡沫箱','包装材料']]
];
let sdkReady;
async function loadMapAPI(){
 if(window.AMap?.Map)return;
 if(!sdkReady)sdkReady=(async()=>{
  const cfg=await (await fetch(portable?mapURL('/maps/config'):'/api/config',{signal:AbortSignal.timeout(10000)})).json();
  if(!cfg.amapEnabled||!cfg.amapJsKey)throw Error('请配置高德 JS Key 与安全密钥');
  window._AMapSecurityConfig={serviceHost:mapURL('/_AMapService')};
  await new Promise((resolve,reject)=>{
   const s=document.createElement('script');
   const timeout=setTimeout(()=>{s.remove();reject(Error('高德地图加载超时'))},15000);
   s.onload=()=>{clearTimeout(timeout);window.AMap?.Map?resolve():reject(Error('未能初始化高德地图'))};
   s.onerror=()=>{clearTimeout(timeout);reject(Error('高德地图加载失败'))};
   s.src='https://webapi.amap.com/maps?v=2.0&key='+encodeURIComponent(cfg.amapJsKey);
   document.head.append(s)
  })
 })();
 try{await sdkReady}catch(e){sdkReady=null;throw e}
}
function zoomButtons(id,getMap,fit){
 for(const [suffix,dir] of [['Plus',1],['Minus',-1]])$(id+suffix).onclick=()=>{
  const map=getMap();if(map)map.setZoom(Math.min(19,Math.max(3,map.getZoom()+dir)),true)
 };
 $(id+'Fit').onclick=fit
}
zoomButtons('work',()=>amap,()=>{lastFit='';if(scene.enabled()){amap?.setRotation(0,true);scene.camera()}draw()});
const market={center:first.slice(),label:defaultPlace,material:0,custom:'',started:false,picking:false,raw:[],list:[],selected:-1,overlay:[],pins:[],seq:0};
let shopMap,searchAbort,marketLoading=false;
window.addEventListener('load',()=>{if(current==='discover'||current==='pool'||current==='site')requestAnimationFrame(()=>window.scrollTo(0,0))});
const industry=()=>industries[+$('industry').value];
$('industry').innerHTML=industries.map(([name],i)=>'<option value="'+i+'">'+name+'</option>').join('');
function drawMaterials(){
 const labels=['综合推荐',...industry().slice(1).map(x=>x[0])];
 const order=[...new Set([0,...(profile?.order||[]),...labels.keys()])];
 $('materials').innerHTML=order.map(i=>'<button class="mini" data-mat="'+i+'" aria-pressed="'+(market.material===i&&!market.custom)+'">'+labels[i]+'</button>').join('');
 if(market.custom)$('materials').insertAdjacentHTML('beforeend','<span class="tag warm">自定义 · '+esc(market.custom)+'</span>')
}
function keywords(){
 if(market.custom)return [market.custom];
 if(!market.material&&profile&&profile.g===+$('industry').value)return profileTerms();
 if(!market.material&&+$('industry').value===1)return ['奶茶原料批发','咖啡豆批发','一次性餐具','茶叶批发'];
 const list=industry();
 if(market.material)return [...new Set(list[market.material].slice(1))];
 return [...new Set([...list.slice(1,4).map(group=>group[1]),list[1][2]])].slice(0,4)
}
function enterMarket(){
 if(portable){drawMaterials();market.started=true;showGuestMap(guest.term);return}
 drawMaterials();
 if(!market.started){market.started=true;fetchMarket()}
 else{showShop();if(shopMap)requestAnimationFrame(()=>{shopMap.resize?.();fitShops()})}
}
function findMore(q){
 if(!confirm('将当前出发点与对应的商家检索词提交给高德，查找可联系的店铺。继续吗？'))return;
 if(portable){guest.local=false;guest.term=''}
 const mapByMat=[[/螺丝|螺钉|紧固|螺母/i,0,1],[/轴承|608zz/i,0,2],[/杯盖|杯|吸管|pet/i,1,3],[/餐盒|饭盒/,3,5],[/电机/,4,4],[/电容|电阻|芯片|元件|元器件/,4,1],[/面粉/,2,3],[/纸箱/,9,1],[/虾|蟹|活鲜|水产|海鲜/,10,1],[/三文鱼|海鱼|冰鲜/,10,2],[/生蚝|扇贝|花甲|贝类|鲍鱼/,10,3],[/碎冰|冰块|制冰/,10,4],[/泡沫箱|保温箱/,10,5]];
 const hit=mapByMat.find(([re])=>re.test(q));
 if(profile){
  $('industry').value=profile.g;
  const exact=q?catalogs[profile.g].items.findIndex(([name])=>norm(name)===norm(q)):-1;
  const approx=q?industry().findIndex((g,i)=>i>0&&g.some(term=>norm(q).includes(norm(term)))):-1;
  market.material=exact>=0?exact+1:approx>0?approx:hit?.[1]===profile.g?hit[2]:0;
  market.custom=market.material?'':q.slice(0,50)
 }else{
  $('industry').value=hit?.[1]??0;market.material=hit?.[2]??0;market.custom=hit?'':q.slice(0,50)
 }
 $('customMaterial').value=market.custom;
 rememberCenter(origin,originName||'找料出发点 · '+F(origin,4));
 go('discover')
}
function resetMaterial(i=0){
 market.material=i;market.custom='';$('customMaterial').value='';drawMaterials();fetchMarket()
}
$('industry').onchange=()=>{if((profile||portable)&&profile?.g!==+$('industry').value)switchShop(profiles.get($('industry').value+'-0'));else resetMaterial()};
$('materials').onclick=e=>{const b=e.target.closest('[data-mat]');if(b)resetMaterial(+b.dataset.mat)};
$('marketRadius').onchange=()=>portable?showGuestMap(guest.term):fetchMarket();
$('customSearch').onsubmit=e=>{
 e.preventDefault();market.custom=$('customMaterial').value.trim();market.material=0;drawMaterials();fetchMarket()
};
$('refreshMarket').onclick=()=>fetchMarket();
$('phonesOnly').onchange=()=>{if(!marketLoading)renderShops()};
function cancelMarketPick(){
 market.picking=false;$('moveCenter').textContent='在地图选点';$('pinTip').hidden=true;
 if(shopMap)shopMap.setDefaultCursor('grab')
}
function setMarketCenter(p,label){
 if(!valid(p))return toast('无法识别该坐标，请换一个位置');
 rememberCenter(p,label);market.started=true;
 if($('modal').open)$('modal').close();
 cancelMarketPick();fetchMarket()
}
function rememberCenter(p,label){
 market.seq++;searchAbort?.abort();market.started=false;marketLoading=false;
 market.center=p.slice();market.label=label;$('centerName').textContent=label;
 $('chooseCenter').title=label+'，点击更换搜索位置'
}
$('moveCenter').onclick=()=>{
 if(!shopMap){toast('底图加载中，也可以按地址查找');return}
 if(market.picking){cancelMarketPick();return}
 market.picking=true;$('moveCenter').textContent='取消选点';$('pinTip').hidden=false;shopMap.setDefaultCursor('crosshair')
};
async function queryPOI(path,params,signal){
 const res=await fetch('/api/amap/'+path+'?'+new URLSearchParams(params),{signal:signal||AbortSignal.timeout(16000)});
 const data=await res.json();if(!res.ok||!Array.isArray(data.pois))throw Error(data.error||'高德未返回有效数据');
 return data.pois
}
function fullAddress(t){return [t.city,t.district,t.address].filter(Boolean).join(' · ')||'请在地图核对位置'}
function rankShops(answers,point,radius){
 const unique=[];
 for(const {keyword,pois} of answers)for(const s of pois){
  const p=String(s.location).split(',').map(Number);
  if(!s.name||!valid(p))continue;
  const metres=Math.round(1000*dist(point,p));if(metres>radius)continue;
  // Drop facilities that often share the shop's keyword or address.
  if(/停车场|停车位|公交站|地铁站|充电站|公共厕所|自动取款机|快递柜|售楼处|小区出入口/.test(s.name)||/交通设施服务|公共设施|金融保险服务|住宿服务/.test(s.type))continue;
  if(/餐饮服务|科教文化服务|体育休闲服务|风景名胜|医疗保健服务|政府机构/.test(s.type)&&!/原料|原材料|批发|供货|供应|加工厂|经销|生产厂/.test(s.name))continue;
  if(/(?:培训|体验馆|工作室|加盟中心|火锅店|小吃店|商务茶馆|茶楼|茶餐室|营业厅|酒店客房|餐厅|茶餐厅|公交车站|便利店|美食城)/.test(s.name)&&!/原料|批发|经销/.test(s.name))continue;
  const phones=(s.phones||[]).filter(t=>/^\+?\d{5,15}$/.test(t));
  const item=unique.find(v=>(v.id&&s.id===v.id)||(norm(v.name)===norm(s.name)&&(dist(v.p,p)<.065||(v.address&&v.address===s.address)))||(phones.some(t=>v.phones.includes(t))&&dist(v.p,p)<.035));
  if(item){
   item.hits=[...new Set([...item.hits,keyword])];
   item.phones=[...new Set([...item.phones,...phones])].slice(0,3);
  }else unique.push({...s,phones,p,metres,hits:[keyword]})
 }
 for(const v of unique){
  const specific=v.hits.some(k=>norm(v.name).includes(norm(k)));
  const wholesale=/批发|经销|原料|供应|加工厂|材料厂|生产厂|配送中心|水产市场|海鲜市场|制冰厂/.test(v.name);
  v.rank=Number(v.phones.length>0)*6+Number(wholesale)*.42+Math.min(3,v.hits.length-1)*.65+Number(specific)*.32-v.metres/radius
 }
 unique.sort((a,b)=>b.rank-a.rank||a.metres-b.metres);
 // Represent each requested material when possible. Preserve the preference for public phones.
 const ordered=[];
 for(const hasNumber of [true,false]){
  const candidates=unique.filter(v=>!!v.phones.length===hasNumber);
  for(const {keyword} of answers){
   const candidate=candidates.find(v=>v.hits.includes(keyword)&&!ordered.includes(v));
   if(candidate)ordered.push(candidate)
  }
  for(const v of candidates)if(!ordered.includes(v))ordered.push(v)
 }
 return ordered
}
async function fetchMarket(){
 if(portable)return showGuestMap();
 cancelMarketPick();
 const seq=++market.seq,terms=keywords(),radius=+$('marketRadius').value,point=market.center.slice();
 searchAbort?.abort();searchAbort=new AbortController();
 const signal=AbortSignal.any([searchAbort.signal,AbortSignal.timeout(18500)]);
 marketLoading=true;market.raw=[];market.list=[];market.selected=-1;market.failure='';
 $('widen').hidden=true;$('marketCount').textContent='查找商家中…';$('marketStatus').textContent='正在搜索 '+terms.join('、');
 $('marketList').innerHTML='<div class="panelWait">正在核对位置、商家名称和公开电话…</div>';
 $('sellerDetail').innerHTML='';$('marketMethod').textContent='';$('refreshMarket').disabled=true;
 if(shopMap)paintShops(true);else setupMap();
 const answers=await Promise.allSettled(terms.map(async (keyword,index)=>{
  if(index)await new Promise(done=>setTimeout(done,index*420));
  signal.throwIfAborted();
  const pois=await queryPOI('nearby',{keywords:keyword,location:point.join(','),radius},signal);
  return {keyword,pois}
 }));
 if(market.seq!==seq)return;
 const good=answers.filter(t=>t.status==='fulfilled').map(t=>t.value);
 if(!good.length)market.failure=answers[0]?.reason?.message?.startsWith('请先')?answers[0].reason.message:'本次未能连接高德搜索，请检查网络、配置与配额后重试。';
 else if(good.length<terms.length)market.failure='部分分类查询失败。';
 market.raw=rankShops(good,point,radius);
 market.at=clockText(Date.now());marketLoading=false;$('refreshMarket').disabled=false;
 $('marketMethod').textContent='本次检索词为 '+terms.join('、')+'。按原料分组推荐，优先有公开电话、匹配度高且距离近的商家，最多展示 10 家。高德商家信息仅作询价线索，请致电确认供货。';
 renderShops()
}
const distanceLabel=v=>v.metres>=1000?(v.metres/1000).toFixed(2)+' km':v.metres+' m';
const telIcon='<svg class="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h3l2 5-2 2a14 14 0 0 0 5 5l2-2 5 2v3a3 3 0 0 1-3 3A17 17 0 0 1 3 6a3 3 0 0 1 3-3Z"/></svg>';
function callLinks(v,short){
 if(!v.phones.length)return '<span class="hint">高德未提供可拨电话</span>';
 const numbers=short?v.phones.slice(0,1):v.phones;
 return numbers.map(t=>'<a href="tel:'+t+'" aria-label="拨打 '+esc(v.name)+' 公开电话 '+t+'" class="'+(short?'inlinePhone':'btn primary')+'">'+telIcon+(short?'':'拨打 ')+t+'</a>').join('')+(short&&v.phones.length>1?'<span class="hint"> 共 '+v.phones.length+' 个号码</span>':'')
}
$('widen').onclick=()=>{$('marketRadius').selectedIndex++;fetchMarket()};
function renderShops(){
 const pool=market.raw.filter(v=>!$('phonesOnly').checked||v.phones.length);
 market.list=pool.slice(0,10);market.selected=market.list.length?0:-1;
 const n=market.list.length,tel=market.list.filter(v=>v.phones.length).length;
 $('widen').hidden=!(n>0&&n<10&&num('marketRadius')<20000);
 $('widen').textContent='扩大至 '+(num('marketRadius')===3000?5:num('marketRadius')===5000?10:20)+' 公里';
 $('marketCount').textContent=n?'推荐 '+n+' 家':'暂无推荐';
 $('marketStatus').textContent=(market.failure?market.failure+' ':'')+(n?tel+' 家有电话 · '+market.at+' 高德查询':'');
 const list=$('marketList');list.scrollTop=0;
 if(!n){
  const filtered=market.raw.length>0,more=num('marketRadius')<20000;
  list.innerHTML='<div class="stack panelWait"><p>'+(filtered?'附近有商家，但暂未拿到可拨电话。':market.failure?'请稍后重试或直接在高德搜索。':'这个范围内未找到对应商家，试试其他原料或扩大范围。')+'</p>'+
  (filtered?'<button id="removeFilter">显示全部商家</button>':more&&!market.failure?'<button id="expandSearch">扩大搜索半径</button>':'')+
  '<a class="btn" target="_blank" rel="noreferrer" href="https://uri.amap.com/search?keyword='+encodeURIComponent(keywords()[0])+'&center='+market.center.join(',')+'&radius='+num('marketRadius')+'&src=locchain">前往高德搜索 ↗</a></div>';
  if($('removeFilter'))$('removeFilter').onclick=()=>{$('phonesOnly').checked=false;renderShops()};
  if($('expandSearch'))$('expandSearch').onclick=()=>{$('marketRadius').selectedIndex++;fetchMarket()}
 }else{
  list.innerHTML=market.list.map((v,i)=>'<article class="shopItem" data-shop="'+i+'"><button class="shopSelect" aria-pressed="'+(i===0)+'" data-shopid="'+i+'"><span class="shopNum">'+(i+1)+'</span><span class="shopName">'+esc(v.name)+'</span><span class="distance">'+distanceLabel(v)+'</span></button><p class="shopStreet"><b>'+esc(v.hits[0])+'</b> · '+esc(v.address||fullAddress(v))+'</p><div class="shopTel">'+callLinks(v,true)+'</div></article>').join('');
  list.querySelectorAll('.shopItem').forEach(el=>el.onclick=e=>{if(!e.target.closest('a'))selectShop(+el.dataset.shop,'list')})
 }
 showShop();paintShops(true)
}
function showShop(){
 const r=market.list[market.selected],el=$('sellerDetail');
 if(!r){el.innerHTML='';return}
 el.innerHTML='<div class="flex between"><h2>'+(market.selected+1)+' · '+esc(r.name)+'</h2><span class="tag warm">库存待核实</span></div>'+
 '<p>'+esc(fullAddress(r))+'　·　直线 '+distanceLabel(r)+'</p><p class="hint">命中检索词　'+esc(r.hits.join('、'))+'</p><div class="flex shopActions">'+callLinks(r,false)+(r.phones.length?'<button id="copyPhone">复制号码</button>':'')+marker(r.p,r.name,'高德查看')+'</div>';
 const add=document.createElement('button');
 add.id='addShop';add.className='primary';
 add.textContent=knownShop(r.name,r.p)>=0?'已在我的货源（去编辑）':'加入我的货源';
 add.onclick=()=>{
  const existing=knownShop(r.name,r.p);
  if(existing>=0)return edit(existing,null,showShop);
  edit(-1,{name:r.name,p:r.p,mat:market.custom||(market.material?industry()[market.material][0]:r.hits[0]),
   phone:r.phones[0]||'',place:r.address||fullAddress(r)},showShop)
 };
 el.querySelector('.shopActions').append(add);
 if($('copyPhone'))$('copyPhone').onclick=async()=>{
  try{await navigator.clipboard.writeText(r.phones.join('\n'));toast('已复制公开电话')}catch{dialog('商家公开电话','<textarea aria-label="公开电话" id="dialText" readonly>'+r.phones.join('\n')+'</textarea>');$('dialText').select()}
 }
}
function selectShop(index,source){
 if(!market.list[index])return;
 market.selected=index;
 const list=$('marketList');
 list.querySelectorAll('.shopSelect').forEach((b,i)=>b.setAttribute('aria-pressed',i===index));
 if(source==='map'){
  const item=list.children[index];list.scrollTop+=item.getBoundingClientRect().top-list.getBoundingClientRect().top-5
 }
 showShop();paintShops(false);
 if(shopMap&&source==='list')shopMap.setZoomAndCenter(Math.max(15.5,shopMap.getZoom()),market.list[index].p,true);
 if(innerWidth<=940&&source==='list')$('marketPlot').scrollIntoView({block:'start'})
}
let mapPending=false;
async function setupMap(){
 if(mapPending||shopMap)return;
 mapPending=true;$('industryZoom').hidden=true;$('mapStatus').hidden=false;$('mapStatus').textContent='正在加载高德底图…';
 try{
  await loadMapAPI();
  shopMap=new AMap.Map('realMap',{viewMode:'2D',zoom:13,center:market.center,zooms:[3,19],dragEnable:true,zoomEnable:true,scrollWheel:true,doubleClickZoom:true,touchZoom:true});
  for(const event of ['complete','zoomend','moveend','resize'])shopMap.on(event,arrangePins);
  shopMap.on('click',ev=>{
   if(!market.picking)return;
   const p=[ev.lnglat.getLng(),ev.lnglat.getLat()];setMarketCenter(p,'地图选点 · '+F(p,4))
  });
  $('industryZoom').hidden=false;$('mapStatus').hidden=true;paintShops(true)
 }catch(e){
  $('mapStatus').innerHTML='<p>'+esc(e.message)+'。可先使用商家列表。</p><button id="mapRetry">重试底图</button>';
  $('mapRetry').onclick=setupMap
 }finally{mapPending=false}
}

// Place nearby labels in separate hit areas. Coordinates and distance calculations stay unchanged.
let pinFrame=0,leaders=[];
function arrangePins(){
 cancelAnimationFrame(pinFrame);
 pinFrame=requestAnimationFrame(()=>{
  if(!shopMap||current!=='discover')return;
  const w=$('realMap').clientWidth,h=$('realMap').clientHeight;
  if(!w||!h)return;
  if(leaders.length)shopMap.remove(leaders);
  leaders=[];
  const pixel=p=>shopMap.lngLatToContainer(new AMap.LngLat(p[0],p[1]));
  const used=[pixel(market.center)];
  market.list.forEach((v,i)=>{
   const marker=market.overlay[i+1],pt=pixel(v.p);
   if(!marker||pt.x<0||pt.x>w||pt.y<0||pt.y>h)return;
   let chosen;
   for(let r=0;r<=160&&!chosen;r+=16){
    for(let j=0;j<16;j++){
     const angle=Math.PI*j/8,dx=Math.round(r*Math.cos(angle)),dy=Math.round(r*Math.sin(angle));
     const x=pt.x+dx,y=pt.y+dy-24;
     if(x<23||x>w-24||y<25||y>h-46||(x>w-84&&y<181))continue;
     if(used.every(pos=>Math.hypot(x-pos.x,y-pos.y)>=47)){chosen={x,y,dx,dy};break}
     if(!r)break
    }
   }
   if(!chosen){marker.setOffset(new AMap.Pixel(0,0));return}
   used.push(chosen);marker.setOffset(new AMap.Pixel(chosen.dx,chosen.dy));
   if(chosen.dx||chosen.dy){
    const end=shopMap.containerToLngLat(new AMap.Pixel(chosen.x,chosen.y));
    leaders.push(new AMap.Polyline({path:[v.p,end],strokeColor:'#354053',strokeWeight:2,strokeOpacity:.75,bubble:false}),
     new AMap.CircleMarker({center:v.p,radius:4,fillColor:'#354053',fillOpacity:1,strokeColor:'#fff',strokeWeight:1,bubble:false}))
   }
  });
  if(leaders.length)shopMap.add(leaders)
 })
}
function fitShops(){
 if(!shopMap||!market.overlay.length)return;
 if(market.list.length)shopMap.setFitView(market.overlay,true,[54,74,62,48],16);
 else shopMap.setZoomAndCenter(13,market.center,true);
 arrangePins()
}
function paintShops(fit){
 if(!shopMap)return;
 if(market.overlay.length)shopMap.remove(market.overlay);
 const center=new AMap.Marker({position:market.center,anchor:'center',bubble:false,zIndex:120,content:'<div class="centerMark" title="搜索中心"></div>'});
 const markers=market.list.map((v,i)=>{
  const active=market.selected===i;
  const m=new AMap.Marker({position:v.p,anchor:'bottom-center',bubble:false,zIndex:active?260:150-i,content:'<div class="shopMarker '+(active?'isSelected':'')+'" title="'+esc(v.name)+'">'+(i+1)+'</div>'});
  m.on('click',()=>selectShop(i,'map'));return m
 });
 market.overlay=[center,...markers];shopMap.add(market.overlay);if(fit)fitShops();else arrangePins()
}
zoomButtons('industry',()=>shopMap,fitShops);

// Public and file editions never depend on a loopback service or a visitor's API key.
const guest={local:false,term:'',timer:0};
function showGuestSources(){
 const demo=rows.length>0&&rows.every(s=>s.demo);
 $('showSamples').textContent=demo?'示例货源':'我的货源';
 $('guestMap').hidden=guest.local;
 $('guestResults').hidden=!guest.local;
 $('showAMap').setAttribute('aria-pressed',String(!guest.local));
 $('showSamples').setAttribute('aria-pressed',String(guest.local));
 $('chooseCenter').parentElement.hidden=guest.local;
 $('customSearch').hidden=$('materials').parentElement.hidden=guest.local;
 $('marketRadius').parentElement.hidden=guest.local;
 $('guestSummary').textContent=guest.local?(demo?'虚构示例，仅供试用':'仅显示本页登记的货源'):'在高德商家详情中查看公开电话，出发前请确认库存。';
 if(!guest.local)return;
 const list=rows.map(r=>({...r,distance:dist(r.p,origin)})).sort((a,b)=>a.distance-b.distance);
 $('guestCount').textContent=list.length+' 条货源';
 $('guestCountNote').textContent=list.length?'按距找料出发点的直线距离排序':'可在“我的货源”登记或恢复示例';
 $('guestCards').innerHTML=list.map((r,i)=>'<article class="guestItem"><div class="flex between"><h2>'+esc(r.name)+'</h2><span class="tag warm">'+(r.demo?'示例 · ':'')+esc(r.kind)+'</span></div><p>'+esc(r.mat)+'</p><small>'+r.distance.toFixed(2)+' 公里　'+(r.qty===null?'库存待确认':'登记数量 '+r.qty)+'　'+(r.prep===null?'备货待确认':'备货 '+r.prep+' 分钟')+'</small><div class="flex"><button data-row="'+i+'">查看与询货</button>'+(r.phone&&!r.demo?'<a href="tel:'+esc(r.phone)+'">拨打授权电话</a>':'')+'</div></article>').join('')||'<button id="emptyRegistry">管理货源</button>';
 $('guestCards').onclick=e=>{
  if(e.target.id==='emptyRegistry')return go('registry');
  const btn=e.target.closest('[data-row]');if(!btn)return;
  const r=list[+btn.dataset.row];$('q').value=r.mat;$('qty').value=1;$('kind').value='全部';pick=r.id;go('find');
  $('detail').scrollIntoView({block:'nearest'})
 }
}
function showGuestMap(term,refresh=false){
 showGuestSources();
 if(guest.local)return;
 const terms=keywords();
 guest.term=terms.includes(term)?term:terms[0];
 $('termTabs').innerHTML=terms.map((s,i)=>'<button type="button" data-word="'+i+'" aria-pressed="'+(s===guest.term)+'">'+esc(s)+'</button>').join('');
 const keyword=guest.term,[lng,lat]=market.center;

 const map=new URLSearchParams({keyword,lng,lat,platform:'pc',src:'puliantong'});
 const details=new URLSearchParams({keyword,src:'puliantong',view:'list',callnative:'0'});
 map.set('radius',$('marketRadius').value);map.set('name',market.label);
 details.set('center',lng+','+lat);
 const city=market.label.split(' · ')[0];
 if(guestCities.some(c=>c[0].startsWith(city+' · ')))details.set('city',city);
 $('moreMap').href='https://uri.amap.com/search?'+details;
 $('guestTip').textContent='按搜索中心周边 '+($('marketRadius').value/1000)+' 公里检索。结果由高德提供。若地图空白或提示验证，请点“在高德看详情”。';
 const url='https://www.amap.com/ssr/embed/search?'+map;
 const box=$('mapFrame'),wait=$('guestWait'),offline=$('guestOffline');
 if(!refresh&&navigator.onLine&&box.firstChild?.src===url)return;
 clearTimeout(guest.timer);box.replaceChildren();offline.hidden=navigator.onLine;wait.hidden=!navigator.onLine;
 if(!navigator.onLine)return;
 const frame=document.createElement('iframe');
 frame.title='高德地图 · '+keyword;frame.referrerPolicy='strict-origin-when-cross-origin';
 frame.allowFullscreen=true;
 const done=()=>{if(frame.isConnected){clearTimeout(guest.timer);wait.hidden=true}};
 frame.onload=done;
 frame.onerror=()=>{if(frame.isConnected){done();frame.remove();offline.hidden=false}};
 guest.timer=setTimeout(done,9000);
 frame.src=url;box.append(frame)
}
const guestCities=[
 ['广州 · 天河体育中心',...first],['深圳 · 华强北',114.086,22.547],['佛山 · 祖庙',113.113,23.027],
 ['北京 · 中关村',116.316,39.984],['上海 · 人民广场',121.475,31.233],['杭州 · 武林广场',120.165,30.274],
 ['成都 · 春熙路',104.081,30.657],['武汉 · 光谷广场',114.398,30.506],['重庆 · 解放碑',106.577,29.558]
];
// Both pickers use real coordinates. An unfinished search never moves the active point.
async function locationRequest(path,body,signal){
 const res=await fetch(mapURL('/maps/'+path),{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},credentials:'omit',body,signal});
 const data=await res.json();
 if(!res.ok||data.error)throw Error('位置服务暂不可用');
 return data
}
async function placeCandidates(query,signal){
 if(portable)return (await locationRequest('places',JSON.stringify({query}),signal)).items;
 const pois=await queryPOI('centers',{keywords:query},signal);
 return pois.map(o=>({name:o.name,p:o.location.split(',').map(Number),area:fullAddress(o)}))
}
async function locateDevice(signal){
 if(!window.isSecureContext||!navigator.geolocation)throw Error('当前环境无法定位，请使用安全连接或搜索地点。');
 const {coords}=await new Promise((resolve,reject)=>{
  navigator.geolocation.getCurrentPosition(resolve,err=>reject(Error(err.code===1?'未获定位权限，可在浏览器中允许定位或手动搜索。':'未能获取位置，请重试或搜索地点。')),{enableHighAccuracy:true,timeout:10000,maximumAge:60000})
 });
 signal.throwIfAborted();
 const gps=[coords.longitude,coords.latitude];
 if(!valid(gps))throw Error('当前位置超出支持范围，请手动选择地点。');
 // 浏览器返回 GPS 坐标，转换成功后才能与高德地点一起计算。
 try{
  const {p}=await locationRequest('locate',gps.map(v=>v.toFixed(6)).join(','),signal);
  if(!Array.isArray(p)||!valid(p))throw Error();
  return {p,accuracy:Math.ceil(coords.accuracy)}
 }catch{throw Error('未能转换为高德坐标，请联网重试或手动选择地点。')}
}
function chooseLocation(forMarket=false,startLocate=false,forShop=false){
 const modal=$('modal'),point=forMarket?market.center:origin;
 const label=forMarket?market.label:$('locTitle').textContent;
 const use=forShop?'用于备选铺位，不更改出发点':forMarket?'用于查找附近供应商':current==='home'?'同步用于找料、选址比较和附近供应商':'用于找料和选址比较';
 dialog(forShop?'添加备选铺位':forMarket?'更换搜索位置':'设置出发点',
  '<div class="locationPicker stack" id="locationPicker">'+
  '<div class="locationNow"><div><small>'+(forShop?'当前出发点':label===defaultPlace?'广州 · 示范点':'已选位置')+'</small><b>'+esc(label===defaultPlace?'天河体育中心附近':label)+'</b></div><button type="button" id="locateMe"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg>定位到我</button></div>'+
  '<form id="placeForm"><label for="where">搜索城市和地点</label><div class="locationSearch"><input id="where" type="search" enterkeyhint="search" autocomplete="off" maxlength="48" placeholder="如 广州图书馆" aria-describedby="whereHint" aria-controls="centerOptions"><button class="primary">搜索</button></div>'+
  '<p class="hint" id="whereHint">地名由高德检索，选中后'+use+'。点击定位将请求授权并由高德转换坐标。</p></form>'+
  '<p id="whereState" class="hint" role="status" aria-live="polite"></p><div id="centerOptions" class="stack"></div>'+
  (forMarket?'<button id="useOrigin">使用找料出发点</button>':'')+
  '<details><summary>选择常用地标</summary><div class="flex" id="guestPlaces"></div></details>'+
  '<details><summary>手动输入高德坐标（GCJ-02）</summary><form id="originForm" class="stack"><div class="cols"><label>经度<input id="lng" required inputmode="decimal" value="'+point[0].toFixed(6)+'"></label><label>纬度<input id="lat" required inputmode="decimal" value="'+point[1].toFixed(6)+'"></label></div><p id="coordError" role="alert" class="error"></p><button>确认坐标</button></form></details>'+(forShop?shopForm(null):'')+'</div>');
 const picker=$('locationPicker'),field=$('where'),options=$('centerOptions'),status=$('whereState'),locate=$('locateMe');
 let timer,request,chosen;
 const active=()=>modal.open&&picker.isConnected;
 if(forShop)$('siteShopForm').onsubmit=e=>{
  e.preventDefault();if(!chosen)return;
  modal.close();saveShop(chosen,$('siteShopName').value.trim(),$('siteShopRent').value)
 };
 function clear(){
  clearTimeout(timer);request?.abort();options.replaceChildren();status.textContent='';locate.disabled=false
 }
 modal.addEventListener('close',clear,{once:true});
 function select(p,name){
  if(!active()||!valid(p))return;
  clear();
  if(forShop){
   chosen=p.slice();$('chosenShop').textContent='已选 '+name+' · '+F(p,5);
   $('saveSiteShop').disabled=false;$('siteShopName').focus();return
  }
  if(forMarket)return setMarketCenter(p,name);
  origin=p.slice();originName=name;pick=null;focusSupplier=null;lastFit='';
  if(current==='home'){rememberCenter(origin,name);guest.local=false}
  modal.close();render()
 }
 function option({name,p,area}){
  const b=document.createElement('button');b.type='button';b.className='placeChoice';
  b.innerHTML='<b>'+esc(name)+'</b><small>'+esc(area||F(p,5))+'</small>';
  b.onclick=()=>select(p,name);options.append(b)
 }
 function search(immediate){
  clear();
  if(forShop){chosen=null;$('saveSiteShop').disabled=true;$('chosenShop').textContent='请先选择地点或确认坐标。'}
  const query=field.value.trim();
  if(!query)return;
  if(/^[\d.,，\s-]+$/.test(query)){
   const p=query.split(/[,，\s]+/).map(Number);
   if(valid(p))option({name:'自选坐标 · '+F(p,4),p,area:'点击使用此高德坐标'});
   else status.textContent='请按经度、纬度顺序填写高德坐标。';
   return
  }
  if(query.length<2){status.textContent='请输入至少两个字，例如“广州塔”。';return}
  const task=request=new AbortController();
  const run=async()=>{
   if(!active()||task.signal.aborted)return;
   status.textContent='正在查询高德地点…';
   try{
    const hits=await placeCandidates(query,AbortSignal.any([task.signal,AbortSignal.timeout(15000)]));
    if(!active()||task.signal.aborted)return;
    const seen=new Set();
    for(const hit of hits){
     if(!hit?.name||!Array.isArray(hit.p)||!valid(hit.p))continue;
     const key=hit.name+'|'+hit.p.join(',');
     if(seen.has(key))continue;
     seen.add(key);option(hit);if(seen.size===6)break
    }
    status.textContent=seen.size?'找到 '+seen.size+' 个高德地点，请核对地址后选择。':'未找到匹配地点，请加上城市名或换一个地标。'
   }catch{if(active()&&!task.signal.aborted)status.textContent='高德地点查询暂不可用，请重试或使用下方地标、坐标。'}
  };
  if(immediate)run();else timer=setTimeout(run,400)
 }
 field.oninput=e=>e.isComposing?clear():search(false);
 field.oncompositionend=()=>search(false);
 $('placeForm').onsubmit=e=>{e.preventDefault();search(true)};
 locate.onclick=async()=>{
  clear();field.value='';locate.disabled=true;status.textContent='正在定位，请允许浏览器访问位置…';
  const task=request=new AbortController();
  try{
   const {p,accuracy}=await locateDevice(AbortSignal.any([task.signal,AbortSignal.timeout(26000)]));
   if(!active()||task.signal.aborted)return;
   select(p,'我的位置');
    toast((forShop?'已选中我的位置':'已使用我的位置')+(accuracy>0?' · 定位精度约 '+accuracy+' 米':''))
  }catch(e){
   if(active()&&!task.signal.aborted)status.textContent=e.message
  }finally{if(!task.signal.aborted)locate.disabled=false}
 };
 if(forMarket)$('useOrigin').onclick=()=>select(origin,originName||'找料出发点 · '+F(origin,4));
 for(const [name,x,y] of guestCities){
  const b=document.createElement('button');b.type='button';b.textContent=name;
  b.onclick=()=>select([x,y],name);$('guestPlaces').append(b)
 }
 $('originForm').onsubmit=e=>{
  e.preventDefault();
  const p=[+$('lng').value,+$('lat').value];
  if(!valid(p)){$('coordError').textContent='请核对经度和纬度。';return}
  select(p,'自选坐标 · '+F(p,4))
 };
 if(startLocate)locate.click()
}
$('chooseCenter').onclick=()=>chooseLocation(true);
$('myPos').onclick=()=>chooseLocation(true,true);
function guestRoute(r){
 return checkPickup(r,()=>fetch(mapURL('/maps/route'),{
  method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},credentials:'omit',
  body:JSON.stringify({from:origin,to:r.p,mode:pickupMode()}),signal:AbortSignal.timeout(17000)
 }))
}
function openGuestNavigation(r){
 const q=new URLSearchParams({from:origin.join(',')+',出发点',to:r.p.join(',')+','+(r.demo?'示例交接点':'交接点'),mode:({'4.5':'walk',12:'ride',25:'car'})[$('speed').value],coordinate:'gaode',src:'puliantong'});
 window.open('https://uri.amap.com/navigation?'+q,'_blank','noopener,noreferrer')
}
if(portable){
 $('operatorMap').hidden=$('operatorInfo').hidden=true;
 $('guestSwitch').hidden=false;
 $('registerGuest').onclick=()=>edit(-1,{guest:true,p:market.center,mat:guest.term});
 $('showSamples').onclick=()=>{guest.local=true;showGuestSources()};
 $('showAMap').onclick=()=>{guest.local=false;showGuestMap(guest.term)};
 $('termTabs').onclick=e=>{const b=e.target.closest('[data-word]');if(b)showGuestMap(keywords()[+b.dataset.word])};
 $('retryMap').onclick=()=>showGuestMap(guest.term,true);
 for(const event of ['online','offline'])window.addEventListener(event,()=>{if(current==='discover'&&!guest.local)showGuestMap(guest.term,true)})
}


// Rows here correspond to the material filter positions within industries.
// Examples carry a quantity and a counting unit. They never seed the live POI list.
const catalogs=[
 {
  shops:[['五金店',1,5,2],['机械加工厂',2,3,4]],
  items:[['M3×10 内六角螺丝',12,'颗'],['608ZZ 轴承',2,'个'],['2020 铝型材',4,'根'],['同步带',3,'条'],['切割片',8,'片']],
  related:/五金|机电|螺[丝母钉栓]|紧固|标准件|轴承|铝材|铝型材|齿轮|同步带|皮带|切割片|磨具|钻头|扳手|金属件|钢材/i,
  advice:'五金件先核对型号、尺寸和材质，重件拼单要检查车辆余载。'
 },
 {
  shops:[['奶茶店',1,3,4],['咖啡店',2,4,3],['茶叶店',5,3,1]],
  items:[['珍珠粉圆',5,'袋'],['咖啡豆',3,'袋'],['500ml PET 杯',200,'个'],['鲜牛奶',12,'瓶'],['茉莉绿茶',6,'袋']],
  related:/奶茶|饮品|茶饮|茶叶|红茶|绿茶|乌龙|茉莉|糖浆|粉圆|珍珠|奶精|咖啡|乳品|乳业|牛奶|鲜奶|奶粉|吸管|杯|果酱|果汁|包材|餐具|食品包装/i,
  advice:'鲜奶需核对冷藏条件与收货时段，杯具要确认容积和防压要求。'
 },
 {
  shops:[['面包店',3,2,1],['蛋糕店',2,4,5]],
  items:[['干酵母',4,'袋'],['淡奶油',6,'盒'],['高筋面粉',3,'袋'],['六寸蛋糕盒',20,'个'],['黑巧克力',5,'袋']],
  related:/烘焙|面粉|奶油|黄油|乳品|酵母|鸡蛋|砂糖|蛋糕|巧克力|可可|面包|食品包装|烤盘|烘培/,
  advice:'奶油和黄油要核对冷链条件，蛋糕盒按实际堆叠体积估算。'
 },
 {
  shops:[['快餐店',1,2,5],['餐馆',2,3,4],['外卖店',5,1,2]],
  items:[['番茄',6,'斤'],['冻鸡腿',8,'袋'],['大米',2,'袋'],['生抽',8,'瓶'],['外卖餐盒',100,'个']],
  related:/生鲜|农贸|蔬菜|蔬果|番茄|粮油|食材|大米|调料|调味|酱油|生抽|肉类|冻|鸡腿|海鲜|餐盒|一次性餐具|食品包装|农副产品/,
  advice:'蔬菜、冻品与常温用品分开核对配送条件，避开出餐高峰。'
 },
 {
  shops:[['电子维修店',1,2,3],['机器人工作室',4,3,5]],
  items:[['10kΩ 电阻',20,'个'],['杜邦线',10,'根'],['ESP32 开发板',2,'块'],['直流减速电机',2,'个'],['M3×10 内六角螺丝',12,'颗']],
  related:/电阻|电容|芯片|电机|开发板|电子|线材|电线|接插件|元器件|杜邦|单片机|螺丝|紧固|ESP32|传感器|电路板|焊锡/i,
  advice:'按封装、接口和电压复核零件，精密元件拼车要核对防静电包装。'
 },
 {
  shops:[['服装店',1,2,5],['裁缝店',3,1,4]],
  items:[['纯棉布',10,'米'],['隐形拉链',20,'条'],['缝纫线',8,'卷'],['粘合衬布',5,'米'],['服装包装袋',100,'个']],
  related:/面料|布料|棉布|衬布|拉链|纽扣|缝纫|服装|布匹|纺织|辅料|包装袋/,
  advice:'面料核对色号和批次，整卷运输需确认车厢长度和防潮条件。'
 },
 {
  shops:[['建材店',1,3,4],['木工坊',1,2,3]],
  items:[['多层板',6,'张'],['柜门铰链',12,'个'],['水性木器漆',2,'桶'],['PVC 水管',8,'根'],['铜芯电线',3,'卷']],
  related:/木材|板材|多层板|木器|门窗|五金|建材|铰链|水管|管材|涂料|油漆|水暖|电缆|电线|胶合板/i,
  advice:'板材和管材按最长边核对车厢，提前确认卸货区与进场时间。'
 },
 {
  shops:[['汽修店',1,3,5],['轮胎店',2,1,4]],
  items:[['机油滤芯',3,'个'],['205/55 R16 轮胎',4,'条'],['5W-30 机油',4,'桶'],['12V 蓄电池',2,'个'],['前轮刹车片',2,'套']],
  related:/汽配|汽车配件|汽修|轮胎|润滑油|机油|滤芯|蓄电池|电瓶|刹车|制动|汽车用品/,
  advice:'先核对车型与零件号，轮胎要确认规格、体积和可卸货时段。'
 },
 {
  shops:[['鲜花店',1,3,2],['绿植店',4,2,3]],
  items:[['红玫瑰',30,'支'],['玻璃花瓶',6,'个'],['花束包装纸',20,'张'],['绿萝',8,'盆']],
  related:/花卉|花材|花束|花艺|鲜花|玫瑰|花瓶|花盆|绿萝|绿植|花木|园艺|丝带|包装纸/,
  advice:'鲜花优先检查送达时间和保水条件，易碎花器需要单独包装。'
 },
 {
  shops:[['网店',1,2,3],['快递驿站',3,1,4]],
  items:[['三层纸箱',50,'个'],['气泡膜',3,'卷'],['封箱胶带',10,'卷'],['热敏标签纸',5,'卷']],
  related:/纸箱|纸盒|打包|气泡膜|胶带|包装|包材|标签|热敏纸|热敏标签|快递耗材/,
  advice:'纸箱和气泡膜优先核对剩余容积，按揽收截止时间预留卸货余量。'
 },
 {
  shops:[['水产档口',1,4,5],['海鲜餐厅',1,3,2],['海鲜冻品店',2,5,4]],
  items:[['基围虾',10,'斤'],['冰鲜三文鱼',6,'斤'],['生蚝',20,'斤'],['保鲜碎冰',5,'袋'],['加厚泡沫箱',15,'个']],
  related:/海鲜|水产|活鲜|冰鲜|冻品|冷链|鱼|虾|蟹|贝|蚝|鲍|螺|三文鱼|龙虾|基围虾|制冰|冰块|碎冰|泡沫箱|保温箱|供氧|增氧/,
  advice:'活鲜与冰鲜需核对加冰、增氧、保温箱密封和防漏水要求，优先避开高温和拥堵时段。'
 }
];
const profiles=new Map(),shopPreference='puliantong.shop.v1';
catalogs.forEach(({items,shops},g)=>{
 const group=document.createElement('optgroup');group.label=industries[g][0];
 for(const [s,[label,...order]] of [[industries[g][0],1,2,3],...shops].entries()){
  const key=g+'-'+s;
  profiles.set(key,{key,g,label,order,items:order.map(i=>items[i-1]),specific:s!==0});
  group.append(new Option(s?label:label+'（全行业）',key))
 }
 $('shopPick').append(group)
});
function readChoice(){
 const route=new URLSearchParams(location.search).get('shop');
 if(profiles.has(route)){
  try{localStorage.setItem(shopPreference,route);history.replaceState(null,'',location.pathname+location.hash)}catch{}
  return profiles.get(route)
 }
 try{return profiles.get(localStorage.getItem(shopPreference))||null}catch{return null}
}
let profile=readChoice();
const demoByShop=new Map(),reportByShop=new Map();
const shopKey=()=>profile?.key||'none';
const initialPresets=presets.map(row=>row.slice());
const originalSuggestions=[...document.querySelectorAll('[data-preset]')].map(el=>el.textContent);
const originalCases=[...document.querySelectorAll('[data-case]')].map(el=>el.textContent);
const originalSentence=$('sentence').placeholder;
function exampleText(){
 if(!profile)return originalSentence;
 const [name,qty,unit]=profile.items[0];return '30 分钟内要 '+qty+unit+' '+name
}
function updateShopPreview(){
 const p=profiles.get($('shopPick').value);
 $('shopPreview').textContent=p?'常用采购　'+p.items.map(x=>x[0]).join('、'):'';
 $('saveProfile').disabled=!p
}
function chooseShop(){
 $('shopTitle').textContent=profile?'切换行业或店型':'你经营什么店？';
 $('shopPick').value=profile?.key||'';$('skipProfile').textContent=profile?'清除选择':'先跳过';
 updateShopPreview();$('shopDialog').showModal()
}
function syncProfileRibbon(){
 $('profileRibbon').hidden=!profile||current==='home';
}
$('shopPick').onchange=updateShopPreview;
$('homeShop').onclick=$('changeShop').onclick=chooseShop;
$('closeProfile').onclick=()=>$('shopDialog').close();
$('skipProfile').onclick=()=>{
 $('shopDialog').close();
 if(profile)switchShop(null)
};
$('profileForm').onsubmit=e=>{
 e.preventDefault();const choice=profiles.get($('shopPick').value);
 if(!choice)return;
 $('shopDialog').close();switchShop(choice)
};
function profileTerms(p=profile){
 if(!p)return [];
 const group=industries[p.g];
 const keys=p.order.map(i=>group[i][1]);
 if(p.specific){
  // Include a broader keyword alongside the three priority material groups.
  keys.push(p.g===1&&p.order[0]===1?'茶叶批发':group[p.order[0]][2])
 }else if(p.g===1)keys.push('茶叶批发');
 else keys.push(group[1][2]);
 return [...new Set(keys)].slice(0,4)
}
function updateShopText(){
 const label=profile?.label;
 $('homeShopName').textContent=label||'选择行业';
 $('homeShop').dataset.empty=String(!profile);
 $('homeShop').title=label?'当前为'+label+'，点击切换行业':'选择行业或店型，定制推荐';
 $('profileLabel').textContent=label||'';
 $('profileHint').textContent=profile?'常用采购　'+profile.items.map(x=>x[0]).join('、'):'';
 syncProfileRibbon();
 $('scope').hidden=!profile;$('scopeOnly').checked=!!profile;
 $('scopeLabel').textContent='只分析与'+(label||'本行业')+'相关的货源';
 $('poolAdvice').hidden=!profile;$('poolAdvice').textContent=profile?label+' · '+catalogs[profile.g].advice:'';
 $('sentence').placeholder=exampleText();$('q').placeholder=profile?'如 '+profile.items[0][0]:'如 M3×10 内六角螺丝';
 document.querySelectorAll('[data-preset]').forEach((b,i)=>b.textContent=profile?profile.items[i][0]:originalSuggestions[i]);
 document.querySelectorAll('[data-case]').forEach((b,i)=>b.textContent=profile?profile.items[i][0]:originalCases[i]);
 const choices=profile?profile.items:initialPresets;
 presets.splice(0,presets.length,...choices.map(x=>x.slice(0,2)));
 $('industry').value=profile?.g??0;
 if(portable)guest.term='';
 $('customMaterial').value='';market.material=0;market.custom='';
 $('customMaterial').placeholder=profile?'搜索'+label+'所需的其他原料':'输入其他原材料或商家类型';
 drawMaterials();
}
function switchShop(next){
 if(next===profile)return;
 const isDemo=rows.length>0&&rows.every(s=>s.demo);
 if(isDemo)demoByShop.set(shopKey(),rows);
 profile=next;
 try{
  if(profile)localStorage.setItem(shopPreference,profile.key);
  else localStorage.removeItem(shopPreference)
 }catch{toast('当前浏览器无法保存偏好，本页仍可使用')}
 market.seq++;searchAbort?.abort();market.started=false;marketLoading=false;
 market.raw=[];market.list=[];market.selected=-1;market.failure='';
 cancelMarketPick();
 specialTask=null;updateShopText();task();showReport(reportByShop.get(shopKey())||null);
 if(isDemo)rows=demoByShop.get(shopKey())||makeExamples();
 siteShift=null;weightChanges.clear();selected=0;lastFit='';pick=null;
 $('sentence').value='';$('deadline').value=profile?30:20;
 table();setCase(0);
 if(!isDemo&&rows.length&&profile){
  const firstRow=rows.find(r=>r.mat&&inSector(r));if(firstRow){$('q').value=firstRow.mat;$('qty').value=1;render()}
 }
 if(current==='discover')enterMarket()
}
function inSector(s){
 if(!profile)return true;
 const text=s.mat||s.name;
 return catalogs[profile.g].related.test(text)||catalogs[profile.g].items.some(item=>norm(text).includes(norm(item[0])))
}
const filterSite=()=>profile&&$('scopeOnly').checked;
const siteRow=s=>s.active&&(!filterSite()||inSector(s));
$('scopeOnly').onchange=()=>{selected=0;siteShift=null;lastFit='';render()};
function scopeText(){
 if(!profile)return;
 const count=rows.filter(siteRow).length,total=rows.filter(s=>s.active).length;
 $('scopeInfo').textContent=filterSite()?'按物料或商家名称匹配，已勾选的 '+total+' 条中有 '+count+' 条参与。'+(count<2?'可取消筛选，或导入更多相关供应商。':''):'已纳入全部 '+total+' 条勾选货源。';
}
function populateShopExamples(sample){
 if(!profile)return sample;
 const sources=['同城余料 · 小林','东街供货点','南门供货点','环城供货点','中心仓库','同城余料 · 小周','西街供货点','北门供货点','新城供货点'];
 return sample.map((row,i)=>{
  const k=[0,0,0,1,1,1,2,2,0][i],mat=profile.items[k];
  const qty=Math.max(1,Math.floor(mat[1]*[1.5,12,.5,4,8,2,5,4,6][i]));
  return [sources[i],row[1],row[2],k,qty,row[5],row[6],['东侧服务台','东街店门口','南门服务站','园区接待台','仓库提货处','公共服务站','西街自提处','北门自提处','门店自提'][i],row[8]]
 })
}
updateShopText();


// Fixed case study from the user's shared Qianyu report. Aggregate data only.
// Do not merge these totals with the user's shop reports, the POI list or inventory.
const caseReport={
  "area": "广州天河体育中心周边",
  "center": "广州天河体育中心主点位",
  "date": "2026-12-21",
  "mode": "查询统计",
  "rows": [
    {
      "radiusKm": 3,
      "parts": 1544,
      "packaging": 30,
      "demand": null
    },
    {
      "radiusKm": 5,
      "parts": 2621,
      "packaging": 75,
      "demand": null
    },
    {
      "radiusKm": 10,
      "parts": 7984,
      "packaging": 512,
      "demand": null
    }
  ],
  "method": "根据千舆第六轮汇总。3、5 公里沿用围栏统计，10 公里采用地点快照按直线距离筛选。按地点 ID 去重，半径为累计范围。硬件包括五金、机电与电子类线索。包材为食品及包装大类中的名称匹配子集。",
  "limits": "10 公里围栏明细查询失败后改用快照。硬件按直线重算时，3、5 公里比围栏结果分别少 1、2 条。市场、档口及注册地可能重合。潜在采购点未查，库存和可售规格未经确认。仅作本地分析，公开发布前需核实授权。"
};
const caseMetrics={
  "broad": [
    245,
    491,
    2279
  ],
  "pickup": [
    {
      "id": "甲",
      "line": 1118,
      "road": 2037,
      "mins": 27.2
    },
    {
      "id": "乙",
      "line": 1132,
      "road": 1498,
      "mins": 20
    }
  ],
  "zones": [
    {
      "label": "林和",
      "drive": [
        95.8,
        164.5
      ],
      "min": [
        321,
        479
      ],
      "cover": [
        45.5,
        29.4
      ],
      "far": 12.8
    },
    {
      "label": "天平架",
      "drive": [
        114.5,
        128.1
      ],
      "min": [
        420,
        474
      ],
      "cover": [
        9.1,
        41.2
      ],
      "far": 10.5
    },
    {
      "label": "员村",
      "drive": [
        157,
        291.6
      ],
      "min": [
        448,
        689
      ],
      "cover": [
        0,
        0
      ],
      "far": 12.9
    }
  ],
  "stops": [
    [
      0.05,
      3.8
    ],
    [
      0.54,
      12.7
    ],
    [
      1.04,
      10.1
    ],
    [
      1.16,
      12.9
    ],
    [
      1.66,
      11.8
    ]
  ]
};
const study={tab:'supply',km:2,walking:1,frequency:0,budget:12};
const studyNames={supply:'第 1、6 轮 · 查询统计',pickup:'第 2 轮 · 步行路径规划',zones:'第 3 轮 · 提货频次模拟',stops:'第 4 轮 · 普通驾车模拟',audit:'第 5 轮 · 口径核对'};
const countText=n=>n===null?'未取得':n.toLocaleString('zh-CN');
const metric=(label,value,unit='',note='')=>'<div class="qMetric"><span>'+label+'</span><strong>'+value+(unit?'<em>'+unit+'</em>':'')+'</strong>'+(note?'<small>'+note+'</small>':'')+'</div>';
const studyNote=(title,detail)=>'<div class="qNote"><b>'+title+'</b><p>'+detail+'</p></div>';
const bars=(items,getValue,unit)=>{
 const maximum=Math.max(...items.map(getValue),1);
 return '<div class="qBars">'+items.map(r=>'<div class="qBarRow"><span>'+r.label+'</span><span class="qTrack"><i class="'+(r.best?'best':'')+'" style="width:'+100*getValue(r)/maximum+'%"></i></span><b>'+getValue(r).toFixed(1)+' '+unit+'</b></div>').join('')+'</div>'
};
const caseTable=(labels,items)=>'<div class="qTableWrap"><table><thead><tr>'+labels.map(k=>'<th>'+k+'</th>').join('')+'</tr></thead><tbody>'+items.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
function studyChoices(field,labels){
 const control=$('caseControls');
 labels.forEach((label,i)=>{
  const button=document.createElement('button');button.className='mini';button.textContent=label;
  button.setAttribute('aria-pressed',study[field]===i);
  button.onclick=()=>{study[field]=i;renderStudy();$('caseControls').children[i].focus({preventScroll:true})};
  control.append(button)
 })
}
function regionStudy(){
 const {rows}=caseReport,index=study.km,row=rows[index],broader=caseMetrics.broad[index];
 studyChoices('km',rows.map(r=>r.radiusKm+' 公里'));
 const more=index?row.packaging-rows[index-1].packaging:null;
 return '<h3>'+row.radiusKm+' 公里内有 '+countText(row.packaging)+' 条包材线索</h3>'+
 '<div class="qMetrics">'+metric('五金、机电与电子',countText(row.parts),'条','按高德地点 ID 去重')+
 metric('包装与餐具相关',countText(row.packaging),'条','食品及包装大类的子集')+
 metric('潜在采购点',countText(row.demand),'','未进行采购点查询')+'</div>'+
 caseTable(['累计半径','硬件线索','食品及包装大类','其中包材'],rows.map((r,i)=>[r.radiusKm+' 公里',countText(r.parts),countText(caseMetrics.broad[i]),'<b>'+countText(r.packaging)+'</b>']))+
 studyNote('怎样读这组数据',countText(broader)+' 条食品及包装线索中，名称与包材相关的有 '+row.packaging+' 条。'+(more===null?'这是最小的查询半径。':'比 '+rows[index-1].radiusKm+' 公里范围多 '+more+' 条记录。')+'三档均从同一中心累计，不能相加。地点记录不代表独立供应商、现货或采购订单。')+
 '<p class="hint">3、5 公里沿用围栏统计。10 公里明细查询失败后改用地点快照和直线距离筛选，边界存在差异。详见“数据核验”。</p>'
}
function walkingStudy(){
 studyChoices('walking',['按直线距离','按步行时间']);
 const walk=study.walking,[a,b]=caseMetrics.pickup;
 const data=[a,b].sort((x,y)=>walk?x.mins-y.mins:x.line-y.line);
 return '<h3>直线近 '+(b.line-a.line)+' 米，步行却多花 '+(a.mins-b.mins).toFixed(1)+' 分钟</h3>'+
 '<p>比较两个包材候选点。按'+(walk?'步行时间':'直线距离')+'排序，首选为候选'+data[0].id+'。</p>'+
 caseTable(['包材候选点','直线距离','步行路程','去程用时'],data.map((v,i)=>['候选'+v.id,v.line+' 米',v.road+' 米','<b>'+v.mins.toFixed(1)+' 分钟</b>']))+
 studyNote('赛场缺螺丝时，先排除来不及的路线','在已核对的螺丝和标准件样本中，最快步行去程约 50 分钟，超过 20 分钟时限。需求从 12 颗改成 25 颗不会改变路程，能否拆零和供足仍要询问。')+
 '<p class="hint">分享会话记录了 13 次步行算路。步行时间仅含去程，未计卖家回复、备货、交接和返程。骑行时间未取得。候选点已匿名化。</p>'
}
function zoneStudy(){
 const f=study.frequency;
 studyChoices('frequency',['每周 1 次','每周 7 次']);
 const zones=caseMetrics.zones.map(v=>({...v,km:v.drive[f]})).sort((x,y)=>x.km-y.km);
 zones[0].best=true;
 const [best,next]=zones;
 return '<h3>按每周往返路程，'+best.label+'比'+next.label+'少走 '+(next.km-best.km).toFixed(1)+' 公里</h3>'+
 '<p>假设有 6 个包材提货点，只改变第 4 个点的频次。当前该点每周提货 '+(f?7:1)+' 次，全部提货共 '+(f?17:11)+' 次。</p>'+
 bars(zones,v=>v.km,'公里 / 周')+
 caseTable(['考察片区','驾车时间 / 周','最远单程','2 公里内频次占比'],zones.map(v=>[v.label,v.min[f]+' 分钟',v.far.toFixed(1)+' 公里',v.cover[f].toFixed(1)+'%']))+
 studyNote(f?'路网和直线会给出不同首选':'提货频次会改变首选片区',f?'路网口径下，天平架每周 128.1 公里，林和 164.5 公里。原表直线值却是林和 84.3、天平架 85.9 公里，林和仍短 1.6 公里。这里按表中数字纠正了原文的直线结论。':'基准情景下，林和每周驾车往返最短。若只关心最远供应点，天平架的最远单程更短。切换到每周 7 次可查看排名变化。')+
 '<p class="hint">按普通驾车单程距离和用时乘 2 再按周频次加权。往返对称、合作关系与频次均为假设。租金、可租铺位和实际装卸条件尚未核验。</p>'
}
function stopStudy(){
 $('caseControls').innerHTML='<label class="budgetLine">时间余量<select id="timeBudget" aria-label="模拟时间余量">'+[8,10,12,15,16,17,18,20].map(n=>'<option value="'+n+'" '+(study.budget===n?'selected':'')+'>'+n+' 分钟</option>').join('')+'</select></label>';
 $('timeBudget').onchange=e=>{study.budget=+e.target.value;renderStudy();$('timeBudget').focus({preventScroll:true})};
 const records=caseMetrics.stops.map(([offset,drive],i)=>({id:'C'+(i+1),offset,drive,extra:Math.round((drive+5)*10)/10}));
 const eligible=records.filter(r=>r.extra<=study.budget);
 return '<h3>5 个候选点中，'+eligible.length+' 个满足时间条件</h3>'+
 '<p>按同一条模拟班车线路逐点试插，每次停靠按 5 分钟计算。'+(study.budget===12?'当前为千舆报告的 12 分钟余量。':'当前为本页调整后的试算，报告原始余量为 12 分钟。')+'</p>'+
 caseTable(['候选点','距线路','增驶','含停靠共增','时间判断'],records.map(r=>[r.id,r.offset.toFixed(2)+' km',r.drive.toFixed(1)+' 分',r.extra.toFixed(1)+' 分','<span class="tag '+(r.extra<=study.budget?'good':'warm')+'">'+(r.extra<=study.budget?'余 '+(study.budget-r.extra).toFixed(1):'超 '+(r.extra-study.budget).toFixed(1))+' 分</span>']))+
 studyNote('为什么距离近也可能接不了','C2 离原路线只有 0.54 公里，绕行和卸货合计要多花 17.7 分钟。按原设定，只有离路线最近的 C1 符合 12 分钟余量。该组未找到“更远却可拼”的实例。')+
 '<p class="hint">每次只增加一个停靠点，结果不能累加。C1 与其余候选的插入路段不同。只比较普通驾车时间，未核实货车通行、容积、载重和报价。</p>'
}
function auditStudy(){
 return '<h3>线索如何变成可用的供货点？</h3><p>广义两组按地点 ID 去重，共 7,984 + 2,279 − 5 = 10,258 条记录。这里的 5 是两组重合记录数，不能套用在包材子集上。</p>'+
 '<div class="qMetrics">'+metric('同名不同地点 ID','68','组','需核实是否属于同一主体')+metric('共用位置','447','组','涉及 2,675 条地点记录')+metric('市场和档口可能混计','246','条','仅为命名疑点，不直接扣除')+'</div>'+
 studyNote('边界口径','硬件组按围栏统计，3、5 公里分别有 1,544 和 2,621 条。按快照直线复算是 1,543 和 2,619 条。网页沿用第六轮交接表。10 公里围栏明细三次失败，使用快照替代。')+
 studyNote('分析范围','第 2 轮使用步行，第 3、4 轮使用普通驾车。选址的高频情景中，直线仍以林和较短，路网则以天平架较短。拼单各点没有固定同一插入段。')+
 studyNote('现场核验','优先确认规格、拆零、报价、起订量与留货时间，再核对实际提货入口及每周次数。签约或发车前另查客流、租金、装卸位置和货车限制。')+
 '<p class="hint">平台会话由 AI 生成。本页核对了表内计算和口径，没有复跑千舆底库。未复制点位清单、原始坐标、私人电话或受控地图。</p>'
}
function renderStudy(){
 $('caseMode').textContent=studyNames[study.tab];
 $('caseMode').className='tag '+(['zones','stops'].includes(study.tab)?'warm':'good');
 $('caseTabs').querySelectorAll('button').forEach(btn=>btn.setAttribute('aria-pressed',btn.dataset.study===study.tab));
 $('caseControls').replaceChildren();
 const views={supply:regionStudy,pickup:walkingStudy,zones:zoneStudy,stops:stopStudy,audit:auditStudy};
 $('caseResult').innerHTML=views[study.tab]()
}
$('caseTabs').onclick=e=>{const target=e.target.closest('[data-study]');if(target){study.tab=target.dataset.study;renderStudy()}};
$('caseSave').onclick=()=>{
 const file=new Blob([JSON.stringify(caseReport,null,2)],{type:'application/json;charset=utf-8'});
 const link=document.createElement('a');link.href=URL.createObjectURL(file);
 link.download='千舆-天河区域统计-20261221.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),4000)
};
function openStudy(tab){
 study.tab=tab;renderStudy();go('insight');
 $('tianhe').scrollIntoView({block:'start'})
}
$('caseFromWork').onclick=()=>openStudy(current==='site'?'zones':'pickup');
$('caseFromPool').onclick=()=>openStudy('stops');
$('jumpToMySummary').onclick=()=>$('mySummary').scrollIntoView({block:'start'});
renderStudy();


// Qianyu reports contain aggregates. They never become inventory.
function scopedTasks(){
 const address=$('address').value.trim()||'广州市天河体育中心';
 if(!profile)return TASKS.map(text=>text.replaceAll('广州市天河体育中心',()=>address).replace('在广州天河区内',address==='广州市天河体育中心'?'在广州天河区内':'在第一轮研究区内'));
 const {label,items,g,order}=profile,group=industries[g],key=profileTerms();
 const firstGroup=group[order[0]],more=order.slice(1).map(i=>group[i][0]).join('、');
 const context='本次分析面向「'+label+'」，以'+address+'的同一公共入口为中心。重点原料为'+items.map(item=>item[0]).join('、')+'。仅根据实际调用的工具返回结果，缺失项写“未取得”。';
 const title=(n,t)=>'【0'+n+' '+label+' · '+t+'】\n\n'+context+'\n\n';
 const sample=items.slice(0,2).map(([m,n,u])=>n+u+m).join('、');
 return [
  title(1,'供货与需求分布')+'先确认可用的地点检索、地图与路径工具，并注明实际入口、查询日期和时间。分别统计 3、5、10 公里累计直线半径内的 A 类主料供货线索（'+firstGroup[0]+'）、B 类配套供货线索（'+more+'）以及 C 类潜在采购点（'+label+'）。可按「'+key.join('」「')+'」分开搜索。排除只售成品的消费门店，按地点去重，标注同一市场和档口的处理方法、检索上限及覆盖不足之处。地图只在平台内查看。不得推断库存、联系方式或合作关系。',
  title(2,'应急采购')+'针对两笔模拟需求（'+sample+'），分别寻找 30 分钟内可前往询价的 5 个候选点。按规格匹配、实际道路耗时和阻隔解释顺序。分开列出备货、交接、返程与未知项。仅在具备算路工具时给出道路结果。每单生成一条询货文案，不实际发送。',
  title(3,'供应链反向选址')+'用我有权提供的供货地点和每周次数，筛选 3 个相互分开的考察片区。若无自有数据，可在平台内选取 5–8 个示例点，标为情景模拟。按每周往返总距离、最远点单程距离、2 公里内补货频次占比比较排名。把一个点从每周 1 次改为 7 次后复算，注明真实路线与直线近似的区别，列出未核验的租金、装卸和经营条件。',
  title(4,'顺路拼单')+catalogs[g].advice+' 在有路线工具时，围绕上述品类构造模拟配送线路。对 3 个候选点分别核算增加的行驶与停靠分钟，判断 12 分钟余量是否足够。每站模拟停靠 5 分钟，比较累计影响。说明剩余容积、载重、费用和通行限制的缺失项。不声称真实成交。',
  title(5,'检查与反证')+TASKS[4].split('\n').slice(1).join('\n').trim(),
  title(6,'整理可交接资料')+TASKS[5].split('\n').slice(1).join('\n').trim().replace('"area":','"shop": "'+label+'",\n  "area":').replace('parts 是硬件线索去重数，packaging 是包材线索去重数','parts 是主料（'+firstGroup[0]+'）供货线索去重数，packaging 是配套（'+more+'）供货线索去重数')
 ]
}
let promptURL='',specialTask=null;
const studyProfile=()=>profile?industries[profile.g][0]+(profile.specific?' / '+profile.label:''):'通用（未选择行业）';
function bearing(a,b){
 if(dist(a,b)<.02)return '中心附近';
 const angle=Math.atan2((b[1]-a[1])*111.2,(b[0]-a[0])*dx(a[1]));
 return ['东','东北','北','西北','西','西南','南','东南'][(Math.round(angle*4/Math.PI)+8)%8]+'侧'
}
// 只输出内置物料词和可识别的规格，避免把用户输入的姓名、电话或地址带入复制内容。
function studyMaterial(){
 const query=norm($('q').value);
 const terms=[...catalogs.flatMap(c=>c.items.map(item=>item[0])),...industries.flatMap(i=>i.slice(1).flat()),
  '内六角螺丝','螺丝','螺母','钢板','不锈钢','纸箱','纸杯','塑料杯','电阻','电容','螺栓','扎带','纸袋','胶带','包装盒','茶粉','咖啡','鲜奶','牛奶','奶油','黄油','面粉'];
 const mat=terms.sort((a,b)=>b.length-a.length).find(t=>query.includes(norm(t)));
 if(mat&&query===norm(mat))return mat;
 const model=query.match(/^(?:m\d{1,3}(?:x\d{1,4}){0,2}|\d{3,4}(?:zz|2rs)|\d{1,4}(?:\.\d{1,2})?(?:ml|mm|cm|kg|克|毫米|厘米|毫升))(?!\d)/i)?.[0];
 const safe=[model?.toUpperCase().replaceAll('X','×'),mat].filter(Boolean).join(' ');
 return safe?safe+'（仅保留可识别的规格词，请补核）':'[请补充物料名称与型号，已隐去未识别的自定义内容]'
}
function siteDiagnosis(){
 const points=rows.filter(siteRow),center=box(points.map(s=>s.p)).mid;
 const road=siteReview?.result;
 const info=[
  '研究区参考中心（高德坐标，约）'+F(center,3)+'。目标为'+$('goal').selectedOptions[0].textContent+'，半径 '+$('rad').value+' 公里。',
  '共 '+points.length+' 个合作点，每周补货 '+points.reduce((n,s)=>n+s.freq,0)+' 次。各片区相对参考中心的方位及全部合作点直线周往返如下。',
  ...ranks.map(r=>r.label+' · '+bearing(center,r.p)+'约 '+dist(center,r.p).toFixed(1)+' 公里，直线周往返 '+r.km.toFixed(1)+' 公里，最远 '+r.far.toFixed(2)+' 公里，覆盖 '+r.cover+'%。')
 ];
 if(road){
  info.push((points.length>25?'仅按最高频的 25 个合作点复核':'同一组合作点复核')+'，每周 '+road.frequency+' 次。'+roadConclusion(road),
   ...road.rows.map(r=>r.label+' · 周往返直线 '+r.lineKm.toFixed(1)+' 公里，路网 '+r.roadKm.toFixed(1)+' 公里 / '+r.roadMin+' 分钟，最远单程 '+r.roadFarKm.toFixed(2)+' 公里，覆盖 '+r.roadCover.toFixed(1)+'%。'),roadScope)
 }else info.push('尚无有效路网复核，路网指标填 null，禁止用直线估计替代。');
 info.push('1. 以公共入口为参照，排查河道、高架、单行道和出入口阻隔，解释排名及可能改变结论的反例。未提供精确点位，不可声称复现原路线。',
  '2. 对比各片区潜在采购点、同业分布及客流密度，说明时段与样本局限。地点数量不能代替客流。',
  '3. 列出需实地复核的租金、装卸条件、可租铺位及核验步骤。');
 openDiagnosis('选址与客流',info)
}
function findDiagnosis(r,measured){
 const info=[
  '出发区域参考中心（高德坐标，约）'+F(origin,2)+'。物料规格为'+studyMaterial()+'，需求数量 '+Number($('qty').value)+'，时限 '+$('deadline').value+' 分钟，方式为'+$('speed').selectedOptions[0].textContent+'。',
  find().some(s=>s.ok)?'初筛有预计可取的记录，请检查实测绕行或超时风险。':'没有预计可取的记录，请区分未匹配、库存待核、数量不足与时间风险。'
 ];
 if(r){
  info.push('所选方向为'+bearing(origin,r.p)+'，直线约 '+r.d.toFixed(2)+' 公里，按直线 × 1.3 估算去程约 '+(r.d*1.3).toFixed(2)+' 公里，含交接预计 '+r.eta+' 分钟。');
  if(measured)info.push('高德去程 '+measured.km.toFixed(2)+' 公里 / '+measured.mins+' 分钟，含交接'+(r.prep===null?'至少':'约')+measured.eta+' 分钟。相比初估，里程差 '+(measured.km-r.d*1.3).toFixed(2)+' 公里，时间差 '+(measured.eta-r.eta)+' 分钟。');
  if(r.prep===null)info.push('备货时间未知，实际到手时间待核。')
 }
 if(!measured)info.push('未取得去程核对数据，路网偏差填 null。');
 info.push('请排查河道、高架、单行道与出入口等通行阻隔。按 3、5、10 公里累计半径分方向去重统计同品类供货线索，比较哪一侧更可能有现货集散地，提出替代寻源方向与电话核实要点。不得推断真实库存、备货时间或承诺能在时限内取货。');
 openDiagnosis('阻隔与替代寻源',info)
}
function openDiagnosis(title,info){
 const label='【专项诊断 · '+title+'】';
 specialTask={label,text:[label,studyProfile()+' · '+new Date().toLocaleString('zh-CN')+' 工作台快照。'+(rows.length&&rows.every(s=>s.demo)?'使用虚构示例，仅作情景模拟。':'仅含脱敏摘要。'),...info,
  '请区分工具查询、情景模拟与待实地核验，注明来源、查询时间、覆盖范围与反证。未取得的指标填 null，禁止编造，勿输出个人信息或批量点位。'].join('\n\n')};
 go('insight');task('special');
 $('taskCard').focus({preventScroll:true});
 $('taskCard').scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
 toast('专项提示词已生成，请核对后复制到高德千舆。')
}
function task(value=$('task').value){
 const tasks=scopedTasks(),special=specialTask&&value==='special';
 $('task').innerHTML=tasks.map((t,i)=>'<option value="'+i+'">'+esc(t.slice(1,t.indexOf('】')))+'</option>').join('');
 if(specialTask)$('task').prepend(new Option(specialTask.label,'special'));
 $('task').value=special?'special':tasks[value]?value:'0';
 $('taskText').value=special?specialTask.text:tasks[$('task').value];
 $('taskText').scrollTop=0;
 $('specialBar').hidden=!specialTask;
 $('specialNote').textContent=special?'专项内容为生成时的快照，不随示范地点变化。核对后复制到高德千舆。下载全部仅含原 6 轮。':'可从本次任务切回专项快照。下载全部仅含原 6 轮。';
 if(promptURL)URL.revokeObjectURL(promptURL);
 promptURL=URL.createObjectURL(new Blob([tasks.join('\n\n')],{type:'text/plain;charset=utf-8'}));
 $('allTasks').href=promptURL;$('allTasks').download='铺链通-'+(profile?.label||'通用')+'-千舆提示词.txt'
}
function clearSnapshot(){if(specialTask){specialTask=null;task('0')}}
$('clearSpecial').onclick=()=>{clearSnapshot();$('task').focus();toast('已清除专项提示词')};
$('task').onchange=$('address').oninput=()=>task();task();
$('copyTask').onclick=async()=>{
 try{await navigator.clipboard.writeText($('taskText').value);toast('已复制本轮提示词')}
 catch{$('taskText').select();toast('已选中，请手动复制')}
};
const reportKeys=['parts','packaging','demand'];
function verifyReport(raw){
 let data;
 if(raw.length>35000)throw Error('请仅粘贴第 6 轮的 JSON 摘要');
 try{data=JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''))}catch{throw Error('格式无法识别，请粘贴完整 JSON 对象，不含其他说明文字')}
 if(data?.shop&&data.shop!==profile?.label)throw Error('摘要所属店型与当前选择不同，请先切换到对应行业。');
 if(!data||!['查询统计','情景模拟'].includes(data.mode))throw Error('mode 需为“查询统计”或“情景模拟”');
 for(const k of ['area','center','date','method','limits'])if(typeof data[k]!=='string'||!data[k].trim()||data[k].length>2000)throw Error('请补齐或缩短 '+k+' 字段');
 if(!/^\d{4}-\d\d-\d\d$/.test(data.date)||!Number.isFinite(Date.parse(data.date))||new Date(data.date).toISOString().slice(0,10)!==data.date)throw Error('日期请使用有效的 YYYY-MM-DD');
 if(!Array.isArray(data.rows)||data.rows.length!==3)throw Error('需包含 3、5、10 公里三行统计');
 data.rows.sort((a,b)=>a?.radiusKm-b?.radiusKm);
 data.rows.forEach((row,i)=>{
  if(row?.radiusKm!==[3,5,10][i])throw Error('请按 3、5、10 公里填写 radiusKm');
  for(const k of reportKeys)if(row[k]!==null&&(!Number.isSafeInteger(row[k])||row[k]<0))throw Error(row.radiusKm+' 公里 '+k+' 应为非负整数或 null')
 });
 return data
}
function showReport(d){
 $('clearReport').hidden=!d;
 const labels=d?.shop?['主料线索','配套线索']:['硬件线索','包材线索'];
 if(!d){$('report').innerHTML='<div class="box"><h3>等待导入区域统计</h3><p>依次发送下方提示词，用第 6 轮摘要比较 3、5、10 公里内的'+(profile?'主料、配套供货点':'硬件店、包材商')+'和潜在采购点。如果平台限制分享，请只在千舆内查看。</p></div>';return}
 const decreasing=reportKeys.some(k=>{const seq=d.rows.map(r=>r[k]).filter(v=>v!==null);return seq.some((v,i)=>i&&v<seq[i-1])});
 const max=Math.max(1,...d.rows.flatMap(r=>reportKeys.map(k=>r[k]||0)));
 $('report').innerHTML='<span class="tag warm">'+esc(d.mode)+' · 用户导入</span><h3>'+esc(d.area)+'　'+esc(d.center)+'　'+esc(d.date)+'</h3><div class="tablewrap"><table><thead><tr><th>累计半径</th><th>'+labels[0]+'</th><th>'+labels[1]+'</th><th>潜在采购点</th></tr></thead><tbody>'+
 d.rows.map(r=>'<tr><td>'+r.radiusKm+' km</td>'+reportKeys.map(k=>'<td>'+(r[k]===null?'未取得':r[k].toLocaleString('zh-CN')+'<div class="barplot"><i style="width:'+100*r[k]/max+'%"></i></div>')+'</td>').join('')+'</tr>').join('')+
 '</tbody></table></div>'+(decreasing?'<p><b>请复核数据</b>　累计半径增大，部分计数反而下降。请检查检索上限或口径变化。</p>':'')+'<p><b>统计方法</b>　'+esc(d.method)+'</p><p><b>查询限制</b>　'+esc(d.limits)+'</p><p class="hint">同一地点可落入多个半径，各行不可相加。统计不代表合作关系、库存或真实需求，仅在本页查看。</p>'
}
$('clearReport').onclick=()=>{reportByShop.delete(shopKey());showReport(null)};showReport(null);
$('reportIn').onclick=()=>{
 dialog('导入千舆统计摘要','<form class="stack" id="dataForm"><p class="hint">请粘贴第 6 轮允许分享的 JSON 摘要。样本数未知填 null，已确认无结果填 0。请勿加入原始点位与电话号码。</p><label>读取 JSON 文件<input id="jsonFile" type="file" accept=".json,.txt"></label><label>统计摘要<textarea required rows="9" id="jsonText" maxlength="35000"></textarea></label><button type="button" id="format">填入空白格式</button><label class="check"><input type="checkbox" required id="canShare">我有权在本页使用该统计摘要</label><p class="error" role="alert" id="reportError"></p><button class="primary">校验并展示</button></form>');
 $('format').onclick=()=>{$('jsonText').value=JSON.stringify({...(profile?{shop:profile.label}:{}),area:'',center:'',date:'',mode:'查询统计',rows:[3,5,10].map(radiusKm=>({radiusKm,parts:null,packaging:null,demand:null})),method:'',limits:''},null,2)};
 $('jsonFile').onchange=async e=>{
  const f=e.target.files[0],el=$('jsonText'),err=$('reportError');if(!f)return;
  el.value='';err.textContent='';
  try{if(f.size>105000)throw Error();el.value=await f.text()}catch{err.textContent='请检查文件是否过大，或直接粘贴摘要'}
 };
 $('dataForm').onsubmit=e=>{
  e.preventDefault();try{const data=verifyReport($('jsonText').value);reportByShop.set(shopKey(),data);showReport(data);$('modal').close();toast('已导入，仅在本页展示')}catch(err){$('reportError').textContent=err.message}
 }
};
// BEGIN TRIP ENGINE
function tripEngine(){
 const limit=6,minute=60000,dwell=3*minute;
 function check(ok,msg){if(!ok)throw new Error(msg)}
 function number(n,max,whole=false){
  check(typeof n==='number'&&n>0&&n<=max&&Number.isFinite(n)&&(!whole||Number.isSafeInteger(n)),'请检查数量、大小或时间');return n
 }
 function name(t,len=44){
  check(typeof t==='string'&&t.trim()&&t.length<=len&&!/[<>|\r\n;,，；]/.test(t)&&!/(?:\d[\s-]?){11}/.test(t),'请使用简短的物料或公共地点名称，勿填私人电话');return t.trim()
 }
 function place(x){
  const p=x?.p;check(Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>70&&p[0]<140&&p[1]>0&&p[1]<56,'请选定取货和送达地点');
  return {name:name(x.name,56),p:p.map(n=>+n.toFixed(6))}
 }
 const km=(a,b)=>Math.hypot((a[0]-b[0])*111.32*Math.cos((a[1]+b[1])*Math.PI/360),(a[1]-b[1])*111.2);
 function demand(raw,time,prev,now){
  check(raw&&typeof raw==='object','请填写需求');
  const cutoff=number(prev?prev.cutoff:time,9e15,true);
  check(cutoff>now,'已过拼单截止时间，请重新选择');check(cutoff<=now+14*86400000,'仅支持未来 14 天内的同城拼单');
  const members=prev?prev.members.slice():[];check(members.length<limit,'这趟车已满，请另开一单');
  const o={item:name(raw.item),unit:name(raw.unit,6),qty:number(raw.qty,1e7),pickup:place(raw.pickup),drop:place(raw.drop),due:number(raw.due,9e15,true)};
  check(Array.isArray(raw.size)&&raw.size.length===3,'请填整批货物外包装尺寸');o.size=raw.size.map(n=>number(n,2000));
  check(o.due>cutoff&&o.due<=cutoff+2*86400000,'最晚送达须在截止拼单后 48 小时内');
  check(km(o.pickup.p,o.drop.p)>.01,'取货点和送达点不能相同');
  const start=members[0]?.pickup||o.pickup;
  check([o.pickup,o.drop].every(a=>km(start.p,a.p)<=100),'目前支持始发点 100 公里内的同城拼单');
  members.push(o);
  return {cutoff,members}
 }
 function stops(t){return t.members.flatMap((o,i)=>[{...o.pickup,i,load:true},{...o.drop,i,load:false}])}
 const edgeLabel=cm=>cm>=200?'超长件':cm>=150?'偏长件':'';
 const volumeFormat=digits=>new Intl.NumberFormat('zh-CN',{minimumFractionDigits:digits,maximumFractionDigits:digits,useGrouping:false});
 const smallVolume=volumeFormat(3),normalVolume=volumeFormat(2);
 const volumeText=m3=>(m3<.01?smallVolume:normalVolume).format(m3)+' m³';
 function cargo({members,route}){
  // size 描述整批外包装。按原始体积计算，消除浮点尾差后再比较阈值。
  const batches=members.map(({size})=>{
   const [l,w,h]=size,maxEdgeCm=Math.max(l,w,h);
   return {m3:l*w*h/1e6,maxEdgeCm,edgeLabel:edgeLabel(maxEdgeCm)}
  });
  const maxEdgeCm=Math.max(0,...batches.map(b=>b.maxEdgeCm));
  // 最多 6 批。按在车集合重新求和，避免卸货相减留下负数或残差。
  const sum=loaded=>+batches.reduce((v,b,i)=>v+(!loaded||loaded.has(i)?b.m3:0),0).toPrecision(15);
  const totalM3=sum(),nodes=route?.nodes;
  let peakM3=totalM3;
  if(nodes?.length){
   const loaded=new Set();
   peakM3=0;
   for(const {i,load} of nodes){
    if(load)loaded.add(i);else loaded.delete(i);
    peakM3=Math.max(peakM3,sum(loaded))
   }
  }
  const volumeHint=peakM3>4.5?'超过 4.5 m³，体量较大，建议轻卡/厢式货车':
   peakM3>1.5?'超过 1.5 m³，常规微面可能装不下，建议中面/金杯及以上':'';
  return {batches,totalM3,peakM3,maxEdgeCm,edgeLabel:edgeLabel(maxEdgeCm),volumeHint}
 }
 function approx(pts){
  return pts.map(a=>pts.map(b=>{const m=Math.ceil(km(a.p,b.p)*1350);return [m,Math.ceil(m*3.6/25)]}))
 }
 // Same visited set and current point: discard a path only when another is
 // no later AND no longer. A faster detour can be essential for a later deadline.
 function solve(t,matrix,source){
  const pts=stops(t),n=pts.length;
  const slots=pts.map((p,i)=>i).filter(i=>i%2===0);
  function search(grace,earliestOnly=false){
   let layer=new Map();
   for(const j of slots)layer.set((1<<j)*n+j,[{end:j,mask:1<<j,time:t.cutoff+dwell,meters:0,prev:null}]);
   for(let step=1;step<n;step++){
    const next=new Map();
    for(const group of layer.values())for(const state of group){
     for(let j=0;j<n;j++){
      const bit=1<<j;
      if((state.mask&bit)||(!pts[j].load&&!(state.mask&(bit>>1))))continue;
      const leg=matrix[state.end][j];if(!leg)continue;
      const time=state.time+Math.ceil(leg[1]/60)*minute+dwell;
      if(!pts[j].load&&time>t.members[pts[j].i].due+grace)continue;
      const mask=state.mask|bit,key=mask*n+j,meters=state.meters+leg[0];
      const bucket=next.get(key)||[];
      if(bucket.some(a=>a.time<=time&&(earliestOnly||a.meters<=meters)))continue;
      for(let k=bucket.length-1;k>=0;k--)if(bucket[k].time>=time&&(earliestOnly||bucket[k].meters>=meters))bucket.splice(k,1);
      bucket.push({mask,end:j,time,meters,prev:state});next.set(key,bucket)
     }
    }
    if(!next.size)return null;
    layer=next
   }
   return [...layer.values()].flat().sort((a,b)=>earliestOnly?a.time-b.time:a.meters-b.meters||a.time-b.time)[0]
  }
  let best=search(0);
  if(!best){
   best=search(Infinity,true);check(best,'高德暂未找到可通行路线，请换一个交接点重试');
   let lo=0,hi=Math.ceil((best.time-t.cutoff)/minute);
   while(lo+1<hi){const mid=(lo+hi)>>1,way=search(mid*minute,true);if(way){best=way;hi=mid}else lo=mid}
   best=search(hi*minute)||best
  }
  // Keep a concrete explanation when a shorter tour would miss a deadline.
  let tradeoff=null;
  if(n>2){
   const unconstrained=search(Infinity);
   if(unconstrained&&unconstrained.meters<best.meters){
    for(let step=unconstrained;step;step=step.prev){
     const item=pts[step.end];
     if(!item.load&&step.time>t.members[item.i].due){
      tradeoff={meters:unconstrained.meters,i:item.i,late:Math.ceil((step.time-t.members[item.i].due)/minute)}
     }
    }
   }
  }
  const eta=[],nodes=[];
  for(let step=best;step;step=step.prev){
   const pt=pts[step.end];
   if(!pt.load)eta[pt.i]=step.time;
   nodes.unshift({...pt,time:step.time,meters:step.meters-(step.prev?.meters||0)})
  }
  return {...t,route:{source,meters:best.meters,nodes,eta,tradeoff,optimized:true},ok:eta.every((at,i)=>at<=t.members[i].due)}
 }
 return {demand,limit,stops,solve,approx,place,cargo,volumeText}
}
// END TRIP ENGINE
function createHall(){
 const engine=tripEngine();
 const shared=document.documentElement.dataset.pool==='shared'&&location.protocol!=='file:';
 let tab=shared?'open':'demo',remote=[],samples=[],offset=0,loaded=false,serial=0,busy=false,session=0;
 const modal=$('tripWindow'),body=$('tripBody'),min=60000;
 const now=()=>Date.now()+offset;
 const pad=n=>String(n).padStart(2,'0');
 function dateValue(ms){return new Date(ms+8*3600000).toISOString().slice(0,16)}
 const asTime=ms=>dateValue(ms).slice(5).replace('T',' ');
 const soon=ms=>dateValue(ms).slice(0,10)===dateValue(now()).slice(0,10)?dateValue(ms).slice(11):asTime(ms);
 const fromValue=s=>Date.parse(s+':00+08:00');
 const km=m=>(m/1000).toFixed(1)+' 公里';
 const size=o=>o.size.join(' × ')+' 厘米';
 const units=o=>o.qty+' '+esc(o.unit);
 const {cargo,volumeText}=engine;
 const cargoNote='<p class="hint cargoNote">仅按外包装长×宽×高之和估算，不含码放空隙、不可叠压限制与载重，装车前请按实际车型复核。</p>';
 const edgeTag=b=>b.edgeLabel?'<span class="tag warm">'+b.edgeLabel+' '+b.maxEdgeCm+' cm</span>':'';
 function cargoWarning(info,basis){
  const {edgeLabel,maxEdgeCm,volumeHint}=info;
  if(!edgeLabel&&!volumeHint)return '';
  const advice=edgeLabel==='超长件'?'建议中面/厢货/敞车，并提前确认装卸空间':'小车/微面需核对车厢内长';
  return '<div class="tripNotice warning cargoWarning"><b>装车提醒</b><div>'+
   (edgeLabel?'<p>'+edgeLabel+' '+maxEdgeCm+' cm，'+advice+'。</p>':'')+
   (volumeHint?'<p>'+basis+volumeHint+'。</p>':'')+'</div></div>'
 }
 const label=(i)=>i===0?'发起人':'拼单人 '+i;
 const msg=(el,t)=>{el.textContent=t;el.hidden=!t};
 const places=[
  ['广州 · 天河体育中心',113.3242,23.1397],['广州 · 石牌桥地铁站',113.337,23.132],
  ['广州 · 岗顶地铁站',113.347,23.134],['广州 · 广州东站',113.324,23.15],
  ['广州 · 珠江新城地铁站',113.321,23.119],['广州 · 林和西地铁站',113.323,23.141],
  ['广州 · 华师地铁站',113.353,23.14],['广州 · 猎德地铁站',113.333,23.118],
  ...guestCities.slice(1)
 ].map(([name,...p])=>({name,p}));
 const sampleKey='pulian.pool.samples.3';
 function storeSamples(){try{sessionStorage.setItem(sampleKey,JSON.stringify(samples))}catch{}}
 function getSamples(){
  if(!samples.length){try{const a=JSON.parse(sessionStorage.getItem(sampleKey));if(Array.isArray(a))samples=a}catch{}}
  const start=Math.ceil(now()/min)*min;
  [['杯盖与纸杯',12,'箱',[90,60,80],3,4],['不锈钢螺丝',6,'盒',[36,28,20],1,7],['烘焙面粉',4,'袋',[70,45,50],2,0]].forEach(([item,qty,unit,size,a,b],i)=>{
   const id='example-'+i;
   if(samples.some(t=>t.id===id&&t.cutoff>now()))return;
   samples=samples.filter(t=>t.id!==id);
   const cutoff=start+(35+i*40)*min;
   const t=engine.demand({item,qty,unit,size,pickup:places[a],drop:places[b],due:cutoff+(48+15*i)*min},cutoff,null,now());
   samples.push({...estimate(t),id,version:1,mine:-1})
  });storeSamples()
 }
 function estimate(t){return engine.solve(t,engine.approx(engine.stops(t)),'示例估算')}
 async function simulate(service,params){
  const resp=await fetch((shared?location.origin:'https://pulian-tong.zhu30164.chatgpt.site')+'/maps/'+service,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify(params),credentials:'omit',signal:AbortSignal.timeout(42000)});
  const result=await resp.json();if(result.error)throw Error(result.error);
  return result
 }
 async function demoPlan(trip){
  if(navigator.onLine){
   try{return await simulate('preview',{cutoff:trip.cutoff,members:trip.members})}catch{}
  }
  return {result:estimate(trip)}
 }
 const routeStops=nodes=>nodes.filter((v,i)=>!i||v.p.join()!==nodes[i-1].p.join());
 async function request(path,data){
  let reply;
  try{
   const r=await fetch('/hall/'+path,{method:data?'POST':'GET',headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined,cache:'no-store',signal:AbortSignal.timeout(36000)});
   reply=await r.json()
  }catch{throw Error('连接中断，请刷新大厅确认最新状态。')}
  if(reply.error)throw Error(reply.error);
  return reply
 }
 function card(t,demo){
  const a=t.members[0],n=t.members.length,closed=t.cutoff<=now();
  const info=cargo(t);
  const summary=n>1?'共 '+n+' 人 · 峰值约 '+volumeText(info.peakM3):units(a)+' · 约 '+volumeText(info.totalM3);
  const end=t.route.nodes.at(-1);
  const title=n>1?esc(a.item)+'等 '+n+' 份需求':esc(a.item);
  return '<button class="tripCard" data-trip="'+esc(t.id)+'" data-demo="'+demo+'">'+
   '<span class="flex between"><span class="tag '+(closed||demo?'warm':'good')+'">'+(demo?'示例 · ':'')+(closed?'已截止':n>=engine.limit?'已满':t.mine>=0?t.mine?'已参与':'我发起的':'可加入')+'</span><span class="deadline">'+asTime(t.cutoff)+' 截止</span></span>'+
   '<strong>'+title+'</strong><span class="cargo flex"><span>'+summary+'</span>'+edgeTag(info)+'</span>'+
   '<span class="miniWay"><span>'+esc(t.route.nodes[0].name)+'</span><span>'+esc(end.name)+'</span></span>'+
   '<span class="flex between"><span>'+(t.route.source==='距离估算'?'约 ':'')+km(t.route.meters)+' · '+routeStops(t.route.nodes).length+' 站</span><b>查看路线</b></span></button>'
 }
 function matchesTrip(t,q){return !q||t.members.some(o=>[o.item,o.pickup.name,o.drop.name].some(s=>s.toLowerCase().includes(q)))}
 function renderHall(){
  getSamples();
  const demo=tab==='demo',q=$('hallSearch').value.trim().toLowerCase();
  document.querySelectorAll('#hallFilters button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===tab)));
  $('newTrip').textContent=demo?'＋ 模拟发布':'＋ 发布需求';
  const trips=(demo?samples:remote).filter(t=>(tab!=='mine'||t.mine>=0)&&(tab!=='open'||(t.cutoff>now()&&t.members.length<engine.limit&&t.mine<0))&&matchesTrip(t,q)).sort((a,b)=>a.cutoff-b.cutoff);
  const list=$('tripList');
  const empty=tab==='mine'?'这台设备还没有参与过拼单。':q?'没有匹配的物料或地点，试试其他关键词。':'还没有可加入的拼单，发布第一条需求吧。';
  $('hallMsg').textContent=demo?'模拟体验 · 仅保存在当前标签页':tab==='mine'?'本浏览器发布或参与的拼单 · 截止后保留 24 小时':loaded?'共 '+trips.length+' 条可加入的需求':'正在更新大厅…';
  list.innerHTML=trips.length?'<div class="tripGrid">'+trips.map(t=>card(t,demo)).join('')+'</div>':'<p class="hallEmpty">'+(loaded||demo?empty:'正在读取共享需求…')+'</p>';
  if(!trips.length&&!demo&&!q&&tab==='open')list.insertAdjacentHTML('beforeend','<div class="flex between exampleTitle"><h2>先试一次拼单</h2><span>以下为模拟订单，不会发布到大厅</span></div><div class="tripGrid">'+samples.slice(0,3).map(t=>card(t,true)).join('')+'</div>')
  if(list.querySelector('.tripCard'))list.insertAdjacentHTML('beforeend',cargoNote)
 }
 async function refresh(silent=false){
  if(!shared||tab==='demo'){renderHall();return}
  const s=++serial;
  if(!silent)renderHall();
  try{
   const res=await request('list');
   if(s!==serial)return;
   offset=res.now-Date.now();loaded=true;
   const diff=JSON.stringify(remote)!==JSON.stringify(res.trips);
   remote=res.trips;if(!silent||diff||remote.some(t=>t.cutoff<=now()&&t.cutoff>now()-31000))renderHall()
  }catch(e){if(s===serial){$('hallMsg').textContent='无法更新共享大厅，请刷新重试。可先体验示例。';if(!loaded)$('tripList').querySelector('.hallEmpty')?.remove()}}
 }
 function changeTab(next){
  serial++;tab=next;$('hallSearch').value='';refresh()
 }
 if(!shared){
  $('hallFilters').hidden=true;
  $('hallIntro').textContent='本地模拟体验。要和其他人一起拼单，请进入公开大厅。';
  $('hallIntro').insertAdjacentHTML('afterend','<a class="btn" href="https://pulian-tong.zhu30164.chatgpt.site/#pool" target="_blank" rel="noopener noreferrer">进入公开大厅</a>')
 }
 $('hallFilters').onclick=e=>{const b=e.target.closest('button[data-view]');if(b)changeTab(b.dataset.view)};
 $('refreshTrips').onclick=()=>refresh();
 $('hallSearch').oninput=renderHall;
 $('tripList').onclick=e=>{
  const b=e.target.closest('[data-trip]');if(!b)return;
  const demo=b.dataset.demo==='true',trip=(demo?samples:remote).find(t=>t.id===b.dataset.trip);
  if(trip)view(trip,demo)
 };
 $('newTrip').onclick=()=>edit(null,tab==='demo');
 $('closeTrip').onclick=()=>{if(!busy)modal.close()};
 modal.oncancel=e=>{if(busy)e.preventDefault()};
 modal.onclose=()=>{session++;body.replaceChildren();if(current==='pool')refresh()};
 function show(title,inner){
  session++;$('tripHeading').textContent=title;body.innerHTML='<div class="tripTransition">'+inner+'</div>';
  if(!modal.open)modal.showModal();modal.scrollTop=0;
  body.querySelector('.tripTransition').setAttribute('tabindex','-1');
  body.firstChild.focus({preventScroll:true})
 }
 function lock(state){
  busy=state;$('closeTrip').disabled=state;
  body.querySelectorAll('button:not(:disabled),button[data-pending]').forEach(b=>{b.disabled=state;if(state)b.dataset.pending='1';else delete b.dataset.pending})
 }
 function mapLink(nodes,members){
  const format=v=>v.p.join(',')+','+(v.load?'取':'送')+members[v.i].item.slice(0,6)+' · '+v.name.slice(0,20);
  const params=new URLSearchParams({type:'car',from:format(nodes[0]),to:format(nodes.at(-1)),policy:'1',platform:'pc',src:'puliantong'});
  if(nodes.length>2)params.set('via',nodes.slice(1,-1).map(format).join(';'));
  return 'https://www.amap.com/ssr/embed/dir?'+params
 }
 function routeView(t,demo){
  const route=t.route,stops=routeStops(route.nodes),link=mapLink(stops,t.members);
  const info=cargo(t),{peakM3,totalM3,maxEdgeCm}=info;
  const space=peakM3<totalM3?'峰值 '+volumeText(peakM3)+' / 累计 '+volumeText(totalM3):'峰值占用 '+volumeText(peakM3);
  const total=Math.round((route.nodes.at(-1).time-t.cutoff)/min);
  const reason=route.tradeoff;
  const rationale=!route.optimized||!t.ok||t.members.length<2?'':reason?
   '按里程最短的 '+km(reason.meters)+' 方案，'+esc(t.members[reason.i].item)+'会晚到 '+reason.late+' 分钟。已改用全员能准时送达的最短方案。':
   '从'+esc(stops[0].name)+'出发，在先取后送、全员准时的方案中总里程最短。';
  const path=route.nodes.map((v,k)=>'<li><b>'+soon(v.time)+'</b><em class="'+(v.load?'':'drop')+'">'+(v.load?'取货':'送达')+'</em><span>'+esc(v.name)+'<small>'+esc(t.members[v.i].item)+(k?(v.meters?' · 行驶 '+km(v.meters):' · 同一地点'):' · 起点')+'</small></span></li>').join('');
  const users=t.members.map((o,i)=>{
   const late=Math.ceil((route.eta[i]-o.due)/min),batch=info.batches[i];
   return '<article class="person '+(late>0?'late':'')+'"><div class="flex between"><b>'+label(i)+(i===t.mine?'（我）':'')+'</b><span class="tag '+(late>0?'warm':'good')+'">'+(late>0?'超时 '+late+' 分钟':late===0?'准时送达':'余 '+(-late)+' 分钟')+'</span></div>'+
    '<p class="flex"><span>'+esc(o.item)+'　'+units(o)+'</span>'+edgeTag(batch)+'</p>'+
    '<small>整批尺寸 '+size(o)+'<span>（约 '+volumeText(batch.m3)+'）</span></small>'+
    '<div class="personTime"><span>预计送达 <b>'+soon(route.eta[i])+'</b></span><span>最晚送达 <b>'+soon(o.due)+'</b></span></div></article>'
  }).join('');
  return (rationale?'<p class="tripNote routeWhy">'+rationale+'</p>':'')+(route.source==='距离估算'?'<div class="tripNotice warning">此单以距离估算时间，未计入实时路况。请对照高德地图确认能准时到达。</div>':'')+
   '<div class="tripSummary"><div class="flex between"><strong>'+km(route.meters)+'　约 '+total+' 分钟</strong><span>'+asTime(t.cutoff)+' 截止并开始装货</span></div>'+
   '<div class="flex cargoSpace"><b>'+space+'</b><span>最长边 '+maxEdgeCm+' cm</span></div></div>'+
   cargoWarning(info,'途中峰值')+cargoNote+
   '<div class="tripLayout"><div><div class="routeFrame">'+(navigator.onLine?'<iframe title="高德驾车取送路线" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen src="'+esc(link)+'"></iframe>':'<p>离线中，可查看下方取送顺序</p>')+'</div><div class="flex between routeCredit"><span>'+esc(route.source)+' · '+stops.length+' 站</span><a target="_blank" rel="noreferrer" href="'+esc(link)+'">放大查看路线</a></div><ol class="stopList">'+path+'</ol></div>'+
   '<div class="members"><h3>送达时间核对 · '+t.members.length+' 人</h3>'+users+'<p class="hint">'+(route.source!=='高德驾车'?'按直线距离 × 1.35、时速 25 公里模拟。':'按高德驾车用时逐段向上取整，实际路况可能变化。')+'全员按时优先，再选总里程较短的顺序。每次装卸各计 3 分钟，时间为该站完成时间。地图路线仅供参考。</p></div></div>'
 }
 function actions(html){return '<p role="alert" class="tripError" id="tripError" hidden></p><div class="tripActions flex between">'+html+'</div>'}
 function view(t,demo,success=''){
  const can=t.cutoff>now()&&t.mine<0&&t.members.length<engine.limit;
  const withdraw=t.mine===0&&t.members.length===1&&t.cutoff>now();
  show((demo?'示例 · ':'')+'拼单详情', (success?'<div class="tripNotice" role="status">'+esc(success)+'</div>':'')+routeView(t,demo)+actions('<button id="backHall">'+(can?'暂不参与':'返回大厅')+'</button>'+(can?'<button class="primary" id="joinTrip">我要拼单</button>':withdraw?'<button id="cancelTrip">撤回需求</button>':'<b>'+(t.cutoff<=now()?'已截止':t.mine>=0?'已参与':'人数已满')+'</b>')));
  $('backHall').onclick=()=>modal.close();
  if(can)$('joinTrip').onclick=()=>edit(t,demo);
  if(withdraw)$('cancelTrip').onclick=async()=>{
   if(!confirm('撤回这条尚无人参与的需求？'))return;
   lock(true);
   try{
    if(demo){samples=samples.filter(x=>x.id!==t.id);storeSamples()}else await request('cancel',{id:t.id});
    modal.close();toast('已撤回需求')
   }catch(e){msg($('tripError'),e.message)}finally{lock(false)}
  }
 }
 function edit(t,demo,draft){
  if(t&&t.cutoff<=now())return view(t,demo,'已截止，请选择其他拼单。');
  const begin=Math.ceil(now()/min)*min;
  const cutoff=draft?.cutoff||t?.cutoff||begin+45*min;
  const data=draft?.order||{item:demo?'纸箱':'',qty:demo?2:'',unit:'箱',size:demo?[50,40,45]:['','',''],due:cutoff+120*min};
  const selected={pickup:data.pickup,drop:data.drop};
  const number=(key,v,limit,txt)=>'<input id="'+key+'" type="number" inputmode="decimal" required step="any" min="0.001" max="'+limit+'" placeholder="'+txt+'" aria-label="'+txt+'" value="'+esc(v)+'">';
  const dt=(key,v)=>'<input required id="'+key+'" type="datetime-local" value="'+dateValue(v)+'">';
  function box(k,s){
   return '<section class="spotBox"><h3>'+s+'</h3><div class="flex"><input id="'+k+'Query" autocomplete="off" aria-label="'+s+'搜索" maxlength="48" placeholder="'+(k==='pickup'?'如 广州动物园':'如 广州图书馆')+'"><button type="button" id="'+k+'Go">查找</button></div><div class="spotResults" id="'+k+'Options"></div><label>选定公共交接点<select id="'+k+'Place" required></select></label></section>'
  }
  show((demo?'模拟 · ':'')+(t?'加入拼单':'发布拼单需求'),'<form id="tripForm"><p class="tripNote">'+(demo?'模拟拼单不会公开。输入城市和地点名称，点击查找选择高德地点。联网时将查询取送位置和驾车时间。':'物料、尺寸、时间和取送地点将公开。请用公共交接点，勿填私人住址和电话。')+'</p>'+
   '<div class="cargoForm"><label>原材料或物品<input required id="tripItem" maxlength="44" placeholder="如 M3 螺丝" value="'+esc(data.item)+'"></label><label>数量'+number('tripQty',data.qty,1e7,'数量')+'</label><label>单位<input required id="tripUnit" maxlength="6" value="'+esc(data.unit)+'" placeholder="箱、袋、件"></label><div class="dimensions"><b>整批外包装尺寸（厘米）</b><div>'+['长','宽','高'].map((n,i)=>number('tripDim'+i,data.size[i],2000,n)).join('<span>×</span>')+'</div></div></div>'+
   '<div class="cargoEstimate"><div id="cargoReading" aria-live="polite" aria-atomic="true"></div>'+cargoNote+'</div>'+
   '<div class="tripPair">'+box('pickup','取货地')+box('drop','送达地')+'</div>'+
   '<p class="hint">可从列表选择公共地标，也可在查找框输入高德经度、纬度。'+(t?'可沿用原单送达地，或选择其他地点。':'')+'</p>'+
   '<div class="tripPair">'+(t?'<div class="fixedTime">拼单截止（北京时间）<strong>'+asTime(cutoff)+'</strong></div>':'<label>拼单截止（北京时间）'+dt('tripCutoff',cutoff)+'</label>')+'<label>最晚送达（北京时间）'+dt('tripDue',data.due)+'</label></div>'+
   '<p class="hint">截止时开始装货，每次取送各预留 3 分钟。每单最多 '+engine.limit+' 人，将重新选择首站并优化所有取送点。</p>'+
   (!demo&&(!t||t.route.source==='距离估算')?'<label id="estimateOption" class="check" hidden><input id="estimateTime" type="checkbox">高德服务暂时不可用，改用距离估算（直线距离 × 1.35，时速 25 公里）</label>':'')+
   actions('<button type="button" id="editBack">'+(t?'返回详情':'取消')+'</button><button id="planTrip" class="primary" type="submit">'+(t?'重新规划路线':'预览路线')+'</button>')+'</form>');
  const currentSession=session;
  const dims=[0,1,2].map(i=>$('tripDim'+i));
  const readSize=()=>dims.map(input=>input.valueAsNumber);
  const original=t?cargo(t):null;
  function updateCargo(){
   const reading=$('cargoReading');
   if(dims.some(input=>!input.validity.valid)){
    const pending=(t?'原单累计约 '+volumeText(original.totalM3)+' · ':'')+'补齐长、宽、高后显示'+(t?'合并体积':'本批体积');
    if(reading.textContent!==pending)reading.textContent=pending;
    return
   }
   // 加入后会重新排线，不能沿用原单节点，也不能把原峰值加上新批次。
   const info=cargo({members:[...(t?.members||[]),{size:readSize()}]});
   const batch=info.batches.at(-1),amount=volumeText(batch.m3);
   reading.innerHTML='<p><b>本批约 '+amount+'</b> · 最长边 '+batch.maxEdgeCm+' cm</p>'+
    (t?'<p><b>加入后累计约 '+volumeText(info.totalM3)+'</b><span>（原单 '+volumeText(original.totalM3)+'</span> + <span>本批 '+amount+'）</span><span> · 最长边 '+info.maxEdgeCm+' cm</span></p>':'')+
    cargoWarning(info,t?'按累计量估算，体积':'本批体积')
  }
  dims.forEach(input=>input.oninput=updateCargo);
  updateCargo();
  function initPlace(key){
   const sel=$(key+'Place'),search=$(key+'Query'),opts=$(key+'Options'),btn=$(key+'Go');
   const choices=[];
   function add(spot,lead=''){
    const idx=choices.findIndex(v=>v.p.join()===spot.p.join()&&v.name===spot.name);
    if(idx>=0)return idx;
    const n=choices.push(spot)-1;sel.append(new Option(lead+spot.name,String(n)));return n
   }
   sel.append(new Option('请选择地点',''));
   if(t)t.members.forEach((o,i)=>add(o[key],'原单 '+(i+1)+' · '));
   if(!demo)rows.filter(r=>!r.demo&&r.kind==='商家').forEach(r=>add({name:r.place||r.name,p:r.p},'我的货源 · '));
   places.forEach(p=>add(p));
   function choose(spot){sel.value=String(add(spot));selected[key]=spot;opts.replaceChildren();search.value=''}
   const initial=selected[key]||(key==='drop'&&t?t.members[0].drop:demo?places[key==='pickup'?0:4]:null);
   if(initial)choose(initial);
   sel.onchange=()=>{selected[key]=sel.value===''?null:choices[+sel.value];search.value='';opts.replaceChildren()};
   search.oninput=()=>{if(search.value.trim()){sel.value='';selected[key]=null}opts.replaceChildren()};
   search.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();btn.click()}};
   btn.onclick=async()=>{
    const query=search.value.trim();
    if(!query){opts.textContent='先输入地标名称或选择下方地点。';return}
    const coord=query.split(/[,，\s]+/).map(Number);
    if(valid(coord)){choose({p:coord,name:'自选点 '+coord.map(v=>v.toFixed(4)).join(' / ')});return}
    btn.disabled=true;opts.textContent='正在查找…';
    try{
     const local=choices.filter(c=>c.name.includes(query));
     let hits=local;
     if(navigator.onLine){
      try{
       const remote=demo?await simulate('places',{query}):await request('places',{query});
       hits=[...remote.items,...local.filter(a=>!remote.items.some(b=>a.p.join()===b.p.join()))]
      }catch(error){if(!hits.length)throw error}
     }
     if(session!==currentSession||search.value.trim()!==query)return;
     opts.textContent=hits.length?'':navigator.onLine?'没有匹配，请补充城市名或输入高德坐标。':'离线时可用预设地点或输入高德坐标。';
     for(const s of hits){
      const b=document.createElement('button');b.type='button';b.className='placeResult';b.textContent=[s.name,s.area].filter(Boolean).join(' · ');b.onclick=()=>choose({name:s.name,p:s.p});opts.append(b)
     }
    }catch(e){opts.textContent=e.message+' 可选择下方公共交接点，或填入高德坐标。'}finally{btn.disabled=false}
   }
  }
  initPlace('pickup');initPlace('drop');
  $('editBack').onclick=()=>t?view(t,demo):modal.close();
  $('tripForm').onsubmit=async e=>{
   e.preventDefault();if(busy)return;
   const order={item:$('tripItem').value,qty:+$('tripQty').value,unit:$('tripUnit').value,size:readSize(),...selected,due:fromValue($('tripDue').value)};
   const input={order,estimate:!!$('estimateTime')?.checked,cutoff:t?t.cutoff:fromValue($('tripCutoff').value),id:t?.id,version:t?.version};
   const planBtn=$('planTrip'),old=planBtn.textContent;
   const fields=Array.from($('tripForm').querySelectorAll('select,input'));
   try{
    const checked=engine.demand(order,input.cutoff,t,now());
    lock(true);fields.forEach(el=>el.disabled=true);
    planBtn.textContent='正在核对全员时限…';msg($('tripError'),'');
    const preview=demo?await demoPlan(checked):await request('quote',input);
    if(session!==currentSession)return;
    lock(false);review(t,demo,input,preview)
   }catch(e){if($('estimateOption')&&e.message.includes('高德'))$('estimateOption').hidden=false;msg($('tripError'),e.message);$('tripError').scrollIntoView({block:'nearest'})}
   finally{lock(false);fields.forEach(el=>el.disabled=false);planBtn.textContent=old}
  }
 }
 function review(t,demo,draft,quote){
  const r=quote.result;
  const late=r.members.map((o,i)=>({i,delay:Math.ceil((r.route.eta[i]-o.due)/min)})).filter(o=>o.delay>0);
  const reason=late.map(x=>(x.i===r.members.length-1?'你的货物':label(x.i))+'将晚到 '+x.delay+' 分钟').join('，');
  show((demo?'模拟 · ':'')+(r.ok?'确认取送路线':t?'无法加入拼单':'无法按时送达'),
   '<div role="status" class="tripNotice '+(r.ok?'':'warning')+'">'+(r.ok?'预计所有人均可按时收到。'+(demo?'这是一次模拟。':'请在 3 分钟内且截止前确认。'):reason+'。'+(t?'原拼单保持不变。':'未发布。')+'可修改地点或时间后重新规划。')+'</div>'+
   routeView(r,demo)+actions('<button id="reviseTrip">修改需求</button>'+(r.ok?'<button class="primary" id="commitTrip">'+(demo?'模拟':'确认')+(t?'加入':'发布')+'</button>':'<button id="noTrip">返回大厅</button>')));
  $('reviseTrip').onclick=()=>edit(t,demo,draft);
  if(!r.ok){$('noTrip').onclick=()=>modal.close();return}
  $('commitTrip').onclick=async()=>{
   if(busy)return;lock(true);
   try{
    if(now()>=r.cutoff)throw Error('这趟拼单已截止，请重新选择。');
    let saved;
    if(demo){
     if(t&&!samples.some(x=>x.id===t.id&&x.version===t.version))throw Error('拼单已改变，请重新打开。');
     saved={...r,mine:r.members.length-1,id:t?.id||'demo-'+Date.now(),version:(t?.version||0)+1};
     samples=[saved,...samples.filter(x=>x.id!==saved.id)];storeSamples()
    }else saved=(await request('commit',{id:quote.token})).trip;
    lock(false);changeTab(demo?'demo':'mine');
    view(saved,demo,(demo?'模拟成功，未发布到共享大厅。':t?'已加入拼单，所有人的路线与送达时间已更新。':'已发布，其他访客可以在大厅查看并加入。')+' 仅用于协调取送，不会自动派车。')
   }catch(e){msg($('tripError'),e.message);$('tripError').scrollIntoView({block:'nearest'})}finally{lock(false)}
  }
 }
 setInterval(()=>{if(current==='pool'&&!modal.open&&!document.hidden)refresh(true)},30000);
 return {enter:()=>refresh(),leave:()=>{serial++;if(modal.open)modal.close()}}
}
const scene=createSiteScene();
const tripHall=createHall();
reset();openView(location.hash.slice(1));
setInterval(()=>{if(current==='find'&&!$('modal').open&&!$('results').contains(document.activeElement)&&!$('routeStatus')?.textContent)render()},60000);
