'use strict';
// Desktop presentation only. The shared planner, review and ledger own all business values.
// BEGIN SCENE HELPERS
function columnHeight(freq,active){
 // Stable logarithmic scale, independent of the largest supplier in the current filter.
 return active&&freq>0?Math.round(14+22*Math.log2(1+Math.min(999,freq))**.72):0
}
function sceneMode(preference,available){return available&&preference!=='2D'?'3D':'2D'}
function sceneArc(x,y,u,v,lift=1){
 const height=Math.min(125,Math.hypot(u-x,v-y)*.34)*lift;
 return `M${x} ${y}Q${(x+u)/2} ${(y+v)/2-2*height} ${u} ${v}`
}
// END SCENE HELPERS
function createSiteScene(){
 const desktop=matchMedia('(min-width: 1021px)'),reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const host=$('network'),panel=$('siteScene'),preferenceKey='puliantong.site.view.v1';
 const enabled=()=>current==='site'&&desktop.matches;
 let preference='3D',native3D=false,blocked=false,mode='2D',hover=null,entered=false;
 let model=null,transition=null,raf=0,metricsFrame=0,noticeTimer,verifyTimer,previousMetrics;
 let shiftUntil=0,tilesPending=false,sceneFeatures=null,introPending=false;
 let nodes=new Map(),links=new Map(),areas=new Map(),selectedPoint=null;
 const svgNS='http://www.w3.org/2000/svg';
 try{preference=localStorage.getItem(preferenceKey)||preference}catch{}
 function supported(){
  if(blocked||!desktop.matches)return false;
  try{
   if(navigator.deviceMemory<2||navigator.hardwareConcurrency<2)return false;
   const gl=document.createElement('canvas').getContext('webgl');
   if(!gl)return false;
   const ok=gl.getParameter(gl.MAX_TEXTURE_SIZE)>=4096;
   gl.getExtension('WEBGL_lose_context')?.loseContext();return ok
  }catch{return false}
 }
 function weightFeedback(){
  shiftUntil=siteShift?performance.now()+5500:0
 }
 function status(){
  if(!enabled())return;
  const ok=online&&native3D;
  $('cityMap').disabled=!ok;$('flatMap').disabled=!online;
  $('cityMap').setAttribute('aria-pressed',mode==='3D');$('flatMap').setAttribute('aria-pressed',mode==='2D');
  $('north').hidden=!online;$('streetView').hidden=!online||!ranks.length;
  panel.dataset.mode=mode;
  const info=$('sceneStatus');
  info.hidden=ok&&!tilesPending;
  info.textContent=info.hidden?'':!online?(mapFailed?'底图暂不可用 · 离线示意图':'连接高德中 · 位置示意图'):tilesPending?'高德底图加载中…':'当前设备或底图不支持立体视角，已切换为 2D';
  info.classList.toggle('mapHint',online);
  if(!online&&mapFailed){
   const retry=document.createElement('button');retry.textContent='重试';retry.onclick=enableWorkMap;info.append(retry)
  }
 }
 function camera(animate=false){
  clearTimeout(verifyTimer);introPending=false;
  mode=sceneMode(preference,enabled()&&online&&native3D);
  status();if(!amap||!online)return;
  const tilt=mode==='3D',immediate=!animate||reduced.matches;
  try{
   if(sceneFeatures!==enabled()){
    amap.setFeatures(enabled()?['bg','road','building']:['bg','road','building','point']);
    sceneFeatures=enabled()
   }
   amap.setStatus({pitchEnable:native3D,rotateEnable:true});
   if(!tilt)amap.setRotation(0,immediate,500);
   if(native3D)amap.setPitch(tilt?46:0,immediate,500);
   amap.setStatus({pitchEnable:tilt,rotateEnable:tilt||!enabled()});
   if(tilt){
    const instance=amap;
    verifyTimer=setTimeout(()=>{
     if(instance===amap&&enabled()&&mode==='3D'&&amap.getZoom()>=10&&!(amap.getPitch()>0))fallbackMap(instance)
    },immediate?180:850)
   }
  }catch{if(native3D){const instance=amap;queueMicrotask(()=>fallbackMap(instance))}}
  layoutPins()
 }
 function activate(){
  $('work').classList.toggle('siteDesk',enabled());
  hover=null;shiftUntil=0;clearTimeout(noticeTimer);$('sceneMessage').hidden=true;
  cancelAnimationFrame(raf);cancelAnimationFrame(metricsFrame);raf=metricsFrame=0;
  model=transition=previousMetrics=selectedPoint=null;panel.classList.remove('establish');
  nodes.clear();links.clear();areas.clear();host.replaceChildren();
  if(current==='site'||current==='find')camera();else clearTimeout(verifyTimer)
 }
 function mapReady(three){
  native3D=three;tilesPending=online;sceneFeatures=null;
  // Do not start a camera animation behind unloaded tiles.
  introPending=three&&enabled()&&!entered&&!reduced.matches&&preference==='3D';
  if(introPending){mode='3D';status()}else camera()
 }
 function completed(){
  if(!tilesPending)return;
  tilesPending=false;
  if(introPending)camera(true);else status();
  if(enabled()&&!entered)draw()
 }
 // Any input wins over the one-time entrance, including an early edit while tiles load.
 function interruptIntro(){
  if(!enabled()||(entered&&!transition?.intro&&!panel.classList.contains('establish')))return;
  if(introPending)camera();
  if(transition?.intro){transition=null;project()}
  panel.classList.remove('establish');entered=true
 }
 for(const event of ['pointerdown','wheel','keydown'])$('work').addEventListener(event,interruptIntro,{capture:true,passive:true});
 function block(){blocked=true;native3D=false;clearTimeout(verifyTimer)}
 function choose(next){
  if(!online||next==='3D'&&!native3D||!enabled())return;
  preference=next;try{localStorage.setItem(preferenceKey,next)}catch{}
  camera(true)
 }
 $('flatMap').onclick=()=>choose('2D');$('cityMap').onclick=()=>choose('3D');
 $('north').onclick=()=>amap?.setRotation(0,reduced.matches,350);
 $('streetView').onclick=()=>{
  if(!amap)return;
  if(amap.getZoom()>=16){$('workFit').click();return}
  const c=ranks[selected];if(c)amap.setZoomAndCenter(16.9,c.p,reduced.matches,480)
 };
 $('expandScene').onclick=()=>$('mapBtn').click();
 function expand(on){
  const b=$('expandScene');b.setAttribute('aria-expanded',on);b.title=on?'退出大图':'放大查看';b.setAttribute('aria-label',b.title);
  b.firstChild.firstChild.setAttribute('d',on?'M4 9h5V4m6 0v5h5M9 20v-5H4m16 0h-5v5':'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5')
 }
 desktop.onchange=()=>{
  if(current!=='site')return;
  activate();lastFit='';amap?.resize?.();render();
  if(desktop.matches&&online&&!native3D&&!blocked)recreateWorkMap()
 };
 document.addEventListener('visibilitychange',()=>{if(enabled()&&!document.hidden)project()});
 reduced.onchange=()=>{if(enabled()){transition=null;project();decision()}};
 $('moreWeights').onclick=()=>{
  const more=$('moreWeights'),open=more.getAttribute('aria-expanded')!=='true';
  more.setAttribute('aria-expanded',open);$('weightList').classList.toggle('expanded',open);
  if(!open)$('weightList').scrollTop=0;weights()
 };
 function weights(){
  const count=$('weightList').querySelectorAll('[data-seller]').length,more=$('moreWeights');
  more.hidden=count<=4;more.textContent=more.getAttribute('aria-expanded')==='true'?'收起列表':'展开其余 '+Math.max(0,count-4)+' 家';
  if(enabled())$('rad').style.setProperty('--range',((+$('rad').value-.5)/14.5*100)+'%')
 }
 function scrollTo(id){
  if($('workMapPanel').classList.contains('wideMap'))fullMap(false);
  $(id).scrollIntoView({block:'center',behavior:reduced.matches?'instant':'smooth'})
 }
 $('choiceDetail').onclick=()=>scrollTo('detail');
 $('quickReview').onclick=()=>{if(siteReview?.result)scrollTo('siteRoad');else requestReview()};
 function describe(){
  if(!enabled())return;
  const c=ranks[selected];if(!c)return;
  const road=roadRow(c),el=$('choiceDetail'),shop=c.shop;
  const index=[...ranks].sort((a,b)=>a.cost-b.cost||b.cover-a.cover||a.km-b.km).indexOf(c)+1;
  const title=shop?shop.name:c.label+(selected===0?' · 首选':'');
  const sub=shop?(shop.rent!==''?'月租 '+money(+shop.rent):'月租待核')+'\n直线排名第 '+index:areaText(c)||F(c.p,4);
  el.firstElementChild.textContent=title;el.lastElementChild.textContent=sub;el.title=title+' · '+sub+' · 查看方案详情';
  $('drivingKm').textContent=road?'高德路网 '+road.roadKm.toFixed(1)+' km'+(points.filter(s=>s.active).length>25?'（前25）':''):''
 }
 function decision(){
  cancelAnimationFrame(metricsFrame);
  const c=ranks[selected];$('decision').hidden=!c;
  if(!c){previousMetrics=null;return}
  describe();
  const button=$('quickReview');button.disabled=!!siteReview?.pending;
  button.textContent=siteReview?.pending?'复核中…':siteReview?.result?'路网第 '+roadRow(c).roadRank+' ↓':siteReview?.error?'重试复核 →':'路网复核 →';
  const start=performance.now(),to=[c.km,c.far,c.cover];
  const from=previousMetrics?.some((n,i)=>n!==to[i])?previousMetrics:to;
  function update(now){
   const t=reduced.matches||from===to?1:Math.min(1,Math.max(0,(now-start)/460));
   previousMetrics=to.map((n,i)=>t===1?n:n+(from[i]-n)*(1-t)**3);
   const [km,far,cov]=previousMetrics;
   $('weeklyKm').textContent=km.toFixed(1)+' km';$('farthestKm').textContent=far.toFixed(2)+' km';$('siteCoverage').textContent=Math.round(cov)+'%';
   if(t<1)metricsFrame=requestAnimationFrame(update)
  }
  update(start)
 }
 function message(){
  const s=points.find(p=>p.id===(hover||focusSupplier)),c=ranks[selected];
  const bar=$('sceneMessage');
  const moving=siteShift&&performance.now()<shiftUntil;
  const feedback=siteReview?.error||(moving?$('siteInfo').textContent:'');
  const supplier=s?s.name+' · '+(s.active?s.freq+' 次/周':'未参与选址')+(c?' · 至'+c.label+'直线 '+dist(s.p,c.p).toFixed(2)+' km':'')+(focusSupplier===s.id?' · '+(s.mat||'物料待核实'):''):'';
  bar.textContent=!c?$('results').textContent:moving&&!focusSupplier?feedback:supplier||feedback;
  bar.hidden=!bar.textContent;
  clearTimeout(noticeTimer);
  if(moving)noticeTimer=setTimeout(()=>{message();project()},Math.max(10,shiftUntil-performance.now()+5))
 }
 function highlight(id,reveal=false){
  hover=id;
  const hot=hover||focusSupplier;
  for(const [key,item] of nodes)if(item.data.id){
   const match=item.data.id===hot;
   item.pin.setAttribute('aria-pressed',item.data.id===focusSupplier);item.tag.setAttribute('aria-pressed',item.data.id===focusSupplier);
   item.pin.classList.toggle('hot',match);item.tag.classList.toggle('hot',match);
   links.get(key)?.classList.toggle('hot',match)
  }
  host.classList.toggle('hasHover',!!hot&&links.has(hot));
  const list=$('weightList');
  for(const row of list.querySelectorAll('[data-seller]')){
   const match=+row.dataset.seller===hot;
   row.classList.toggle('linked',match);
   if(match&&reveal&&$('siteWeights').open){
    if(!row.offsetHeight&&!list.classList.contains('expanded'))$('moreWeights').click();
    const y=row.getBoundingClientRect().top-list.getBoundingClientRect().top;
    if(y<0||y+row.offsetHeight>list.clientHeight)list.scrollTop+=y-(list.clientHeight-row.offsetHeight)/2
   }
  }
  message();if(reveal)layoutPins()
 }
 function bindHover(el,selector,attr){
  const seller=target=>Number(target?.closest?.(selector)?.dataset[attr])||null;
  for(const [event,key] of [['pointerover','target'],['pointerout','relatedTarget'],['focusin','target'],['focusout','relatedTarget']])el.addEventListener(event,e=>{
   if(!enabled())return;
   const id=seller(e[key]);if(id!==hover)highlight(id,el===host&&!!id)
  })
 }
 bindHover(host,'[data-supply]','supply');bindHover($('weightList'),'[data-seller]','seller');
 host.onclick=e=>{
  const b=e.target.closest('[data-key]');if(!b)return;
  const s=nodes.get(b.dataset.supply?+b.dataset.supply:b.dataset.key)?.data;if(!s)return;
  if(s.id){focusSupplier=focusSupplier===s.id?null:s.id;pinInfo();highlight(null);layoutPins()}
  else{hover=null;selectWorkPin(s)}
 };
 function svg(type,parent,cls){
  const el=document.createElementNS(svgNS,type);el.setAttribute('class',cls);parent.append(el);return el
 }
 function button(cls,key){
  const b=document.createElement('button');b.className=cls;b.dataset.key=key;
  if(typeof key==='number')b.dataset.supply=key;
  host.append(b);return b
 }
 const ring=Array.from({length:48},(_,i)=>[Math.cos(i*Math.PI/24),Math.sin(i*Math.PI/24)]);
 const mix=(a,b,t)=>a&&t<1?[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]:b;
 function draw(){
  if(!enabled())return;
  const firstFrame=online&&!tilesPending&&!entered,old=model;
  if(firstFrame)entered=true;
  status();decision();
  const target=ranks[selected]?.p;
  const active=points.filter(p=>p.active&&p.freq>0),maximum=Math.max(1,...active.map(p=>p.freq));
  const activeIndex=new Map(active.map((s,i)=>[s.id,i]));
  const all=[...ranks,...points],keys=new Set(all.map(s=>s.id||s.label));
  if(!host.firstChild){
   const layer=svg('svg',host,'supplySvg');layer.setAttribute('aria-hidden','true');
   svg('g',layer,'footprints');svg('g',layer,'connections');svg('g',layer,'leaders');svg('g',layer,'shiftTrace')
  }
  const changed=old&&target&&selectedPoint&&dist(target,selectedPoint)>.00001;
  // At street zoom a changed target may be kilometres outside the viewport.
  // Never move the camera just because the user pans or switches mode.
  if(online&&target&&old?.target&&dist(target,old.target)>.00001){
   const q=projectPoint(target);
   if(q&&(q[0]<48||q[1]<105||q[0]>host.clientWidth-65||q[1]>host.clientHeight-124))amap.setCenter(target,reduced.matches,480)
  }
  if(changed||firstFrame&&!transition){
   transition=reduced.matches?null:{start:performance.now(),duration:firstFrame?1250:670,from:firstFrame?null:selectedPoint,intro:firstFrame,
    zones:new Map([...nodes].map(([k,n])=>[k,n.shown]))}
  }else if(!target)transition=null;
  if(firstFrame&&target&&!changed&&!reduced.matches&&!siteShift&&!siteReview){
   panel.classList.add('establish');
   $('decision').onanimationend=()=>panel.classList.remove('establish')
  }
  model={target,active};
  for(const [key,n] of nodes)if(!keys.has(key)){
   n.pin.remove();n.tag.remove();n.line.remove();areas.get(key)?.remove();areas.delete(key);nodes.delete(key)
  }
  for(const [key,path] of links)if(!target||!activeIndex.has(key)){path.remove();links.delete(key)}
  for(const [i,data] of all.entries()){
   const key=data.id||data.label,supplier=!!data.id;
   let node=nodes.get(key);
   if(!node){
    const pin=button('scenePin',key),tag=button('sceneTag',key),line=svg('path',host.querySelector('.leaders'),'guide');
    pin.tabIndex=-1;
    pin.innerHTML=supplier?'<i class="columnBase"></i><i class="columnBody"></i><i class="columnTop"></i>':data.shop?'<i class="storeGlyph">▥</i>':'<i class="drop"></i>';
    node={pin,tag,line};nodes.set(key,node)
   }
   const {tag,pin}=node;
   node.data=data;node.on=!supplier&&i===selected;
   const road=!supplier&&roadRow(data),winner=road?.roadRank===1;
   const freq=data.active?data.freq:0,h=columnHeight(freq,data.active);
   const kind=supplier?h?'bar':'idle':data.shop?'store':i===0?'primaryZone':'otherZone';
   node.kind=kind;node.height=supplier?h||8:data.shop?36:i===0?62:38;
   const title=supplier?data.name+' · '+(h?freq+' 次/周':'未参与选址'):siteName(data)+(winner?' · 路网首选':'');
   for(const el of [pin,tag]){
    el.dataset.kind=kind;el.setAttribute('aria-label',title);el.setAttribute('aria-pressed',supplier?data.id===focusSupplier:node.on);
    el.style.setProperty('--column',node.height+'px');el.style.setProperty('--order',Math.min(i,12));
   }
   const rankText=winner?(siteReview.result.reversed?' · 路网反超':' · 路网首选'):i===0?' · 首选':'';
   tag.innerHTML=supplier?'<span>'+esc(pinName(data))+'</span><b>'+(h?freq+'次/周':'未参与')+'</b>':esc(data.shop?.name||data.label)+rankText;
   if(!supplier){
    if(!areas.has(key))areas.set(key,svg('path',host.querySelector('.footprints'),'zoneArea'));
    const shape=areas.get(key);shape.dataset.kind=kind;shape.classList.toggle('chosen',node.on)
   }else if(h&&target){
    let group=links.get(key);
    if(!group){
     group=svg('g',host.querySelector('.connections'),'relation');group.dataset.from=key;
     svg('path',group,'edge');svg('path',group,'arc');links.set(key,group)
    }
    group.dataset.to=ranks[selected].label;
    const style=linkStyle(freq,maximum);
    group.style.setProperty('--strength',style.opacity);group.style.setProperty('--stroke',style.width+'px');
    group.style.setProperty('--offset',-(i%7)*.67+'s');
    const sparkle=activeIndex.get(key)<20;
    if(sparkle&&!group.querySelector('circle'))svg('circle',group,'parcel').setAttribute('r','3.4');
    if(!sparkle)group.querySelector('circle')?.remove()
   }
  }
  highlight(hover);project()
 }
 // Reproject only on view changes and bounded transitions. CSS moves parcels along the same paths.
 function project(){
  cancelAnimationFrame(raf);raf=0;
  if(!model||!enabled()||!projectPoint)return;
  const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;
  const now=performance.now(),intro=transition?.intro;
  const raw=transition?Math.min(1,Math.max(0,(now-transition.start)/transition.duration)):1;
  const t=1-(1-raw)**3,position=p=>{
   const q=p&&projectPoint(p);return q&&Number.isFinite(q[0]+q[1])?q:null
  };
  selectedPoint=model.target&&mix(transition?.from,model.target,t);
  const end=position(selectedPoint);
  const zoom=online?amap.getZoom():14;
  const sparse=zoom<12.6||model.active.length>28;
  if(online){
   $('north').firstChild.style.transform=`rotate(${amap.getRotation()}deg)`;
   const text=zoom>=16?'网络全览':'近看街区';
   if($('streetView').lastChild.textContent!==text)$('streetView').lastChild.textContent=text
  }
  // Read control geometry before writing to the SVG to avoid repeated layout flushes.
  const reserved=[{x:0,y:0,r:345,b:68},{x:w-75,y:0,r:w,b:265}];
  for(const id of ['sceneMessage','sceneStatus','sceneKey','decision']){
   const box=$(id);if(box.hidden)continue;
   const x=box.offsetLeft,y=box.offsetTop;
   reserved.push({x,y,r:x+box.offsetWidth,b:y+box.offsetHeight})
  }
  const layer=host.querySelector('.supplySvg');
  const trace=layer.querySelector('.shiftTrace');
  if(siteShift&&(!transition||!intro)&&now<shiftUntil){
   trace.innerHTML=shiftOverlay();trace.style.opacity=transition?1:.62
  }else if(trace.firstChild)trace.replaceChildren();
  const visible=[];
  for(const [key,n] of nodes){
   const {data:s,pin,tag,line}=n;
   n.shown=mix(transition?.zones.get(key),s.p,t);
   const xy=position(n.shown),area=areas.get(key),link=links.get(key);
   const show=!!xy&&xy[0]>=0&&xy[0]<=w&&xy[1]>=0&&xy[1]<=h;
   pin.hidden=!show;
   if(!show){tag.hidden=true;line.setAttribute('d','')}
   if(area){
    // Sample the actual planner radius in geographic space, not an ellipse fixed to screen pixels.
    const radius=s.radius*(intro?Math.min(1,raw*2):1),[lng,lat]=n.shown;
    const path=ring.map(([x,y])=>position([lng+x*radius/dx(lat),lat+y*radius/111.2]));
    area.setAttribute('d',path.every(Boolean)?'M'+path.join('L')+'Z':'')
   }
   if(link){
    const path=xy&&end?sceneArc(...xy,...end,mode==='3D'?1:.58):'';
    if(link.firstChild.getAttribute('d')!==path){
     link.firstChild.setAttribute('d',path);link.children[1].setAttribute('d',path)
    }
    const dot=link.querySelector('circle');
    if(dot&&dot.dataset.arc!==path){
     dot.dataset.arc=path;dot.style.display=path?'':'none';if(path)dot.style.offsetPath=`path("${path}")`
    }
   }
   if(!show)continue;
   const [x,y]=xy;
   pin.style.transform=`translate3d(${x}px,${y}px,0) translate(-50%,-100%)`;
   const priority=n.on?0:s.id===focusSupplier?1:!s.id?2:s.active?3:4;
   visible.push({x,y,n,priority});
  }
  visible.sort((a,b)=>a.priority-b.priority||(b.n.data.freq||0)-(a.n.data.freq||0));
  const bounds=reserved.concat(visible.map(({x,y,n})=>{
   const pad=n.kind==='primaryZone'?25:n.data.id?12:16;
   return {x:x-pad,y:y-n.height-6,r:x+pad,b:y+6}
  }));
  let labels=0;
  // Group layout reads, then write transforms. At high density keep every anchor but rank the labels.
  for(const item of visible){
   const {n,priority}=item;
   const display=priority<3||priority===3&&labels++<(sparse?5:16);
   n.tag.hidden=!display;
   const compact=sparse&&priority===3;
   if(n.tag.classList.contains('compact')!==compact)n.tag.classList.toggle('compact',compact)
  }
  for(const {n} of visible)if(!n.tag.hidden){n.width=n.tag.offsetWidth;n.labelHeight=n.tag.offsetHeight}
  for(const {x,y,n,priority} of visible){
   const {tag,line,width:tw,labelHeight:th}=n;
   line.setAttribute('d','');if(tag.hidden){n.pin.tabIndex=0;continue}
   const tip=y-n.height;
   const spots=[[x,tip-th-11],[x,y+15],[x-tw/2-23,tip-th/2],[x+tw/2+23,tip-th/2],
    [x-tw/2-21,y-th/2],[x+tw/2+21,y-th/2],[x,tip-th-49],[x-78,tip-th-14],[x+78,tip-th-14],[x,y+52],
    [x-tw/2-23,tip+10],[x+tw/2+23,tip+10],[x-tw/2-36,y+15],[x+tw/2+36,y+15],[x-tw/2-44,tip-th-12],[x+tw/2+44,tip-th-12]];
   if(priority<=3)for(let i=1;i<=(priority<3?4:2);i++)for(const offset of [-1,0,1])spots.push([x+offset*(tw+15),tip-th-i*38],[x+offset*(tw+15),y+15+i*38]);
   let placed=false;
   for(const [cx,top] of spots){
    const left=Math.max(9,Math.min(w-9-tw,cx-tw/2)),right=left+tw,bottom=top+th;
    if(top<8||bottom>h-30||bounds.some(b=>left<b.r+4&&right>b.x-4&&top<b.b+4&&bottom>b.y-4))continue;
    bounds.push({x:left,y:top,r:right,b:bottom});
    tag.style.transform=`translate3d(${Math.round(left)}px,${Math.round(top)}px,0)`;
    const u=Math.max(left+6,Math.min(right-6,x)),v=Math.max(top,Math.min(bottom,tip));
    if(Math.abs(u-x)>8||top>y||tip-bottom>20)line.setAttribute('d',`M${x} ${top>y?y:tip}L${u} ${v}`);
    placed=true;break
   }
   tag.hidden=!placed;
   n.pin.tabIndex=placed?-1:0
  }
  if(raw<1&&!document.hidden)raf=requestAnimationFrame(project);else transition=null
 }
 $('sceneKey').ontoggle=layoutPins;
 return {enabled,completed,weightFeedback,supported,mapReady,block,activate,weights,draw,project,describe,expand,status,camera,
  get tilted(){return mode==='3D'},get native3D(){return native3D}}
}

;

'use strict';
const portable=true;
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
 const qyMode=$('goal')?.value==='qianyu'&&c.qianyuScore!==null&&Number.isFinite(c.supplyRank);
 const qyShift=qyMode&&c.supplyRank!==i+1?'<span class="tag '+(i+1<c.supplyRank?'good':'warm')+'">千舆 #'+c.supplyRank+'→#'+(i+1)+'</span>':qyMode?'<span class="tag">千舆综合 '+Math.round(c.qianyuScore*100)+'</span>':'';
 const corridor=spatialPnlConfig.includePoolCorridor?corridorCheck(c):null;
 const corridorBadge=corridor?'<small class="corridorBadge '+(corridor.status==='eligible_road'?'good':corridor.status==='eligible_est'?'estimate':corridor.status==='detour_rejected'?'bad':'')+'">'+(corridor.status==='eligible_road'?'可蹭走廊 · 实测':corridor.status==='eligible_est'?'疑似顺路 · 待路网核验':corridor.status==='detour_rejected'?'走廊死角 · 绕路超余量':'周边暂无拼单走廊')+'</small>':'';
 return '<button class="item siteItem" aria-pressed="'+(selected===i)+'" data-choice="'+i+'"><span class="rank'+(c.shop?' shopRank':'')+'">'+(c.shop?'铺'+c.shop.id:'ABC'[i])+'</span>'+
  '<span class="grow"><span class="flex between"><strong>'+esc(c.shop?.name||c.label)+'</strong><span class="flex">'+badge+qyShift+'</span></span>'+areaMark(c)+
  '<small>直线周往返 '+c.km.toFixed(1)+' km · 最远 '+c.far.toFixed(2)+' km · 覆盖 '+c.cover+'%</small>'+
  (road?'<small class="roadMetric">高德路网 '+road.roadKm.toFixed(1)+' km / '+road.roadMin+' 分钟'+(siteSupplierCount>25?' · 仅前 25 点':'')+'</small>':'')+
  (c.qianyuHint?'<small class="qyMetric">'+esc(c.qianyuHint)+'</small>':'')+
  corridorBadge+'<small class="siteCoords">'+F(c.p,4)+'</small></span></button>'
}
function siteDetails(r){
 const cur=rows.filter(siteRow).reduce((v,s)=>v+2*s.freq*dist(s.p,origin),0),diff=cur-r.km;
 const shop=r.shop;
 return '<div class="detailhead"><div><h2>'+esc(siteName(r))+areaMark(r)+'</h2><small>高德坐标 '+F(r.p,5)+(shop?'<span id="detailRent">'+(shop.rent!==''?' · 月租 '+money(+shop.rent):'')+'</span>':'')+'</small></div>'+
  '<div class="flex"><button data-locate>定位到片区</button>'+marker(r.p,r.label,shop?'高德看铺导航':'高德看铺')+'</div></div>'+
  (shop?'<div class="flex shopEdit">'+shopActions(shop)+'</div>':'')+
  '<div class="subgrid">'+[[r.km.toFixed(1)+' km','每周往返直线总长'],[r.far.toFixed(2)+' km','距最远供货点'],[r.cover+'%','半径内补货占比']].map(([n,t])=>'<div><div class="big">'+n+'</div><small>'+t+'</small></div>').join('')+'</div>'+
  '<p class="hint">与出发点相比，每周直线往返'+(diff>=0?'少':'多')+Math.abs(diff).toFixed(1)+' 公里。圆圈仅示意考察范围，地名取自附近区域，实际铺位需到场核实。</p>'+
  qianyuSiteDiagnosticHtml(r)
}

function plan(){
 const list=rows.filter(siteRow),rad=+$('rad').value,goal=$('goal').value;
 if(list.length<2)return [];
 const {a,b,c,d,mid}=box(list.map(s=>s.p)),x=dx(mid[1]),span=Math.max((b-a)*x,(d-c)*111.2);
 if(span<.02||span>180)return [];
 const freq=list.reduce((n,s)=>n+s.freq,0);
 const grid=qyHeatPoints('competitor').points.filter(pt=>pt.meta);
 const gridStats={grid,maxComp:Math.max(1,...grid.map(pt=>pt.meta.comp)),maxSup:Math.max(1,...grid.map(pt=>pt.meta.sup))};
 function score(p,label=''){
  let sum=0,far=0,covered=0;
  for(const s of list){const k=dist(p,s.p);sum+=k*s.freq;far=Math.max(far,k);if(k<=rad)covered+=s.freq}
  const nearest=Math.min(...corridorSamples.map(x=>Math.min(...x.points.slice(0,-1).map((q,i)=>corridorDistanceKm(p,q,x.points[i+1])))));
  const corridorBenefit=spatialPnlConfig.includePoolCorridor&&nearest<=1.8?Math.max(0,1.8-nearest)*Math.min(freq,8)*.18:0;
  const baseCost=goal==='cover'?-covered-corridorBenefit:goal==='max'?far-corridorBenefit:sum/freq-corridorBenefit;
  const qy=qianyuEvaluatePoint(p,sum*2,label,gridStats);
  return {p,km:sum*2,far,cover:Math.round(covered/freq*100),corridorDistanceKm:nearest,poolBenefit:corridorBenefit,
   baseCost,qianyuScore:qy?.score??null,qianyuHint:qy?.hint||'',
   cost:goal==='qianyu'&&Number.isFinite(qy?.score)?-qy.score:baseCost}
 }
 const cells=[];
 const step=span/36;
 for(let i=-18;i<=18;i++)for(let j=-18;j<=18;j++){
  const p=[mid[0]+step*i/x,mid[1]+step*j/111.2];cells.push(score(p))
 }
 cells.sort((a,b)=>a.cost-b.cost||b.cover-a.cover||a.km-b.km);
 const best=[];
 for(const cell of cells){
  if(best.every(t=>dist(cell.p,t.p)>=span*.17))best.push({...cell,label:'片区 '+'ABC'[best.length],radius:span*.076});
  if(best.length===3)break
 }
 for(const shop of shortlist)best.push({...score(shop.p,shop.name),label:'备选铺 '+shop.id,shop,radius:span*.05});
 const bySupply=[...best].sort((u,v)=>u.baseCost-v.baseCost||v.cover-u.cover||u.km-v.km);
 bySupply.forEach((item,idx)=>{item.supplyRank=idx+1});
 if(goal==='qianyu'&&best.some(item=>item.qianyuScore!==null)){
  best.sort((u,v)=>(v.qianyuScore??-1)-(u.qianyuScore??-1)||u.baseCost-v.baseCost);
 }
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
 showMethod(hits);draw();
 if(typeof syncQianyuWorkbench==='function')syncQianyuWorkbench()
}
function marker(p,name,text){return '<a class="btn" rel="noopener noreferrer" target="_blank" href="https://uri.amap.com/marker?position='+F(p,6).replace(' ','')+'&name='+encodeURIComponent(name)+'&coordinate=gaode&src=locchain">'+text+'</a>'}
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
 const {mid,a,b,c,d}=box(qyFitPoints(pins)),x=dx(mid[1]);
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
 if(site&&typeof qianyuSvgOverlays==='function')html+=qianyuSvgOverlays(xy,scale);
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
const localHelp='在附近供应商页可直接查高德商家，商家电话以公开信息为准。';
$('near').onclick=()=>findMore($('q').value.trim());
// Work maps keep supplier details on the page. Labels are anchored to the
// original positions, with leader lines when several points are close together.
let mapBusy=false,mapFailed=false,frame=0,focusSupplier=null,workPins=[],projectPoint=null;
const ownMapService=document.documentElement.dataset.entry==='qianyu'&&location.protocol!=='file:';
const mapOrigin=ownMapService||document.documentElement.dataset.pool==='shared'||!portable?location.origin:'https://pulian-tong.zhu30164.chatgpt.site';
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
 const key=String(site)+(desk?pins.filter(s=>s.id||s.shop):pins).map(s=>F(s.p)).join(';')+(site&&qyLayerState.heat!=='off'?qianyuStore?.meta.importedAt||'':'');
 if(key!==lastFit&&pins.length){
  lastFit=key;
  const {a,b,c,d,mid}=box(qyFitPoints(pins));
  const w=Math.max(120,$('plot').clientWidth-(desk?216:$('plot').clientWidth<490?98:156));
  const h=Math.max(120,$('plot').clientHeight-(desk?242:145));
  const z=Math.log2(156543*Math.cos(mid[1]*Math.PI/180)/Math.max(1,(b-a)*dx(mid[1])*1000/w,(d-c)*111200/h));
  // Use the same safe extent in both views (including top controls and the lower card).
  amap.setZoomAndCenter(Math.min(17,Math.max(3,Math.floor(z*10)/10)),mid,true)
 }
 projectPoint=p=>{if(!amap)return null;const q=amap.lngLatToContainer(new AMap.LngLat(...p));return q&&[q.x,q.y]};
 if(typeof drawQianyuLiveOverlays==='function')drawQianyuLiveOverlays();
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
 if(typeof clearQianyuLiveOverlays==='function')clearQianyuLiveOverlays(true);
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
 if(current==='pool'){corridorWorkbench.enter();tripHall.enter()}else{corridorWorkbench.leave();tripHall.leave()}
 stopQianyuTidePlay();
 if(typeof syncQianyuWorkbench==='function')syncQianyuWorkbench();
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
 dialog('确认找料需求','<form class="stack" id="intentForm"><label>一句话描述<textarea id="phrase" rows="2" maxlength="180" placeholder="20 分钟内要 12 颗 M3×10 内六角螺丝"></textarea></label><div class="flex"><button type="button" id="localParse">本地识别</button></div><p class="hint">在浏览器里识别规格和数量。请勿填写个人信息。</p><label>品名与规格<input id="intentMat" required maxlength="100" list="names"></label><div class="cols"><label>数量<input id="intentQty" type="number" min="1" max="1000000" required></label><label>自提时限（分钟）<input id="intentMinutes" type="number" min="1" max="1440" required></label></div><label>出发方式<select id="intentMode">'+$('speed').innerHTML+'</select></label><p role="status" class="hint" id="parserMsg"></p><button class="primary">确认并查找</button></form>');
 const form=$('intentForm');if(profile)$('phrase').placeholder=exampleText();
 $('phrase').value=t;
 function fill(v){
  $('intentMat').value=String(v.mat??'').slice(0,100);$('intentQty').value=v.qty??'';$('intentMinutes').value=v.minutes??'';$('intentMode').value=['4.5','12','25'].includes(String(v.mode))?v.mode:'12';
  $('parserMsg').textContent='请补齐空缺并确认规格。数量按同一单位比较，箱、盒与单件不能直接互换。'
 }
 $('localParse').onclick=()=>fill(readIntent($('phrase').value));
 $('phrase').oninput=$('localParse').onclick;
 if(t)$('localParse').click();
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
  const url=mapURL('/maps/site-check');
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
  guestRoute(r);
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
const spatialPnlConfig={kmCost:2.5,includePoolCorridor:false,poolSavePerOrder:15,includeTimeCost:true,loadMinPerVisit:6,hourlyWage:40,avgTicket:16,grossMarginRate:.6};
const corridorSamples=[
 {id:'corridor-th-01',name:'天河饮品午间日配线',points:[[113.302,23.121],[113.350,23.148]],marginLeftMin:12},
 {id:'corridor-th-02',name:'珠江新城包材补给线',points:[[113.307,23.111],[113.342,23.126]],marginLeftMin:10}
];
const corridorDistanceKm=(p,a,b)=>{
 const lat=(p[1]+a[1]+b[1])/3,scale=111.32*Math.cos(lat*Math.PI/180),dy=111.2;
 const px=(p[0]-a[0])*scale,py=(p[1]-a[1])*dy,bx=(b[0]-a[0])*scale,by=(b[1]-a[1])*dy;
 const t=Math.max(0,Math.min(1,(px*bx+py*by)/(bx*bx+by*by||1)));
 return Math.hypot(px-t*bx,py-t*by)/1000;
};
function corridorCheck(c){
 if(!c)return {status:'none',name:'',monthlySavings:0,eligibleWeeklyOrders:0};
 const nearest=corridorSamples.map(x=>({...x,straightDistKm:Math.min(...x.points.slice(0,-1).map((p,i)=>corridorDistanceKm(c.p,p,x.points[i+1])))})).sort((a,b)=>a.straightDistKm-b.straightDistKm)[0];
 const freq=Math.max(0,rows.filter(siteRow).reduce((n,s)=>n+s.freq,0));
 if(!nearest||nearest.straightDistKm>1.8)return {status:'none',name:'',straightDistKm:nearest?.straightDistKm||null,monthlySavings:0,eligibleWeeklyOrders:0};
 const detourMin=Math.max(2,Math.ceil(nearest.straightDistKm*2.4+2));
 const eligible=detourMin+spatialPnlConfig.loadMinPerVisit<=nearest.marginLeftMin;
 const eligibleWeeklyOrders=eligible?Math.min(freq,8):0;
 const status=eligible?(siteReview?.result?'eligible_road':'eligible_est'):'detour_rejected';
 return {status,name:nearest.name,straightDistKm:nearest.straightDistKm,detourMin,marginLeftMin:nearest.marginLeftMin,eligibleWeeklyOrders,monthlySavings:eligibleWeeklyOrders*4.33*spatialPnlConfig.poolSavePerOrder};
}
function pnlSnapshot(c,data,road){
 const lineKm=c?.km??0;
 const soloFreightMonthly=monthlySupply({lineKm,roadKm:road?.roadKm,rate:spatialPnlConfig.kmCost,manualSupply:data?.manualSupply,supply:data?.supply})||0;
 const freq=Math.max(0,rows.filter(siteRow).reduce((n,s)=>n+s.freq,0));
 const driveMin=road?.roadMin??(lineKm*1.3/25*60);
 const timeCostMonthly=spatialPnlConfig.includeTimeCost?((driveMin+freq*spatialPnlConfig.loadMinPerVisit)/60)*4.33*spatialPnlConfig.hourlyWage:0;
 const corridor=spatialPnlConfig.includePoolCorridor?corridorCheck(c):{status:'none',monthlySavings:0,eligibleWeeklyOrders:0};
 const poolSavingsMonthly=Math.min(Math.max(0,corridor.monthlySavings||0),soloFreightMonthly);
 const supplyCost=soloFreightMonthly-poolSavingsMonthly+timeCostMonthly;
 const nominalRent=data?.rent===''||data?.rent===undefined?null:Number(data.rent);
 return {id:c?.label||data?.label,name:c?siteName(c):data?.label,sourceType:road?'road':data?.manualSupply?'manual_override':'estimate',nominalRent,soloFreightMonthly,poolSavingsMonthly,timeCostMonthly,supplyCost,effectiveRent:nominalRent===null?null:nominalRent+supplyCost,corridor};
}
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
 spatialPnlConfig.kmCost=$('kmCost').validity.valid?num('kmCost'):2.5;
 const totals=cols.map(({name,c,data,road},i)=>{
  if(c){
   const value=monthlySupply({lineKm:c.km,roadKm:road?.roadKm,rate:spatialPnlConfig.kmCost,manualSupply:data.manualSupply,supply:data.supply});
   if(!data.manualSupply)$('supply'+i).value=value===null?'':value.toFixed(2);
   $('basis'+i).textContent=data.manualSupply?'手动填写':(road?'高德路网 '+road.roadKm.toFixed(1):'直线折算 '+(c.km*1.3).toFixed(1))+' km/周'
  }
  const el=$('net'+i);
  el.closest('section').classList.remove('bestCost');
  if(!c)return null;
  const snap=pnlSnapshot(c,data,road);
  el.textContent=snap.nominalRent===null?'月供应链总开支 '+money(snap.supplyCost):'等效真实月租 '+money(snap.effectiveRent);
  return {...snap,name,i,minutes:road?.roadMin}
 });
 if(totals.length<2||totals.includes(null)){
  result.textContent=totals.length<2?'请选择至少两个铺位。':'请选择有效片区后继续比较。';return
 }
 const allRent=totals.every(t=>t.nominalRent!==null);
 const best=totals.reduce((a,b)=>a.supplyCost<=b.supplyCost?a:b);
 const winners=totals.filter(t=>(allRent?t.effectiveRent:t.supplyCost)===(allRent?best.effectiveRent:best.supplyCost));
 for(const t of winners)$('net'+t.i).closest('section').classList.add('bestCost');
 const title=allRent?'等效真实月租对比':'月供应链总开支对比';
 result.innerHTML='<h3>'+title+'</h3><p class="hint">'+(allRent?'已填齐租金，可用于反向谈租。':'尚有铺位未填月租，暂按供应链总开支排名。补齐租金后解锁谈租底线。')+'</p>'+totals.filter(t=>t!==best).map(t=>{
  const diff=allRent?t.effectiveRent-best.effectiveRent:t.supplyCost-best.supplyCost;
  t.deltaVsBestMonthly=Math.max(0,diff);
  t.breakEvenOrdersPerDay=spatialPnlConfig.avgTicket>0&&spatialPnlConfig.grossMarginRate>0?diff/(30*spatialPnlConfig.avgTicket*spatialPnlConfig.grossMarginRate):null;
  const minutes=t.minutes-best.minutes;
  const time=Number.isFinite(minutes)?(minutes?'，每周补货'+(minutes>0?'少花 ':'多花 ')+Math.abs(minutes)+' 分钟':'，每周补货用时相同'):'';
  const corridor=t.corridor?.status==='eligible_road'?'可蹭走廊 · 实测':t.corridor?.status==='eligible_est'?'疑似顺路 · 待路网核验':t.corridor?.status==='detour_rejected'?'走廊死角 · 绕路超余量':'周边暂无拼单走廊';
  return '<p><b>'+esc(t.name)+'</b> 比 '+esc(best.name)+' 每月多花 '+money(diff)+'，全年多花 '+money(diff*12)+time+'。'+(t.breakEvenOrdersPerDay===null?'填写有效客单价与毛利率后自动折算回本单量。':'日均需多卖约 '+t.breakEvenOrdersPerDay.toFixed(1)+' 单才能填平差额。')+'</p><p class="hint">'+corridor+'</p>'
 }).join('')
 $('corridorNotice').textContent=spatialPnlConfig.includePoolCorridor?'已计入本机虚构示范走廊，抵扣仅按估算。完成高德路网复核后请重新计算。':'顺路拼单走廊未计入账本，当前沿用独立补货基线。';
 const allMax=Math.max(1,...totals.map(x=>allRent?(x.effectiveRent||0):x.supplyCost));
 $('pnlSummary').innerHTML='<div class="pnlKpis">'+[['基准项',best.name],['最低月供应链成本',money(best.supplyCost)],['最低等效真实月租',allRent?money(best.effectiveRent):'补齐月租后显示'],['对比项',String(totals.length)+' 个']].map(([n,v])=>'<div><small>'+n+'</small><strong>'+esc(v)+'</strong></div>').join('')+'</div><div class="pnlBars">'+totals.map(t=>{const total=allRent?t.effectiveRent:t.supplyCost;return '<article><div class="flex between"><b>'+esc(t.name)+'</b><span>'+money(total)+'/月</span></div><div class="pnlBar"><i style="width:'+Math.max(4,Math.min(100,total/allMax*100))+'%"></i></div><small>标价 '+(t.nominalRent===null?'待核实':money(t.nominalRent))+' · 补货 '+money(t.soloFreightMonthly)+' · 时间 '+money(t.timeCostMonthly)+' · 拼单抵扣 −'+money(t.poolSavingsMonthly)+'</small></article>'}).join('')+'</div>';
 window.__pulianPnl=totals;
 if(typeof renderPnlQianyuCheck==='function')renderPnlQianyuCheck(totals);
 if(typeof syncQianyuWorkbench==='function')syncQianyuWorkbench()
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
for(const id of ['includePoolCorridor','includeTimeCost','hourlyWage','poolSavePerOrder','avgTicket','grossMargin']){
 const el=$(id);if(!el)continue;
 el.oninput=el.onchange=()=>{
  if(id==='includePoolCorridor')spatialPnlConfig.includePoolCorridor=el.checked;
  if(id==='includeTimeCost')spatialPnlConfig.includeTimeCost=el.checked;
  if(id==='hourlyWage')spatialPnlConfig.hourlyWage=Math.max(0,num(id));
  if(id==='poolSavePerOrder')spatialPnlConfig.poolSavePerOrder=Math.max(0,num(id));
  if(id==='avgTicket')spatialPnlConfig.avgTicket=Math.max(0,num(id));
  if(id==='grossMargin')spatialPnlConfig.grossMarginRate=Math.max(0,Math.min(1,num(id)/100));
  renderRent()
 }
}
$('copyPnl').onclick=async()=>{
 const list=window.__pulianPnl||[];if(!list.length)return toast('请先选择至少两个铺位');
 const lines=['# 铺位空间盈亏对比单','','计算时间：'+new Date().toLocaleString('zh-CN'),'口径：'+(siteReview?.result?'高德路网实测':'直线 × 1.3 估算'),'说明：当前仅页面试算，未计入物业费、实际客流差异与签约附加费。','', '| 铺位 | 标价月租 | 独立补货 | 人工时间 | 拼单抵扣 | 供应链总开支 | 等效真实月租 |','| --- | ---: | ---: | ---: | ---: | ---: | ---: |'];
 lines.push(...list.map(t=>'| '+t.name+' | '+(t.nominalRent===null?'待核实':t.nominalRent.toFixed(2))+' | '+t.soloFreightMonthly.toFixed(2)+' | '+t.timeCostMonthly.toFixed(2)+' | -'+t.poolSavingsMonthly.toFixed(2)+' | '+t.supplyCost.toFixed(2)+' | '+(t.effectiveRent===null?'待核实':t.effectiveRent.toFixed(2))+' |'));
 try{await navigator.clipboard.writeText(lines.join('\n'));toast('已复制空间盈亏对比单')}catch{toast('当前浏览器不支持自动复制，请使用导出 CSV')}
};
$('exportPnl').onclick=()=>{
 const list=window.__pulianPnl||[];if(!list.length)return toast('请先选择至少两个铺位');
 saveCSV([['计算时间','口径','铺位','标价月租','独立补货月开支','人工时间折价','拼单抵扣','月供应链总开支','等效真实月租'],...list.map(t=>[new Date().toISOString(),siteReview?.result?'高德路网实测':'直线估算',t.name,t.nominalRent??'',t.soloFreightMonthly.toFixed(2),t.timeCostMonthly.toFixed(2),t.poolSavingsMonthly.toFixed(2),t.supplyCost.toFixed(2),t.effectiveRent??''])],'铺位空间盈亏对比单')
};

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
  const cfg=await (await fetch(mapURL('/maps/config'),{signal:AbortSignal.timeout(10000)})).json();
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
function enterMarket(){drawMaterials();showGuestMap(guest.term)}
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
function cancelMarketPick(){}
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
function fetchMarket(){showGuestMap()}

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
const qyLanding=document.documentElement.dataset.entry==='qianyu'||new URLSearchParams(location.search).get('demo')==='qianyu';
const profiles=new Map(),shopPreference=qyLanding?'puliantong.qianyu.shop.v1':'puliantong.shop.v1';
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
const qyDemoShop=[...profiles.values()].find(p=>p.label==='奶茶店');
let profile=qyLanding?qyDemoShop:readChoice();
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
 qyPromptOverride=null;
 try{
  if(profile)localStorage.setItem(shopPreference,profile.key);
  else localStorage.removeItem(shopPreference)
 }catch{toast('当前浏览器无法保存偏好，本页仍可使用')}
 market.seq++;searchAbort?.abort();market.started=false;marketLoading=false;
 market.raw=[];market.list=[];market.selected=-1;market.failure='';
 cancelMarketPick();
 specialTask=null;updateShopText();task();showReport(reportByShop.get(shopKey())||null);
 if(typeof syncQianyuWorkbench==='function')syncQianyuWorkbench();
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
 if($('legacyTasksWrap'))$('legacyTasksWrap').open=true;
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
const qianyuByShop=new Map();
let qianyuStore=null;
const qyWeights={supply:45,foot:35,comp:20,compMode:'avoid'};
const qyLayerState={heat:'off',tide:false,tideSlot:9,dayType:'workday',origin:'off',barrier:false};
const qyGeoCache=new Map();
const qyGeoPending=new Set();
let qyGeoRunning=false,qyGeoQueue=[];
let qyLiveOverlays=[],qyTideTimer=null,qyPromptOverride=null;

const qyValidCoord=(lng,lat)=>Number.isFinite(lng)&&Number.isFinite(lat)&&lng>70&&lng<140&&lat>0&&lat<56;
const qyCleanText=v=>String(v??'').replace(/^\uFEFF/,'').trim();
function qyParseNum(v){
 if(v===null||v===undefined||v==='')return null;
 if(typeof v==='number')return Number.isFinite(v)?v:null;
 const s=qyCleanText(v).replace(/,/g,'');
 if(!s)return null;
 if(s.endsWith('%')){const n=Number(s.slice(0,-1));return Number.isFinite(n)?+(n/100).toFixed(6):null}
 const n=Number(s);return Number.isFinite(n)?n:null
}
function qyParseShare(v){
 const n=qyParseNum(v);if(n===null||n<0)return null;
 if(typeof v==='string'&&v.includes('%'))return n;
 return n>1&&n<=100?+(n/100).toFixed(6):n<=1?+n.toFixed(6):null
}
const qyFmtPct=v=>Number.isFinite(v)?(v*100).toFixed(v*100>=10?1:2)+'%':'未取得';
const qyCategoryName=code=>(typeof QIANYU_CATEGORY_NAMES==='object'&&QIANYU_CATEGORY_NAMES[code])||('分类 '+code);
const qyRule=()=>typeof qianyuRuleFor==='function'?qianyuRuleFor(profile?.label||'',profileTerms()):{competitorCodes:['050700'],competitorKeywords:['奶茶'],supplyCodes:['060700','060701','060703','060704','060705','060706','060400'],peakFocus:'午后 12:00-18:00 与晚间 18:00-22:00',peakSlots:[6,7,8,9,10],supplyNote:''};

function extractQianyuJson(raw){
 const text=String(raw||'').trim();
 const blocks=[...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map(m=>m[1]);
 for(const candidate of [...blocks.reverse(),text]){
  const start=candidate.indexOf('{'),end=candidate.lastIndexOf('}');
  if(start<0||end<=start)continue;
  try{
   const parsed=JSON.parse(candidate.slice(start,end+1));
   if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))return parsed
  }catch{}
 }
 throw Error('没有找到可识别的 JSON 对象，请检查是否粘贴了完整的 JSON 代码块')
}
function qyParseCoordFromText(text){
 const m=String(text||'').match(/(1[0-3]\d\.\d{3,}|[7-9]\d\.\d{3,})\s*[,，\s]\s*([1-5]\d\.\d{3,})/);
 if(!m)return null;
 const lng=Number(m[1]),lat=Number(m[2]);
 return qyValidCoord(lng,lat)?[lng,lat]:null
}
function qyParseBearingDeg(b){
 const map={'东':0,'东北':45,'北':90,'西北':135,'西':180,'西南':225,'南':270,'东南':315,'正东':0,'正北':90,'正西':180,'正南':270};
 const key=Object.keys(map).sort((a,b)=>b.length-a.length).find(k=>String(b||'').includes(k));
 return key!==undefined?map[key]:null
}
function qyOffsetPoint(center,bearingText,km){
 const deg=qyParseBearingDeg(bearingText);
 if(!qyValidCoord(center?.[0],center?.[1])||deg===null||!Number.isFinite(km))return null;
 const rad=deg*Math.PI/180;
 const lng=center[0]+(km*Math.cos(rad))/dx(center[1]);
 const lat=center[1]+(km*Math.sin(rad))/111.2;
 return qyValidCoord(lng,lat)?[+lng.toFixed(6),+lat.toFixed(6)]:null
}
function qyExtractOriginsFromText(text){
 const s=String(text||'');
 const out=[],seen=new Set();
 for(const m of s.matchAll(/常驻商圈(?:TOP|top)?\s*[：:]?\s*([^（()；;\n]+)/g)){
  for(const hit of m[1].matchAll(/([\u4e00-\u9fa5A-Za-z0-9·]{2,12})\s*(\d+(?:\.\d+)?)\s*%/g)){
   const name=hit[1],share=+(Number(hit[2])/100).toFixed(4);
   if(!seen.has(name)&&Number.isFinite(share)&&share>0&&share<=1){seen.add(name);out.push({name,share})}
  }
  if(out.length)break
 }
 return out
}
function qyExtractRoutesFromText(findings,zoneScores){
 const lines=[...(findings||[]),...((zoneScores||[]).flatMap(z=>(z.barrierNotes||[]).map(n=>z.zoneId+' '+n)))];
 const seen=new Set(),routes=[];
 for(const line of lines){
  for(const text of String(line||'').split(/[；;。]/)){
   // One finding can contain several routes. A ratio without 绕行 needs distance/time evidence.
   const m=text.match(/([\u4e00-\u9fa5]{2,8})\s*[→\-至到]\s*([\u4e00-\u9fa5]{2,8}?)\s*(?:步行)?(绕行(?:系数)?)?\s*(\d+\.\d+)\s*(?:[（(]\s*(\d+)\s*m\s*\/\s*约?\s*(\d+(?:\.\d+)?)\s*(?:min|分))?/);
   if(!m||(!m[3]&&!m[5]))continue;
   const key=m[1]+'->'+m[2];
   if(seen.has(key))continue;
   seen.add(key);
   routes.push({from:m[1],to:m[2],mode:'walking',roadKm:m[5]?Number(m[5])/1000:null,mins:qyParseNum(m[6]),detourRatio:Number(m[4]),barrierNote:text.slice(0,100)})
  }
 }
 return routes
}
function qyNormalizeGrid(grid){
 if(!Array.isArray(grid?.rows)||!grid.rows.length)return null;
 const columnTotals={},keywordTotals={};
 function counts(raw,totals){
  const entries=[];
  for(const [key,value] of Object.entries(raw||{})){
   const n=qyParseNum(value);
   if(n===null||n<0)continue;
   entries.push([key,n]);
   totals[key]=(Object.hasOwn(totals,key)?totals[key]:0)+n
  }
  return Object.fromEntries(entries)
 }
 const rows=[];
 for(const row of grid.rows){
  const lng=qyParseNum(row?.lng),lat=qyParseNum(row?.lat);
  if(!qyValidCoord(lng,lat))continue;
  rows.push({lng,lat,counts:counts(row.counts,columnTotals),keywords:counts(row.keywords,keywordTotals)})
 }
 if(!rows.length)throw Error('网格缺少有效的中心经纬度，请核对导入数据');
 return {...grid,gridSizeM:qyParseNum(grid.gridSizeM)||500,rows,columnTotals,keywordTotals}
}
function normalizeQianyu(raw){
 const d=raw||{};
 if(Array.isArray(d.rows)&&!d.summary){
  return {
   schemaVersion:'pulian.qianyu.v1',area:d.area||'',center:d.center||'',centerLng:null,centerLat:null,dataWindow:d.date||'',shopProfile:d.shop||'',
   summary:{radii:d.rows.map(r=>({radiusKm:Number(r.radiusKm),supplyCount:qyParseNum(r.parts),competitorCount:null,demandCount:qyParseNum(r.demand),convenienceCount:qyParseNum(r.packaging),quality:'estimated'})).filter(r=>Number.isFinite(r.radiusKm)),keyFindings:[]},
   profile:{quality:'unavailable'},tide:{labels:[],zones:[]},residentOrigins:{quality:'unavailable',residentTop:[],activeTop:[]},hotspots:[],routes:[],zoneScores:[],method:d.method||'',limits:d.limits||''
  }
 }
 const coordFromCenter=qyParseCoordFromText(d.center);
 const centerLng=qyValidCoord(Number(d.centerLng),Number(d.centerLat))?Number(d.centerLng):(coordFromCenter?.[0]??null);
 const centerLat=qyValidCoord(Number(d.centerLng),Number(d.centerLat))?Number(d.centerLat):(coordFromCenter?.[1]??null);
 const findings=Array.isArray(d.summary?.keyFindings)?d.summary.keyFindings.map(String):[];
 const radii=Array.isArray(d.summary?.radii)?d.summary.radii.map(r=>({
  radiusKm:Number(r.radiusKm),supplyCount:qyParseNum(r.supplyCount),competitorCount:qyParseNum(r.competitorCount),
  demandCount:qyParseNum(r.demandCount),convenienceCount:qyParseNum(r.convenienceCount),quality:r.quality||'estimated'
 })).filter(r=>Number.isFinite(r.radiusKm)):[];
 const tideRows=Array.isArray(d.tide?.zones)?d.tide.zones.filter(z=>Array.isArray(z?.values)&&z.values.length):[];
 const slots=tideRows[0]?.values.length===24?24:12;
 const labels=d.tide?.labels?.length===slots&&Array.isArray(d.tide.labels)?d.tide.labels:
  Array.from({length:slots},(_,i)=>String(i*24/slots).padStart(2,'0'));
 const zones=tideRows.map(z=>({
  zoneId:qyCleanText(z.zoneId||'片区'),
  lng:qyValidCoord(Number(z.lng),Number(z.lat))?Number(z.lng):null,
  lat:qyValidCoord(Number(z.lng),Number(z.lat))?Number(z.lat):null,
  type:qyCleanText(z.type||'未知'),
  workRatio:qyParseShare(z.workRatio),
  dailyFootfallWan:qyParseNum(z.dailyFootfallWan),
  values:z.values.slice(0,slots).map(v=>qyParseShare(v)),
  weekendFactor:qyParseNum(z.weekendFactor),
  peakHour:qyParseNum(z.peakHour)
 }));
 const zoneScores=Array.isArray(d.zoneScores)?d.zoneScores.map(z=>({
  zoneId:qyCleanText(z.zoneId||'片区'),
  footfallIndex:qyParseNum(z.footfallIndex),
  competitionIndex:qyParseNum(z.competitionIndex),
  supplyAccessIndex:qyParseNum(z.supplyAccessIndex),
  barrierNotes:Array.isArray(z.barrierNotes)?z.barrierNotes.map(String):[],
  unverified:Array.isArray(z.unverified)?z.unverified.map(String):[]
 })):[];
 let residentTop=Array.isArray(d.residentOrigins?.residentTop)?d.residentOrigins.residentTop.map(x=>({name:qyCleanText(x.name||x.label),share:qyParseShare(x.share)})).filter(x=>x.name):[];
 const activeTop=Array.isArray(d.residentOrigins?.activeTop)?d.residentOrigins.activeTop.map(x=>({name:qyCleanText(x.name||x.label),share:qyParseShare(x.share)})).filter(x=>x.name):[];
 if(!residentTop.length){
  residentTop=qyExtractOriginsFromText((d.flows?.note||'')+'\n'+findings.join('\n'))
 }
 let hotspots=Array.isArray(d.hotspots)?d.hotspots.slice():[];
 if(!hotspots.length&&Array.isArray(d.heatmap?.points)){
  hotspots=d.heatmap.points.filter(pt=>qyValidCoord(Number(pt.lng),Number(pt.lat))).map(pt=>({
   lng:Number(pt.lng),lat:Number(pt.lat),type:pt.type||'competitor',intensity:qyParseNum(pt.value??pt.weight)??1,label:qyCleanText(pt.label||'热点')
  }))
 }
 let routes=Array.isArray(d.routes)?d.routes.filter(r=>r?.from&&r.to).map(r=>({...r,
  from:qyCleanText(r.from),to:qyCleanText(r.to),mins:qyParseNum(r.mins),detourRatio:qyParseNum(r.detourRatio)
 })):[];
 if(!routes.length)routes=qyExtractRoutesFromText(findings,zoneScores);
 const profileObj=d.profile&&typeof d.profile==='object'?{...d.profile}:{quality:'unavailable'};
 if(profileObj.quality==='unavailable'&&findings.length){
  const joined=findings.join(' ');
  const m3=joined.match(/3km\s*([0-9,]+)\s*台/),m5=joined.match(/5km\s*([0-9,]+)\s*台/);
  const mAge=joined.match(/19-34岁[^0-9]*(\d+(?:\.\d+)?)%/),mEdu=joined.match(/本科及以上[^0-9]*(\d+(?:\.\d+)?)%/);
  if(m3||m5||mAge||mEdu){
   profileObj.quality='verified';
   if(m3)profileObj.arrivalDevices3km=qyParseNum(m3[1]);
   if(m5)profileObj.arrivalDevices5km=qyParseNum(m5[1]);
   if(mAge)profileObj.age19to34Share=+(Number(mAge[1])/100).toFixed(4);
   if(mEdu)profileObj.bachelorPlusShare=+(Number(mEdu[1])/100).toFixed(4)
  }
 }
 return {
  ...d,
  schemaVersion:d.schemaVersion||'pulian.qianyu.v2',
  area:qyCleanText(d.area||''),center:qyCleanText(d.center||''),centerLng,centerLat,
  dataWindow:qyCleanText(d.dataWindow||d.date||''),
  capability:d.capability&&typeof d.capability==='object'?d.capability:{},
  summary:{radii,keyFindings:findings,categoryByRadius:d.summary?.categoryByRadius||{}},
  profile:profileObj,
  tide:{labels,quality:d.tide?.quality||(zones.length?'verified':'unavailable'),zones},
  residentOrigins:{quality:d.residentOrigins?.quality||(residentTop.length||activeTop.length?'verified':'unavailable'),note:d.residentOrigins?.note||'来自画像常驻/活跃商圈 TOP，来源结构代理，非实时 OD 流向',residentTop,activeTop},
  poiGrid:qyNormalizeGrid(d.poiGrid),hotspots,routes,zoneScores,method:qyCleanText(d.method||''),limits:qyCleanText(d.limits||'')
 }
}

async function unzipXlsx(buffer){
 if(!buffer||buffer.byteLength<22)throw Error('文件内容过短，不是有效的 xlsx 文件');
 if(buffer.byteLength>25*1024*1024)throw Error('xlsx 文件超过 25 MB 上限');
 const bytes=new Uint8Array(buffer),view=new DataView(buffer);
 let eocd=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--){
  if(view.getUint32(i,true)===0x06054b50){eocd=i;break}
 }
 if(eocd<0)throw Error('不是有效的 xlsx 压缩包');
 const count=view.getUint16(eocd+10,true),offset=view.getUint32(eocd+16,true);
 if(count===0xFFFF||offset===0xFFFFFFFF)throw Error('暂不支持 ZIP64 格式的超大 xlsx 文件');
 if(offset>=bytes.length)throw Error('xlsx 目录偏移异常，文件可能已损坏');
 const entries=new Map();let p=offset;
 for(let n=0;n<count&&p+46<=bytes.length;n++){
  if(view.getUint32(p,true)!==0x02014b50)break;
  const method=view.getUint16(p+10,true),compressed=view.getUint32(p+20,true),nameLen=view.getUint16(p+28,true),extraLen=view.getUint16(p+30,true),commentLen=view.getUint16(p+32,true),local=view.getUint32(p+42,true);
  if(local===0xFFFFFFFF||p+46+nameLen>bytes.length)throw Error('xlsx 条目结构不受支持或已损坏');
  const name=new TextDecoder().decode(bytes.slice(p+46,p+46+nameLen)).replace(/\\/g,'/');
  if(local+30>bytes.length)throw Error('xlsx 本地文件头越界');
  const ln=view.getUint16(local+26,true),le=view.getUint16(local+28,true),start=local+30+ln+le;
  if(start+compressed>bytes.length)throw Error('xlsx 数据区越界，文件可能不完整');
  const raw=bytes.slice(start,start+compressed);
  let data=raw;
  if(method===8){
   if(typeof DecompressionStream!=='function')throw Error('当前浏览器不支持原生 DecompressionStream，无法解析 xlsx，请升级浏览器或改导 JSON');
   const stream=new DecompressionStream('deflate-raw');
   data=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(stream)).arrayBuffer())
  }else if(method!==0)throw Error('暂不支持压缩算法 '+method);
  entries.set(name,data);
  p+=46+nameLen+extraLen+commentLen
 }
 return entries
}
function xmlRows(bytes,shared=[]){
 if(!bytes||!bytes.length)return [];
 const xml=new TextDecoder().decode(bytes).replace(/^\uFEFF/,'');
 const doc=new DOMParser().parseFromString(xml,'application/xml'),out=[];
 for(const row of doc.querySelectorAll('row')){
  const values=[];let nextCol=0;
  for(const cell of row.querySelectorAll(':scope > c')){
   const ref=cell.getAttribute('r')||'';
   const letters=ref.replace(/[^A-Za-z]/g,'').toUpperCase();
   const col=letters?[...letters].reduce((n,ch)=>n*26+ch.charCodeAt(0)-64,0)-1:nextCol;
   nextCol=col+1;
   let value='';
   const type=cell.getAttribute('t');
   if(type==='inlineStr'){
    value=[...cell.querySelectorAll('is t')].map(t=>t.textContent||'').join('')
   }else{
    value=cell.querySelector('v')?.textContent??[...cell.querySelectorAll('is t')].map(t=>t.textContent||'').join('')??'';
    if(type==='s')value=shared[Number(value)]??value
   }
   values[col]=qyCleanText(value)
  }
  out.push(values)
 }
 return out
}
function qyResolveSheetPath(target){
 let clean=String(target||'').replace(/\\/g,'/').replace(/^\/+/,'');
 if(clean.startsWith('../'))clean=clean.slice(3);
 if(clean.startsWith('./'))clean=clean.slice(2);
 return clean.startsWith('xl/')?clean:'xl/'+clean
}
function qyParseOverview(rows){
 const meta={radiusKm:null,gridSizeM:null,location:null,totalDevices:null,arrivalDevices:null,arrivalGrids:null,dataWindow:'',date:'',title:''};
 if(!Array.isArray(rows)||!rows.length)return meta;
 meta.title=qyCleanText(rows[0]?.[0]||'');
 for(const r of rows){
  const k=qyCleanText(r?.[0]||''),v=qyCleanText(r?.[1]||'');
  if(!k)continue;
  if(k==='radius'){const m=qyParseNum(v);if(m)meta.radiusKm=m>=100?+(m/1000).toFixed(2):m}
  if(k==='gridSize'){const g=qyParseNum(v);if(g)meta.gridSizeM=g}
  if(k==='location'){const c=qyParseCoordFromText(v);if(c)meta.location=c}
  if(k==='startTime')meta.startTime=v;
  if(k==='endTime')meta.endTime=v;
  if(k.includes('统计范围')){
   if(!meta.location){const c=qyParseCoordFromText(v);if(c)meta.location=c}
   const rm=v.match(/(\d+)\s*米/);if(rm&&!meta.radiusKm)meta.radiusKm=+(Number(rm[1])/1000).toFixed(2)
  }
  if(k.includes('总设备数'))meta.totalDevices=qyParseNum(v);
  if(k.includes('精确去重到达人数'))meta.arrivalDevices=qyParseNum(v);
  if(k.includes('命中到达网格数'))meta.arrivalGrids=qyParseNum(v);
  if(k.includes('数据日期')){const dm=k.match(/(\d{4})\D(\d{1,2})\D(\d{1,2})/);if(dm)meta.date=dm[1]+'-'+dm[2].padStart(2,'0')+'-'+dm[3].padStart(2,'0')}
 }
 if(meta.startTime&&meta.endTime)meta.dataWindow=meta.startTime+' ~ '+meta.endTime;
 return meta
}
async function parseQianyuXlsx(file){
 const zip=await unzipXlsx(await file.arrayBuffer());
 const decode=n=>zip.has(n)?new TextDecoder().decode(zip.get(n)).replace(/^\uFEFF/,''):'';
 const sharedXml=decode('xl/sharedStrings.xml');
 const shared=sharedXml?[...new DOMParser().parseFromString(sharedXml,'application/xml').querySelectorAll('si')].map(x=>[...x.querySelectorAll('t')].map(t=>t.textContent||'').join('')):[] ;
 const wbXml=decode('xl/workbook.xml'),relXml=decode('xl/_rels/workbook.xml.rels');
 if(!wbXml||!relXml)throw Error(file.name+' 缺少工作簿结构文件');
 const workbook=new DOMParser().parseFromString(wbXml,'application/xml');
 const rels=new DOMParser().parseFromString(relXml,'application/xml'),relMap={};
 for(const r of rels.querySelectorAll('Relationship'))relMap[r.getAttribute('Id')]=r.getAttribute('Target');
 const sheets={};
 for(const s of workbook.querySelectorAll('sheet')){
  const rid=s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||s.getAttribute('r:id');
  const target=rid?relMap[rid]:null;
  if(!target)continue;
  const path=qyResolveSheetPath(target);
  if(zip.has(path))sheets[s.getAttribute('name')||'Sheet']=xmlRows(zip.get(path),shared)
 }
 const overview=qyParseOverview(sheets['分析概览']);
 const part={sources:[file.name]};
 if(overview.location){part.centerLng=overview.location[0];part.centerLat=overview.location[1]}
 if(overview.dataWindow)part.dataWindow=overview.dataWindow;
 const rule=qyRule();

 // 1) POI 网格分类统计 (500m 真实网格)
 const gridSheetName=Object.keys(sheets).find(n=>n.includes('网格明细')||sheets[n].some(r=>r.some(v=>String(v||'').includes('网格中心经度'))));
 if(gridSheetName){
  const gRows=sheets[gridSheetName];
  const header=gRows.find(r=>r.some(v=>String(v||'').includes('网格中心经度')));
  if(header){
   const h=header.map(qyCleanText);
   const lngIdx=h.findIndex(v=>v.includes('网格中心经度')),latIdx=h.findIndex(v=>v.includes('网格中心纬度'));
   const catCols=[],kwCols=[];
   h.forEach((colName,i)=>{
    if(i===lngIdx||i===latIdx||!colName)return;
    const cm=colName.match(/分类(\d{6})/);
    if(cm){catCols.push([cm[1],i]);return}
    const km=colName.match(/关键词[“"'「]?([^”"'」]+?)[”"'」]?\s*(?:POI)?数量/);
    if(km){kwCols.push([km[1].trim(),i])}
   });
   const parsedRows=[],columnTotals={},keywordTotals={};
   for(const r of gRows){
    if(r===header)continue;
    const lng=qyParseNum(r[lngIdx]),lat=qyParseNum(r[latIdx]);
    if(!qyValidCoord(lng,lat))continue;
    const counts={},keywords={};
    for(const [code,idx] of catCols){
     const val=Math.max(0,qyParseNum(r[idx])||0);
     counts[code]=val;columnTotals[code]=(columnTotals[code]||0)+val
    }
    for(const [kw,idx] of kwCols){
     const val=Math.max(0,qyParseNum(r[idx])||0);
     keywords[kw]=val;keywordTotals[kw]=(keywordTotals[kw]||0)+val
    }
    parsedRows.push({lng,lat,counts,keywords})
   }
   if(parsedRows.length){
    part.poiGrid={gridSizeM:overview.gridSizeM||500,radiusKm:overview.radiusKm||3,rows:parsedRows,columnTotals,keywordTotals,source:file.name};
    part.capability={poiGrid500m:'verified'}
   }
  }
 }

 // 2) POI 分类统计 (3km / 5km)
 const catSheetName=Object.keys(sheets).find(n=>n==='分类统计'||(n.includes('分类')&&!n.includes('网格')));
 if(catSheetName){
  const cRows=sheets[catSheetName];
  const header=cRows.find(r=>r.some(v=>String(v||'').includes('分类编码')));
  if(header){
   const h=header.map(qyCleanText);
   const codeIdx=h.findIndex(v=>v.includes('分类编码')),nameIdx=h.findIndex(v=>v.includes('分类名称')),cntIdx=h.findIndex(v=>v.includes('数量'));
   const items=[];
   for(const r of cRows){
    if(r===header)continue;
    const code=qyCleanText(r[codeIdx]||'');
    if(!/^\d{6}$/.test(code))continue;
    const count=qyParseNum(r[cntIdx]);
    items.push({code,name:qyCleanText(nameIdx>=0?r[nameIdx]:'')||qyCategoryName(code),count:count??0})
   }
   if(items.length){
    const radiusKm=overview.radiusKm||(/5公里|5km|5000/i.test(file.name)?5:3);
    const compSet=new Set(rule.competitorCodes),supSet=new Set(rule.supplyCodes);
    let competitorCount=0,supplyCount=0,convenienceCount=0,demandCount=0;
    for(const it of items){
     if(compSet.has(it.code))competitorCount+=it.count;
     if(supSet.has(it.code)||it.code.startsWith('0607')||it.code.startsWith('0604'))supplyCount+=it.count;
     if(it.code.startsWith('0602'))convenienceCount+=it.count;
     if(it.code.startsWith('05')||['060100','120200','120300','141200'].includes(it.code))demandCount+=it.count
    }
    part.summary={
     radii:[{radiusKm,supplyCount,competitorCount,demandCount,convenienceCount,quality:'verified'}],
     categoryByRadius:{[radiusKm]:items}
    };
    part.capability={...(part.capability||{}),poiStats:'verified'}
   }
  }
 }

 // 3) 客流画像分析报告 (5km 用户画像 / 常驻分析 / 偏好分析)
 if(sheets['用户画像']||sheets['常驻分析']||sheets['偏好分析']){
  const prof={quality:'verified',source:file.name};
  if(overview.totalDevices){
   if((overview.radiusKm||5)>=5)prof.arrivalDevices5km=overview.totalDevices;
   else prof.arrivalDevices3km=overview.totalDevices
  }
  if(sheets['用户画像']){
   const uRows=sheets['用户画像'],groups={};
   let curDim='';
   const hIdx=uRows.findIndex(r=>r.some(v=>String(v||'').includes('画像维度')));
   for(const r of uRows.slice(hIdx>=0?hIdx+1:0)){
    const dim=qyCleanText(r[0]),cat=qyCleanText(r[1]),share=qyParseShare(r[2]);
    if(dim)curDim=dim;
    if(!curDim||!cat||share===null)continue;
    (groups[curDim]=groups[curDim]||[]).push({label:cat,share})
   }
   const findShare=(dim,re)=>(groups[dim]||[]).filter(x=>re.test(x.label)).reduce((a,b)=>a+b.share,0);
   if(groups['性别比例']){const f=findShare('性别比例',/^女/);if(f>0)prof.femaleShare=+f.toFixed(4)}
   if(groups['年龄分布']){const a=findShare('年龄分布',/^(?:19-24|25-29|30-34)/);if(a>0)prof.age19to34Share=+a.toFixed(4)}
   if(groups['学历分布']){const e=findShare('学历分布',/本科|硕士|博士/);if(e>0)prof.bachelorPlusShare=+e.toFixed(4)}
   if(groups['是否有车']){const c=findShare('是否有车',/有车/);if(c>0)prof.carOwnerShare=+c.toFixed(4)}
   if(groups['餐饮消费水平'])prof.diningBudgetTop=groups['餐饮消费水平'].slice().sort((a,b)=>b.share-a.share);
   if(groups['职住距离']){const d3=findShare('职住距离',/3公里以内/);if(d3>0)prof.commuteWithin3km=+d3.toFixed(4)}
  }
  if(sheets['常驻分析']){
   const rRows=sheets['常驻分析'],groups={};
   let curDim='';
   const hIdx=rRows.findIndex(r=>r.some(v=>String(v||'').includes('分析维度')));
   for(const r of rRows.slice(hIdx>=0?hIdx+1:0)){
    const dim=qyCleanText(r[0]),name=qyCleanText(r[2]),share=qyParseShare(r[3]);
    if(dim)curDim=dim;
    if(!curDim||!name||name==='其他'||share===null)continue;
    (groups[curDim]=groups[curDim]||[]).push({name,share})
   }
   if(groups['常驻商圈']?.length||groups['活跃商圈']?.length){
    part.residentOrigins={
     quality:'verified',
     note:'来自客流画像《常驻分析》TOP 榜单，常驻/活跃来源结构代理，非实时 OD 流向',
     residentTop:groups['常驻商圈']||[],
     activeTop:groups['活跃商圈']||[],
     cities:groups['常驻城市']||[],
     districts:groups['常驻区县']||[]
    }
   }
  }
  if(sheets['偏好分析']){
   const pRows=sheets['偏好分析'];
   let curSec='',curDim='';
   const transportWorkday=[],transportHoliday=[],diningBrands=[],housingPrices=[];
   const hIdx=pRows.findIndex(r=>r.some(v=>String(v||'').includes('偏好维度')));
   for(const r of pRows.slice(hIdx>=0?hIdx+1:0)){
    const sec=qyCleanText(r[0]),dim=qyCleanText(r[1]),name=qyCleanText(r[3]),share=qyParseShare(r[4]);
    if(sec)curSec=sec;
    if(dim)curDim=dim;
    if(!name||name==='其他'||share===null)continue;
    if(curDim==='工作日出行交通偏好')transportWorkday.push({label:name,share});
    else if(curDim==='节假日出行交通偏好')transportHoliday.push({label:name,share});
    else if(curSec==='线下门店品牌偏好'&&curDim==='餐饮服务')diningBrands.push({name,share});
    else if(curDim==='居住房价等级')housingPrices.push({label:name,share})
   }
   if(transportWorkday.length)prof.transportWorkday=transportWorkday;
   if(transportHoliday.length)prof.transportHoliday=transportHoliday;
   if(diningBrands.length)prof.topBrands=diningBrands;
   if(housingPrices.length)prof.housingPrices=housingPrices.sort((a,b)=>b.share-a.share)
  }
  part.profile=prof;
  part.capability={...(part.capability||{}),trafficProfile:'verified'}
 }

 // 4) 到达客流画像 (3km 查询结果)
 if(sheets['查询结果']&&overview.title.includes('到达客流画像')){
  const aRows=sheets['查询结果'],groups={};
  const hIdx=aRows.findIndex(r=>r.some(v=>String(v||'').includes('画像维度')));
  for(const r of aRows.slice(hIdx>=0?hIdx+1:0)){
   const dim=qyCleanText(r[0]),cat=qyCleanText(r[1]),share=qyParseShare(r[2]);
   if(!dim||!cat||share===null)continue;
   (groups[dim]=groups[dim]||[]).push({label:cat,share})
  }
  const sumShare=(dim,re)=>(groups[dim]||[]).filter(x=>re.test(x.label)).reduce((a,b)=>a+b.share,0);
  part.arrival={
   quality:'verified',source:file.name,radiusKm:overview.radiusKm||3,
   arrivalDevices:overview.arrivalDevices,arrivalGrids:overview.arrivalGrids,dataWindow:overview.dataWindow,
   femaleShare:sumShare('性别',/女/)||null,
   age19to34Share:sumShare('年龄',/^(?:19-24|25-29|30-34)/)||null,
   bachelorPlusShare:sumShare('学历',/本科|硕士|博士/)||null,
   carOwnerShare:sumShare('是否有车',/有车/)||null
  };
  if(overview.arrivalDevices){
   part.profile={...(part.profile||{}),quality:'verified',arrivalDevices3km:overview.arrivalDevices,
    ...(part.profile?.age19to34Share?{}:{age19to34Share:part.arrival.age19to34Share}),
    ...(part.profile?.bachelorPlusShare?{}:{bachelorPlusShare:part.arrival.bachelorPlusShare}),
    ...(part.profile?.femaleShare?{}:{femaleShare:part.arrival.femaleShare})
   }
  }
 }
 if(!part.poiGrid&&!part.summary&&!part.profile&&!part.residentOrigins&&!part.arrival){
  throw Error(file.name+' 未识别出受支持的千舆报表结构（网格明细 / 分类统计 / 客流画像 / 到达客流画像）')
 }
 return part
}

function qyCrossCheckNotes(store){
 const notes=[];
 const totals=store?.poiGrid?.columnTotals,cats3=store?.summary?.categoryByRadius?.[store?.poiGrid?.radiusKm||3];
 if(totals&&Array.isArray(cats3)){
  for(const item of cats3){
   if(Object.hasOwn(totals,item.code)&&totals[item.code]!==item.count){
    notes.push(qyCategoryName(item.code)+'('+item.code+')：围栏统计 '+item.count+' vs 网格求和 '+totals[item.code]+'（跨网格边界微差）')
   }
  }
 }
 return notes
}

function mergeQianyu(part){
 const cur=qianyuByShop.get(shopKey())||{
  schemaVersion:'pulian.qianyu.v2',area:'',center:'',centerLng:null,centerLat:null,dataWindow:'',
  capability:{},meta:{sources:[],importedAt:''},
  summary:{radii:[],keyFindings:[],categoryByRadius:{}},
  profile:{quality:'unavailable'},
  tide:{labels:['00','02','04','06','08','10','12','14','16','18','20','22'],quality:'unavailable',zones:[]},
  residentOrigins:{quality:'unavailable',note:'',residentTop:[],activeTop:[]},
  hotspots:[],routes:[],zoneScores:[],poiGrid:null,arrival:null,method:'',limits:''
 };
 const next={...cur};
 for(const k of ['schemaVersion','area','center','dataWindow','shopProfile','method','limits']){
  if(part[k])next[k]=part[k]
 }
 if(qyValidCoord(part.centerLng,part.centerLat)){next.centerLng=part.centerLng;next.centerLat=part.centerLat}
 if(part.capability&&typeof part.capability==='object')next.capability={...cur.capability,...part.capability};
 next.meta={
  ...cur.meta,...(part.meta||{}),
  importedAt:new Date().toISOString(),
  sources:[...new Set([...(cur.meta?.sources||[]),...(part.sources||[]),...(part.meta?.sources||[])])]
 };
 // Merge summary radii by radiusKm without duplicating
 if(part.summary){
  const byRad=new Map((cur.summary?.radii||[]).map(r=>[r.radiusKm,{...r}]));
  for(const r of part.summary.radii||[]){
   const prev=byRad.get(r.radiusKm)||{radiusKm:r.radiusKm};
   const mergedRow={...prev};
   for(const k of ['supplyCount','competitorCount','demandCount','convenienceCount','quality']){
    if(r[k]!==null&&r[k]!==undefined)mergedRow[k]=r[k]
   }
   byRad.set(r.radiusKm,mergedRow)
  }
  const keyFindings=[...new Set([...(cur.summary?.keyFindings||[]),...(part.summary.keyFindings||[])])];
  const categoryByRadius={...(cur.summary?.categoryByRadius||{}),...(part.summary.categoryByRadius||{})};
  next.summary={radii:[...byRad.values()].sort((a,b)=>a.radiusKm-b.radiusKm),keyFindings,categoryByRadius}
 }
 if(part.poiGrid?.rows?.length)next.poiGrid=part.poiGrid;
 if(part.arrival)next.arrival=part.arrival;
 if(part.profile&&part.profile.quality!=='unavailable'){
  const mergedProf={...cur.profile};
  for(const [k,v] of Object.entries(part.profile)){
   if(v!==null&&v!==undefined&&(!Array.isArray(v)||v.length))mergedProf[k]=v
  }
  next.profile=mergedProf
 }
 if(part.residentOrigins&&(part.residentOrigins.residentTop?.length||part.residentOrigins.activeTop?.length)){
  next.residentOrigins={
   ...cur.residentOrigins,...part.residentOrigins,
   residentTop:part.residentOrigins.residentTop?.length?part.residentOrigins.residentTop:(cur.residentOrigins?.residentTop||[]),
   activeTop:part.residentOrigins.activeTop?.length?part.residentOrigins.activeTop:(cur.residentOrigins?.activeTop||[])
  }
 }
 if(part.tide?.zones?.length)next.tide=part.tide;
 if(part.hotspots?.length)next.hotspots=part.hotspots;
 if(part.routes?.length)next.routes=part.routes;
 if(part.zoneScores?.length)next.zoneScores=part.zoneScores;
 next.crossCheckNotes=qyCrossCheckNotes(next);
 qianyuByShop.set(shopKey(),next);
 qianyuStore=next;
 return next
}

function qyHasScoringData(store=qianyuStore){
 return !!(store&&(store.zoneScores?.length||store.poiGrid?.rows?.length||store.hotspots?.length))
}
function qyCenterPoint(store=qianyuStore){
 if(qyValidCoord(store?.centerLng,store?.centerLat))return [store.centerLng,store.centerLat];
 if(qyValidCoord(origin?.[0],origin?.[1]))return origin;
 return first
}
function qyCityPrefix(store=qianyuStore){
 const text=[store?.area,store?.center,originName,defaultPlace].filter(Boolean).join(' ');
 const m=text.match(/(北京|上海|天津|重庆|广州|深圳|佛山|东莞|杭州|成都|武汉|南京|苏州|西安|长沙|厦门|青岛|宁波|郑州|合肥|福州|昆明|珠海|中山|惠州)市?/);
 return m?m[1]+'市':''
}
function qyEstimateZoneAnchor(zoneId){
 const store=qianyuStore;
 if(!store)return null;
 const tz=(store.tide?.zones||[]).find(z=>z.zoneId===zoneId);
 if(qyValidCoord(tz?.lng,tz?.lat))return {p:[tz.lng,tz.lat],source:'verified'};
 // Match existing ranks/shortlist by label/area name
 for(const c of ranks){
  const text=[c.shop?.name,c.label,areaText(c)].filter(Boolean).join(' ');
  if(zoneId&&text.includes(zoneId))return {p:c.p,source:'matched'}
 }
 const city=qyCityPrefix(store),key=(city||'')+'|'+zoneId;
 if(qyGeoCache.has(key))return {p:qyGeoCache.get(key),source:'geocoded'};
 // Fallback: extract relative bearing & km from barrierNotes/keyFindings (e.g. "中心正北 0.9km")
 const center=qyCenterPoint(store);
 const zs=(store.zoneScores||[]).find(z=>z.zoneId===zoneId);
 const corpus=[...(zs?.barrierNotes||[]),...(store.summary?.keyFindings||[])].join('\n');
 const rx=new RegExp(zoneId.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'[^。；，、与\\n]{0,12}?(正?[东西南北]{1,2})[^0-9]{0,6}(\\d+(?:\\.\\d+)?)\\s*(?:km|公里)');
 const m=corpus.match(rx);
 if(m){const pt=qyOffsetPoint(center,m[1],Number(m[2]));if(pt)return {p:pt,source:'estimated'}}
 return null
}
function qyQueueGeocode(names,onDone){
 if(!online||!window.AMap)return;
 const city=qyCityPrefix(qianyuStore),center=qyCenterPoint(qianyuStore);
 let added=false;
 for(const rawName of names){
  const name=qyCleanText(rawName);
  if(!name)continue;
  const key=city+'|'+name;
  if(qyGeoCache.has(key)||qyGeoPending.has(key))continue;
  qyGeoPending.add(key);qyGeoQueue.push({key,query:city?city+name:name,center,onDone});added=true
 }
 if(added&&!qyGeoRunning)qyDrainGeocode()
}
function qyDrainGeocode(){
 if(qyGeoRunning||!qyGeoQueue.length)return;
 if(!online||!window.AMap){qyGeoQueue=[];qyGeoPending.clear();return}
 qyGeoRunning=true;
 AMap.plugin('AMap.Geocoder',()=>{
  const geocoder=new AMap.Geocoder({city:qyCityPrefix(qianyuStore)||undefined});
  const step=()=>{
   if(!qyGeoQueue.length||!online){qyGeoRunning=false;return}
   const job=qyGeoQueue.shift();
   geocoder.getLocation(job.query,(status,res)=>{
    qyGeoPending.delete(job.key);
    const loc=status==='complete'&&res?.geocodes?.[0]?.location;
    if(loc){
     const p=[Number(loc.lng),Number(loc.lat)];
     if(qyValidCoord(p[0],p[1])&&dist(job.center,p)<=80){
      qyGeoCache.set(job.key,p);
      job.onDone?.()
     }
    }
    setTimeout(step,155)
   })
  };
  step()
 })
}

function qyNearestGrid(p,maxKm=.8){
 const rows=qianyuStore?.poiGrid?.rows;
 if(!rows?.length||!qyValidCoord(p?.[0],p?.[1]))return null;
 let best=null,bestD=Infinity;
 for(const g of rows){
  const d=dist(p,[g.lng,g.lat]);
  if(d<bestD){bestD=d;best=g}
 }
 return best&&bestD<=maxKm?{grid:best,distKm:bestD}:null
}
function qyGridMetrics(grid){
 if(!grid)return {comp:0,supply:0,kw:0};
 const rule=qyRule(),compSet=new Set(rule.competitorCodes),supSet=new Set(rule.supplyCodes);
 let comp=0,supply=0,kw=0;
 for(const [code,val] of Object.entries(grid.counts||{})){
  if(compSet.has(code))comp+=val;
  if(supSet.has(code)||code.startsWith('0607')||code.startsWith('0604'))supply+=val
 }
 for(const val of Object.values(grid.keywords||{}))kw+=val;
 return {comp,supply,kw}
}
function qianyuEvaluatePoint(p,km,label,{grid,maxComp,maxSup}){
 if(!qyHasScoringData())return null;
 const wSum=Math.max(1,qyWeights.supply+qyWeights.foot+qyWeights.comp);
 const wS=qyWeights.supply/wSum,wF=qyWeights.foot/wSum,wC=qyWeights.comp/wSum;
 const supplyScore=Number.isFinite(km)?1/(1+km/18):0.5;
 const rule=qyRule();

 // 1) Spatial 500m grid score (local competitor + supply environment)
 let gridCompNorm=null,gridSupNorm=null,gridHint='';
 if(grid.length){
  let wTotal=0,cAcc=0,sAcc=0,near=null,minD=.8;
  for(const g of grid){
   const d=dist(p,[g.lng,g.lat]);
   if(d<=minD){near=g.meta;minD=d}
   if(d<=1.2){const w=1/(0.25+d*d);wTotal+=w;cAcc+=w*g.meta.comp/maxComp;sAcc+=w*g.meta.sup/maxSup}
  }
  if(wTotal>0){gridCompNorm=cAcc/wTotal;gridSupNorm=sAcc/wTotal}
  if(near)gridHint='邻近'+qyCellSize()*1000+'m格：竞品 '+near.comp+' · 供给 '+near.sup
 }
 // 2) Zone scores + tide peak matching via IDW over resolved zone anchors
 let footNorm=null,zoneCompNorm=null,zoneSupNorm=null,matchedZone=null;
 const zList=qianyuStore?.zoneScores||[];
 if(zList.length){
  const nameLower=String(label||'').toLowerCase();
  const direct=nameLower?zList.find(z=>String(z.zoneId||'').toLowerCase().includes(nameLower)||nameLower.includes(String(z.zoneId||'').toLowerCase())):null;
  if(direct){
   matchedZone=direct;
   if(Number.isFinite(direct.footfallIndex))footNorm=direct.footfallIndex/100;
   if(Number.isFinite(direct.competitionIndex))zoneCompNorm=direct.competitionIndex/100;
   if(Number.isFinite(direct.supplyAccessIndex))zoneSupNorm=direct.supplyAccessIndex/100
  }else{
   let wAcc=0,fAcc=0,cAcc=0,sAcc=0,nearestD=Infinity;
   for(const z of zList){
    const anchor=qyEstimateZoneAnchor(z.zoneId);
    if(!anchor)continue;
    const d=dist(p,anchor.p);
    if(d<nearestD){nearestD=d;matchedZone=z}
    const w=1/(0.35+d*d);
    wAcc+=w;
    fAcc+=w*((z.footfallIndex??50)/100);
    cAcc+=w*((z.competitionIndex??50)/100);
    sAcc+=w*((z.supplyAccessIndex??50)/100)
   }
   if(wAcc>0){footNorm=fAcc/wAcc;zoneCompNorm=cAcc/wAcc;zoneSupNorm=sAcc/wAcc}
  }
 }
 // Tide peak bonus for matched zone
 let tideBonus=0;
 if(matchedZone&&qianyuStore?.tide?.zones?.length){
  const tz=qianyuStore.tide.zones.find(t=>t.zoneId===matchedZone.zoneId);
  if(tz?.values?.length){
   const peakSum=qyWindowShare(tz,rule);
   tideBonus=Math.min(.12,peakSum*.18)*(tz.weekendFactor&&tz.weekendFactor>=.98?1.05:.95)
  }
 }
 const compNorm=gridCompNorm!==null?gridCompNorm:(zoneCompNorm??0.5);
 const envSup=gridSupNorm!==null?gridSupNorm:(zoneSupNorm??0.5);
 const compScore=qyWeights.compMode==='cluster'?(0.65*compNorm+0.35*envSup):(0.65*(1-compNorm)+0.35*envSup);
 const footScore=footNorm!==null?Math.min(1,footNorm+tideBonus):(gridSupNorm!==null?0.5+0.25*gridCompNorm:0.5);
 const score=wS*supplyScore+wF*footScore+wC*compScore;
 const hint=[gridHint,matchedZone?'关联片区：'+matchedZone.zoneId+'（客流 '+(matchedZone.footfallIndex??'—')+' / 竞品 '+(matchedZone.competitionIndex??'—')+'）':''].filter(Boolean).join(' · ');
 return {score:+score.toFixed(4),hint}
}

function qyRentValues(){
 return [...shortlist,...zoneCosts.values()].map(s=>qyParseNum(s.rent)).filter(v=>v!==null&&v>=0)
}
function qyDetectStage(){
 const hasRows=Array.isArray(rows)&&rows.some(s=>s.active&&!s.demo);
 const hasShops=shortlist.length>0;
 const road=siteReview?.result;
 const closeRoad=road?.rows?.length>=2&&Math.abs(road.rows[1].roadKm-road.rows[0].roadKm)<=Math.min(road.rows[0].roadKm,road.rows[1].roadKm)*.1+1e-9;
 const hasManualRent=qyRentValues().length>0;
 const qyGaps=qyDetectGaps();
 if(current==='find'&&$('q')?.value?.trim()&&!find().some(s=>s.ok))return {id:5,name:'阶段 5｜阻隔诊断与替代寻源'};
 if(qianyuStore&&qyGaps.length)return {id:6,name:'阶段 6｜缺口补查精修'};
 if(road?.reversed||closeRoad)return {id:3,name:'阶段 3｜铺位 PK 与反转归因'};
 if(hasManualRent)return {id:4,name:'阶段 4｜价位匹配与经营方案核验'};
 if(hasShops||hasRows)return {id:2,name:'阶段 2｜供应链选址综合包'};
 return {id:1,name:'阶段 1｜区域探索与选址初筛'}
}
function qyDetectGaps(){
 if(!qianyuStore)return [];
 const gaps=[];
 const cap=qianyuStore.capability||{};
 if(cap.drivingRouting==='unavailable'||!(qianyuStore.routes||[]).some(r=>r.mode==='driving')){
  gaps.push({id:'driving',label:'补查驾车补货路线',reason:'尚未获取各片区至主要供给市场的驾车耗时与绕行系数'})
 }
 if(!qianyuStore.poiGrid?.rows?.length){
  gaps.push({id:'grid',label:'补查 500m 网格 Excel',reason:'当前仅有方位示意热力，导入 POI 网格分类统计 Excel 可解锁真 500m 网格热力图'})
 }
 if(!(qianyuStore.profile?.diningBudgetTop?.length)){
  gaps.push({id:'profile',label:'补查消费档次与品牌画像',reason:'缺少餐饮消费分档与竞品品牌份额，导入 5km 客流画像报告 Excel 可补全'})
 }
 if(ranks.length>=2&&ranks[0].qianyuScore!==null&&ranks[1].qianyuScore!==null&&Math.abs(ranks[0].qianyuScore-ranks[1].qianyuScore)<=.05){
  gaps.push({id:'pk',label:'PK 追问前两名片区',reason:siteName(ranks[0])+' 与 '+siteName(ranks[1])+' 综合分接近（差 ≤5%），建议聚焦对比微区位与晚高峰'})
 }
 return gaps
}
function buildQianyuContext(){
 const center=qyCenterPoint();
 const stage=qyDetectStage();
 const shopProfile=profile?.label||'奶茶店（默认示范，可切换行业）';
 const rule=qyRule();
 const zoneNames=[...new Set([...ranks.slice(0,3).map(r=>areaText(r)||r.label),...shortlist.map(s=>s.name)].filter(Boolean))];
 const rentVals=qyRentValues();
 return {
  stage,shopProfile,rule,
  centerName:qianyuStore?.area||originName||defaultPlace,center,
  zoneNames,
  avgTicket:spatialPnlConfig?.avgTicket??null,
  grossMarginRate:spatialPnlConfig?.grossMarginRate??null,
  rentRange:rentVals.length?Math.min(...rentVals)+' ~ '+Math.max(...rentVals)+' 元/月':'尚未填写',
  roadConclusion:siteReview?.result?localConclusion(siteReview.result):'尚未完成高德路网复核',
  terms:profileTerms()
 }
}
function buildSiteSelectionPrompt(focusGap=null){
 const c=buildQianyuContext(),coord=c.center.map(v=>Number(v).toFixed(4)).join(', ');
 const compCodes=c.rule.competitorCodes.map(code=>code+'('+qyCategoryName(code)+')').join('、');
 const supCodes=c.rule.supplyCodes.map(code=>code+'('+qyCategoryName(code)+')').join('、');
 const kws=c.rule.competitorKeywords.length?c.rule.competitorKeywords.join('、'):(c.terms.join('、')||'请结合业态选择');
 if(focusGap==='driving'){
  const zones=(qianyuStore?.zoneScores||[]).map(z=>z.zoneId).join('、')||c.zoneNames.join('、')||'前 3 个候选片区';
  return '【铺链通 · 缺口补查：驾车补货路线】\n\n沿用此前研究中心（'+c.centerName+'，GCJ-02 '+coord+'），针对【'+c.shopProfile+'】补查各候选片区（'+zones+'）到主要原料/批发供给热点的**普通驾车路线**（单程公里、耗时分钟、绕行系数与货车/限行提示），以及市场内包材档口需人工核验的清单。\n\n请在结尾仅输出一个 ```json 代码块，使用 schemaVersion: "pulian.qianyu.v2"，补齐 routes 数组（mode: "driving"）与 limits，未取得填 null。'
 }
 if(focusGap==='pk'){
  const a=ranks[0]?siteName(ranks[0])+(areaText(ranks[0])?'（'+areaText(ranks[0])+'）':''):'第一名候选';
  const b=ranks[1]?siteName(ranks[1])+(areaText(ranks[1])?'（'+areaText(ranks[1])+'）':''):'第二名候选';
  return '【铺链通 · 铺位 PK 深度复核】\n\n在【'+c.shopProfile+'】选址中，'+a+' 与 '+b+' 综合得分非常接近（'+c.roadConclusion+'）。请围绕中心（'+c.centerName+'，'+coord+'）重点对比这两处的：\n1. 午后与晚间分时潮汐、周末客流韧性（weekendFactor）\n2. 步行/骑行通道阻隔（主干道/高架/单行道/过街设施）与外卖配送半径\n3. 周边竞品密度与消费档次（参考客单价 '+(c.avgTicket??'未填')+' 元）\n\n结尾仅输出一个 ```json 代码块（schemaVersion: "pulian.qianyu.v2"），重点更新 zoneScores、tide、routes 与 keyFindings，未知填 null。'
 }
 return '我正在使用“铺链通”做【'+c.shopProfile+'】的供应链与开店选址分析。当前为：'+c.stage.name+'。\n\n'+
 '【本次研究条件（由铺链通自动带入）】\n'+
 '- 拟经营业态：'+c.shopProfile+'（核心时段：'+c.rule.peakFocus+'；参考客单价：'+(c.avgTicket??'未填写')+' 元；毛利率：'+(c.grossMarginRate===null?'未填写':Math.round(c.grossMarginRate*100)+'%')+'；已填月租范围：'+c.rentRange+'）\n'+
 '- 研究中心：'+c.centerName+'（GCJ-02 约 '+coord+'，请明确实际使用的公共入口坐标）\n'+
 '- 统计范围：围绕中心半径 3 公里与 5 公里累计对比\n'+
 '- 重点对比片区：'+(c.zoneNames.length?c.zoneNames.join('、'):'请围绕中心选取 3 个相互分开的候选片区')+'\n'+
 '- 路网状态：'+c.roadConclusion+'\n'+
 '- 高德分类码口径（优先按标准编码统计）：\n'+
 '  - 竞品：'+compCodes+'（另加名称关键词：'+kws+'）\n'+
 '  - 供给：'+supCodes+'（便利店 0602 单列；'+c.rule.supplyNote+'）\n'+
 '  - 需求锚点：餐饮 05 各中类 + 商场 060100 + 写字楼 120200 + 学校 141200 + 住宅区 120300\n\n'+
 '【请尽量调用以下工具（并按平台规则自动导出 Excel 报表）】\n'+
 '1. 3km 与 5km POI 分类统计（概览）\n'+
 '2. 3km 500m 网格 POI 分类/关键词统计（自动导出 Excel，用于在铺链通绘制真 500m 热力图）\n'+
 '3. 3km 到达客流画像 + 5km 完整客流画像分析报告（含用户画像、常驻/活跃商圈 TOP、消费档次、出行交通、线下门店品牌偏好，自动导出 Excel）\n'+
 '4. 5km 100m 网格分时客流（工作日/节假日 24h 曲线），用于片区 800m 聚合潮汐对比\n'+
 '5. 路径规划与阻隔核查：中心↔各片区及片区间步行绕行系数；各片区↔主要供给热点驾车补货耗时\n\n'+
 '【硬性真实性要求】\n'+
 '- 禁止编造。每项标注 "verified"、"estimated" 或 "unavailable"（缺失填 null，禁止填 0）。\n'+
 '- 已知无 OD 矩阵工具，请用画像中的“常驻商圈/活跃商圈 TOP”作为来源结构代理并写明“非实时 OD 流向”。\n'+
 '- 符合平台交付规则，不导出私人联系方式或受限逐格客流明细。\n\n'+
 '【输出格式】\n'+
 '第一部分：简明中文报告（工具调用、时间窗、总量与热点方位、三片区优劣势/阻隔、潮汐客群、待实地核验项）。\n'+
 '第二部分：仅输出一个 ```json 代码块，使用 schemaVersion: "pulian.qianyu.v2"，包含字段：area、center、centerLng、centerLat、dataWindow、shopProfile、capability、summary(radii/keyFindings)、profile(arrivalDevices3km/arrivalDevices5km/age19to34Share/bachelorPlusShare/femaleShare/diningBudgetTop/transportWorkday/topBrands)、residentOrigins(residentTop/activeTop)、hotspots、tide(labels/zones)、routes、zoneScores(zoneId/footfallIndex/competitionIndex/supplyAccessIndex/barrierNotes/unverified)、method、limits。'
}

// --- Map Visualizations (HeatMap / 24h Tide / Resident Origins / Barriers) ---
function qyHeatPoints(mode){
 const store=qianyuStore;
 if(!store||mode==='off')return {points:[],basis:'',max:1};
 const gRows=store.poiGrid?.rows||[];
 if(gRows.length){
  const raw=gRows.map(g=>{
   const {comp,supply,kw}=qyGridMetrics(g);
   return {lng:g.lng,lat:g.lat,comp,sup:supply,kw}
  });
  const maxComp=Math.max(1,...raw.map(x=>x.comp)),maxSup=Math.max(1,...raw.map(x=>x.sup));
  const pts=raw.map(x=>{
   x.gap=Math.max(0,Math.round((x.sup/maxSup*1.15-x.comp/maxComp*0.85+0.35)*50));
   const count=mode==='competitor'?x.comp:mode==='supply'?x.sup:mode==='keyword'?x.kw:x.gap;
   return {lng:x.lng,lat:x.lat,count,meta:x}
  });
  const max=Math.max(0,...pts.map(x=>x.count));
  return {points:pts,basis:qyCellSize()*1000+'m 实测网格 · '+gRows.length+' 格',max}
 }
 // Fallback: hotspots / heatmap.points
 const hs=store.hotspots||[];
 if(hs.length){
  const center=qyCenterPoint(store);
  const pts=hs.map(h=>{
   const pt=qyValidCoord(h.lng,h.lat)?[h.lng,h.lat]:qyOffsetPoint(center,h.bearing,Number(h.distanceKm));
   if(!pt)return null;
   if(mode==='competitor'&&h.type==='supply')return null;
   if(mode==='supply'&&h.type==='competitor')return null;
   return {lng:pt[0],lat:pt[1],count:Math.max(1,Number(h.intensity)||20),label:h.label||''}
  }).filter(Boolean);
  return {points:pts,basis:'方位聚合示意热力（导入 POI 网格 Excel 可升级真 500m 网格）',max:Math.max(1,...pts.map(x=>x.count))}
 }
 return {points:[],basis:'暂无热力数据',max:1}
}
function clearQianyuLiveOverlays(){
 if(qyLiveOverlays.length&&amap)amap.remove(qyLiveOverlays);
 qyLiveOverlays=[]
}
function qyFitPoints(pins){
 const points=pins.map(t=>t.p);
 if(site&&qyLayerState.heat!=='off'){
  for(const g of qianyuStore?.poiGrid?.rows||[])points.push([g.lng,g.lat])
 }
 return points
}
function qyCellSize(){
 return (qyParseNum(qianyuStore?.poiGrid?.gridSizeM)||500)/1000
}
function qyHeatColor(mode,count,max){
 const ramp=mode==='supply'?['#e1f3fc','#a3dbef','#4daacd','#2073ac','#154478']:
  mode==='gap'?['#e2f4ed','#a4dec6','#53b692','#158064','#075442']:
  ['#fff0df','#ffcca0','#ff9251','#e14f1c','#a32610'];
 return count?ramp[Math.min(4,Math.floor(5*Math.sqrt(count/max)))]: '#edf0f3'
}
function qyGridTip(pt){
 return '竞品 '+pt.meta.comp+' · 供给 '+pt.meta.sup+' · 关键词 '+pt.meta.kw+' · 缺口指数 '+pt.meta.gap
}
function qyBezierPath(a,b,steps=16){
 const mx=(a[0]+b[0])/2,my=(a[1]+b[1])/2;
 const dx0=b[0]-a[0],dy0=b[1]-a[1];
 const cx=mx-dy0*.22,cy=my+dx0*.22;
 const pts=[];
 for(let i=0;i<=steps;i++){
  const t=i/steps,u=1-t;
  pts.push([u*u*a[0]+2*u*t*cx+t*t*b[0],u*u*a[1]+2*u*t*cy+t*t*b[1]])
 }
 return pts
}
function drawQianyuLiveOverlays(){
 if(!amap||!site||!qianyuStore){clearQianyuLiveOverlays();return}
 clearQianyuLiveOverlays(false);
 const notice=[];
 // Use physical cell boundaries at every zoom level. Summary hotspots have no grid footprint.
 if(qyLayerState.heat!=='off'){
  const mode=qyLayerState.heat,{points,basis,max}=qyHeatPoints(mode);
  notice.push(points.length?basis+' · 峰值 '+max:'当前指标暂无热力数据');
  for(const pt of points){
   const shape=pt.meta?qyGridShape(pt,mode,max,.54):new AMap.Circle({
    center:[pt.lng,pt.lat],radius:120,fillColor:qyHeatColor(mode,pt.count,max),fillOpacity:.62,strokeWeight:1,zIndex:96,bubble:false
   });
   shape.on('click',()=>toast(pt.meta?qyGridTip(pt):(pt.label||'热点')+' · 强度 '+pt.count));
   qyLiveOverlays.push(shape)
  }
 }
 // 2) 24h Tide layer
 if(qyLayerState.tide&&qianyuStore.tide?.zones?.length){
  const slot=qyLayerState.tideSlot,weekend=qyLayerState.dayType==='weekend';
  const missingNames=[];
  for(const z of qianyuStore.tide.zones){
   const anchor=qyEstimateZoneAnchor(z.zoneId);
   if(!anchor||anchor.source==='estimated')missingNames.push(z.zoneId);
   if(!anchor||!AMap.Marker||z.values[slot]==null)continue;
   const rawVal=z.values[slot];
   const factor=weekend&&Number.isFinite(z.weekendFactor)?z.weekendFactor:1;
   const val=rawVal*factor;
   const maxVal=Math.max(.05,...(z.values||[.1]));
   const ratio=Math.min(1.15,val/maxVal);
   const radiusM=Math.round(320+ratio*580);
   const color=ratio>.82?'#d84315':ratio>.55?'#ef6c00':'#2b6cb0';
   qyLiveOverlays.push(new AMap.Circle({center:anchor.p,radius:radiusM,strokeColor:color,strokeWeight:2,fillColor:color,fillOpacity:0.14+ratio*0.22,zIndex:108,bubble:true}));
   const badgeText=z.zoneId+' · '+(val*100).toFixed(1)+'%'+(anchor.source==='estimated'?' (估)':'');
   qyLiveOverlays.push(new AMap.Marker({position:anchor.p,anchor:'center',zIndex:140,bubble:true,content:'<div class="qyMapBadge tide" style="--qy-tone:'+color+'">'+esc(badgeText)+'</div>'}))
  }
  if(missingNames.length)qyQueueGeocode(missingNames,()=>{if(site&&online)drawQianyuLiveOverlays()});
  notice.push('24h 潮汐 · '+(weekend?'周末(按日均比缩放)':'工作日')+' '+(qianyuStore.tide.labels?.[slot]||'18')+':00 窗')
 }

 // 3) Resident / Active Origin Proxy Flows (Lazy geocoded)
 if(qyLayerState.origin!=='off'){
  const list=qyLayerState.origin==='active'?(qianyuStore.residentOrigins?.activeTop||[]):(qianyuStore.residentOrigins?.residentTop||[]);
  const top=list.slice(0,10),center=qyCenterPoint(qianyuStore),city=qyCityPrefix(qianyuStore);
  if(top.length){
   const missing=[];let drawn=0;
   const maxShare=Math.max(.01,...top.map(x=>x.share||0));
   for(const item of top){
    const key=city+'|'+item.name,pt=qyGeoCache.get(key);
    if(!pt){missing.push(item.name);continue}
    if(!AMap.Marker)continue;
    drawn++;
    const w=1.5+4.2*((item.share||0)/maxShare);
    const col=qyLayerState.origin==='active'?'#0b7a75':'#245cc0';
    qyLiveOverlays.push(new AMap.Polyline({path:qyBezierPath(pt,center),strokeColor:col,strokeWeight:w,strokeOpacity:.72,strokeStyle:'dashed',zIndex:112,bubble:true}));
    qyLiveOverlays.push(new AMap.Marker({position:pt,anchor:'center',zIndex:135,bubble:true,content:'<div class="qyMapBadge origin">'+esc(item.name)+' '+qyFmtPct(item.share)+'</div>'}))
   }
   if(missing.length){
    qyQueueGeocode(missing,()=>{if(site&&online&&qyLayerState.origin!=='off')drawQianyuLiveOverlays()});
    notice.push(missing.length+' 个商圈暂未定位，可查看下方来源向心图（非实时 OD 流向）')
   }else{
    notice.push((qyLayerState.origin==='active'?'活跃商圈':'常驻商圈')+' TOP '+drawn+' 来源向心图（来源结构代理，非实时 OD 流向）')
   }
  }else notice.push('暂无来源商圈数据，请导入 5km 客流画像 Excel 或含常驻商圈的 JSON')
 }

 // 4) Barrier / detour warning layer
 if(qyLayerState.barrier){
  const center=qyCenterPoint(qianyuStore),routes=qianyuStore.routes||[];
  const missing=[];let drawn=0;
  for(const rt of routes){
   const p1=rt.from==='中心'||rt.from.includes('体育中心')?{p:center}:qyEstimateZoneAnchor(rt.from);
   const p2=rt.to==='中心'||rt.to.includes('体育中心')?{p:center}:qyEstimateZoneAnchor(rt.to);
   if(!p1&&rt.from)missing.push(rt.from);
   if(!p2&&rt.to)missing.push(rt.to);
   if(!p1||!p2||!AMap.Marker)continue;
   drawn++;
   const mid=[(p1.p[0]+p2.p[0])/2,(p1.p[1]+p2.p[1])/2];
   qyLiveOverlays.push(new AMap.Polyline({path:[p1.p,p2.p],strokeColor:'#c62828',strokeWeight:3,strokeOpacity:.86,strokeStyle:'dashed',zIndex:125,bubble:true}));
   const tag=(rt.detourRatio?'×'+rt.detourRatio:'阻隔')+(rt.mins?' · '+Math.round(rt.mins)+'分':'');
   qyLiveOverlays.push(new AMap.Marker({position:mid,anchor:'center',zIndex:145,bubble:true,content:'<div class="qyMapBadge barrier" title="'+esc(rt.barrierNote||'')+'">⚠ '+esc(tag)+'</div>'}))
  }
  if(missing.length)qyQueueGeocode(missing,()=>{if(site&&online&&qyLayerState.barrier)drawQianyuLiveOverlays()});
  notice.push(drawn?'已叠加 '+drawn+' 条阻隔绕行警示线':'暂无可定位的阻隔路线')
 }

 if(qyLiveOverlays.length)amap.add(qyLiveOverlays);
 const el=$('qyLayerNotice');
 if(el){el.hidden=!notice.length;el.textContent=notice.join(' ｜ ')}
}

function qianyuSvgOverlays(xy,scale){
 if(!qianyuStore)return '';
 $('qyLayerNotice').hidden=true;
 let out='';
 if(qyLayerState.heat!=='off'){
  const {points:pts,max}=qyHeatPoints(qyLayerState.heat);
  const size=scale*qyCellSize();
  for(const pt of pts){
   if(!pt.count)continue;
   const [u,v]=xy([pt.lng,pt.lat]),col=qyHeatColor(qyLayerState.heat,pt.count,max);
   if(pt.meta)out+='<rect x="'+(u-size/2)+'" y="'+(v-size/2)+'" width="'+size+'" height="'+size+'" fill="'+col+'" fill-opacity=".7" stroke="#fff" stroke-width=".5"><title>'+esc(qyGridTip(pt))+'</title></rect>';
   else out+='<circle cx="'+u+'" cy="'+v+'" r="10" fill="'+col+'" fill-opacity=".7"/>'
  }
 }
 if(qyLayerState.tide&&qianyuStore.tide?.zones?.length){
  const slot=qyLayerState.tideSlot,weekend=qyLayerState.dayType==='weekend';
  for(const z of qianyuStore.tide.zones){
   const anchor=qyEstimateZoneAnchor(z.zoneId);if(!anchor||z.values[slot]==null)continue;
   const [u,v]=xy(anchor.p),val=(z.values?.[slot]||0)*(weekend&&z.weekendFactor?z.weekendFactor:1);
   const maxVal=Math.max(.05,...(z.values||[.1])),r=14+26*Math.min(1.1,val/maxVal);
   out+='<circle cx="'+u.toFixed(1)+'" cy="'+v.toFixed(1)+'" r="'+r.toFixed(1)+'" fill="#ef6c00" fill-opacity=".2" stroke="#d84315" stroke-width="2"/><text x="'+u.toFixed(1)+'" y="'+(v-r-4).toFixed(1)+'" font-size="11" font-weight="700" text-anchor="middle" fill="#a53000">'+esc(z.zoneId+' '+(val*100).toFixed(1)+'%')+'</text>'
  }
 }
 if(qyLayerState.barrier&&qianyuStore.routes?.length){
  const center=qyCenterPoint(qianyuStore);
  for(const rt of qianyuStore.routes){
   const p1=rt.from==='中心'||rt.from.includes('体育中心')?{p:center}:qyEstimateZoneAnchor(rt.from);
   const p2=rt.to==='中心'||rt.to.includes('体育中心')?{p:center}:qyEstimateZoneAnchor(rt.to);
   if(!p1||!p2)continue;
   const [x1,y1]=xy(p1.p),[x2,y2]=xy(p2.p);
   out+='<path d="M'+x1.toFixed(1)+' '+y1.toFixed(1)+'L'+x2.toFixed(1)+' '+y2.toFixed(1)+'" stroke="#c62828" stroke-width="2.4" stroke-dasharray="6 4"/>'
  }
 }
 return out
}

// --- Tide Chart / Diagnostic Card / P&L Check / 4 Advice Cards ---
// The analysis map has its own camera and overlays, independent of the supply planner.
function qyGridShape(pt,mode,max,opacity){
 const {lng,lat,count}=pt;
 const half=qyCellSize()/2,x=half/dx(lat),y=half/111.2;
 const color=qyHeatColor(mode,count,max);
 return new AMap.Polygon({
  path:[[lng-x,lat-y],[lng+x,lat-y],[lng+x,lat+y],[lng-x,lat+y]],
  strokeColor:'#fff',strokeWeight:1,strokeOpacity:.82,fillColor:color,
  fillOpacity:count?opacity:opacity*.35,zIndex:96,bubble:false,cursor:'pointer'
 })
}

const qyGridView=(()=>{
 const host=$('qyGridMap'),fallback=$('qyGridFallback'),state=$('qyGridState');
 const opacity=()=>Number($('qyGridOpacity').value)/100;
 let map=null,model=null,polygons=[],labels=[],selected=-1,ready=false,version=0,guard;
 function status(message,retry=false){
  state.textContent=message;
  fallback.hidden=ready;
  $('qyGridRetry').hidden=!retry;
  $('qyGridAdjust').hidden=$('qyGridZoom').hidden=!ready
 }
 function release(){
  version++;
  clearTimeout(guard);
  ready=false;
  const old=map;
  map=null;polygons=[];labels=[];selected=-1;
  old?.destroy();
  host.replaceChildren();host.hidden=true
 }
 function reset(){
  if(!model)return;
  release();model=null;
  fallback.replaceChildren();
  $('qyCellInfo').textContent=''
 }
 function unavailable(){
  release();
  status(navigator.onLine?'高德底图未加载 · 网格示意图':'当前离线 · 网格示意图',true);
  describe()
 }
 function describe(){
  const pt=model.points[selected];
  $('qyCellInfo').textContent=pt?qyGridTip(pt):model.basis+' · 点按方格查看明细，灰格为 0，空白处无网格数据'
 }
 function select(index){
  polygons[selected]?.setOptions({strokeColor:'#fff',strokeWeight:1,zIndex:96});
  selected=index;
  polygons[index].setOptions({strokeColor:'#18273d',strokeWeight:3,zIndex:102});
  describe()
 }
 function updateLabels(){
  if(!map)return;
  if(labels.length)map.remove(labels);
  labels=[];
  if(!$('qyGridValues').checked||!AMap.Text)return;
  const step=map.getZoom();
  const cellPixels=qyCellSize()*1000*2**step/(156543*Math.cos(model.points[0].lat*Math.PI/180));
  const ranked=model.points.filter(p=>p.count>0).sort((a,b)=>b.count-a.count);
  // Keep the overview legible when cells are smaller than a two-digit label.
  for(const pt of ranked.slice(0,cellPixels<23?5:300)){
   const label=new AMap.Text({
    position:[pt.lng,pt.lat],text:String(pt.count),anchor:'center',zIndex:105,bubble:false,
    style:{cursor:'pointer','font-size':cellPixels<40?'11px':'13px','font-weight':'700',
     'text-shadow':'0 0 3px white,0 0 3px white','background-color':'transparent',color:'#241e1b',
     padding:'0',border:'none','box-shadow':'none'}
   });
   label.on('click',()=>select(model.points.indexOf(pt)));
   labels.push(label)
  }
  if(labels.length)map.add(labels)
 }
 function paint(){
  if(polygons.length)map.remove(polygons);
  const alpha=opacity();
  polygons=model.points.map((pt,i)=>{
   const shape=qyGridShape(pt,model.mode,model.max,alpha);
   shape.on('click',()=>select(i));
   return shape
  });
  map.add(polygons);
  if(ready)updateLabels();
  if(selected>=0)select(selected);
  $('qyGridPeak').disabled=!model.max
 }
 function fit(){
  if(map&&polygons.length)map.setFitView(polygons,true,[32,58,38,32],17)
 }
 async function start(){
  const ticket=++version;
  if(!navigator.onLine){unavailable();return}
  status('正在加载高德地图…');
  try{
   await loadMapAPI();
   if(ticket!==version)return;
   if(!navigator.onLine||!AMap.Polygon)throw Error('地图不可用');
   host.hidden=false;
   const {mid}=box(model.points.map(p=>[p.lng,p.lat]));
   map=new AMap.Map(host.id,{viewMode:'2D',zoom:13,center:mid,zooms:[3,19],resizeEnable:true,
    features:['bg','road','building','point'],dragEnable:true,scrollWheel:true,touchZoom:true,showIndoorMap:false});
   guard=setTimeout(()=>{if(ticket===version)unavailable()},18000);
   map.on('zoomend',()=>{if(ticket===version&&ready)updateLabels()});
   map.on('complete',()=>{
    if(ticket!==version||ready)return;
    clearTimeout(guard);ready=true;
    updateLabels();
    status('高德地图 · '+model.points.length+' 格')
   });
   paint();fit()
  }catch{
   if(ticket===version)unavailable()
  }
 }
 function show(grid,mode,heat){
  if(!grid){
   reset();status('热点示意图');return
  }
  const changed=grid!==model?.grid;
  if(!changed&&mode===model.mode)return;
  if(changed)release();
  model={grid,mode,...heat};
  describe();
  if(changed)start();
  else if(map)paint()
 }
 zoomButtons('qyGrid',()=>map,fit);
 $('qyGridValues').onchange=updateLabels;
 new ResizeObserver(()=>{
  if(ready&&host.clientWidth&&host.clientHeight){map.resize?.();fit()}
 }).observe(host);
 $('qyGridOpacity').oninput=()=>{
  const alpha=opacity();
  polygons.forEach((shape,i)=>shape.setOptions({fillOpacity:model.points[i].count?alpha:alpha*.35}))
 };
 $('qyGridPeak').onclick=()=>{
  const i=model.points.findIndex(p=>p.count===model.max),pt=model.points[i];
  select(i);
  map.setZoomAndCenter(Math.max(map.getZoom(),15),[pt.lng,pt.lat],true)
 };
 $('qyGridRetry').onclick=start;
 addEventListener('offline',()=>{if(model)unavailable()});
 addEventListener('online',()=>{if(model&&!map)start()});
 host.addEventListener('webglcontextlost',()=>{if(map)unavailable()},true);
 return {show,reset}
})();

function qyRenderGrid(grid,mode){
 const heat=qyHeatPoints(mode),{points,max,basis}=heat;
 qyGridView.show(grid,mode,heat);
 const legend=$('qyGridLegend'),fallback=$('qyGridFallback');
 if(!points.length){
  legend.replaceChildren();$('qyCellInfo').textContent='';
  fallback.innerHTML='<p class="hint">当前指标暂无可定位的热点。</p>';return
 }
 const {a,b,c,d,mid}=box(points.map(p=>[p.lng,p.lat])),x=dx(mid[1]);
 const size=qyCellSize(),scale=Math.min(430/((b-a)*x+size),285/((d-c)*111.2+size));
 const side=size*scale;
 const cells=points.map(pt=>{
  const u=230+(pt.lng-mid[0])*x*scale,v=150-(pt.lat-mid[1])*111.2*scale;
  const color=qyHeatColor(mode,pt.count,max);
  if(!pt.meta)return '<circle cx="'+u+'" cy="'+v+'" r="'+(5+12*pt.count/max)+'" fill="'+color+'"><title>'+esc(pt.label)+' · '+pt.count+'</title></circle>';
  const label=pt.count&&side>16?'<text x="'+u+'" y="'+(v+3.5)+'" text-anchor="middle" font-size="10" fill="'+(pt.count>max*.36?'white':'#483d36')+'">'+pt.count+'</text>':'';
  return '<g data-cell="'+esc(qyGridTip(pt))+'"><title>'+esc(qyGridTip(pt))+'</title><rect x="'+(u-side/2)+'" y="'+(v-side/2)+'" width="'+side+'" height="'+side+'" rx="2" stroke="white" fill="'+color+'"/>'+label+'</g>'
 }).join('');
 fallback.innerHTML='<svg class="qyDiagram" viewBox="0 0 460 300" role="img" aria-label="'+esc(basis)+'，北向上">'+cells+'<text x="435" y="26" font-size="12">北 ↑</text></svg>';
 legend.innerHTML='低 '+[.01,.09,.25,.49,1].map(n=>'<i style="background:'+qyHeatColor(mode,n,1)+'"></i>').join('')+' 高 · '+(mode==='gap'?'缺口指数峰值':grid?'单格峰值':'峰值')+' '+max;
 if(!grid)$('qyCellInfo').textContent=basis
}
function qyOriginHtml(mode){
 const active=mode==='active',list=(qianyuStore.residentOrigins[active?'activeTop':'residentTop']||[]).slice(0,10);
 if(!list.length)return '';
 const color=active?'#007e6b':'#245cc0',max=Math.max(.01,...list.map(x=>x.share||0));
 const spokes=list.map((item,i)=>{
  const left=i%2===0,y=28+51*Math.floor(i/2),start=left?142:318,end=left?202:258;
  const width=1+5*(item.share||0)/max;
  return '<path d="M'+start+' '+y+' Q230 '+y+' '+end+' 130" stroke="'+color+'" stroke-width="'+width+'" fill="none" opacity=".65"/>'+
   '<text x="'+(left?134:326)+'" y="'+(y+4)+'" text-anchor="'+(left?'end':'start')+'" font-size="13" fill="#273547">'+esc(item.name)+' '+qyFmtPct(item.share)+'</text>'
 }).join('');
 return '<svg class="qyDiagram" viewBox="0 0 460 260" role="img" aria-label="商圈来源占比向心示意图">'+spokes+
  '<circle cx="230" cy="130" r="34" fill="'+color+'"/><text x="230" y="135" font-size="13" font-weight="bold" fill="white" text-anchor="middle">研究区</text></svg>'+
  '<small>线宽表示'+(active?'活跃':'常驻')+'商圈占比。按排名排列，位置仅作示意，非实时 OD 流向。</small>'
}
function qyBarrierHtml(){
 const routes=qianyuStore.routes||[];
 if(!routes.length)return '';
 const max=Math.max(1,...routes.map(r=>r.detourRatio||1));
 return '<div class="qyRoutes">'+routes.map(r=>{
  const ratio=r.detourRatio;
  return '<div><div class="flex between"><b>'+esc(r.from)+' → '+esc(r.to)+'</b><strong>'+esc(r.mode==='walking'?'步行':r.mode==='driving'?'驾车':r.mode||'')+(r.mins?' '+Math.round(r.mins)+' 分钟':'')+(ratio?' · 绕行 ×'+ratio:'')+'</strong></div>'+
   (ratio?'<div class="qyRouteBar"><i style="width:'+100*ratio/max+'%"></i><span style="width:'+100/max+'%"></span></div>':'')+
   (r.barrierNote?'<small>'+esc(r.barrierNote)+'</small>':'')+'</div>'
 }).join('')+'</div><small>灰色为直线基准，红色为相对增加的路程。仅比较绕行系数。</small>'
}
function qyRenderAnalysis(){
 const panel=$('qyAnalysis'),s=qianyuStore;
 panel.hidden=!s||current!=='insight';
 if(panel.hidden){qyGridView.reset();return}
 const grid=!!s.poiGrid?.rows?.length,tide=!!s.tide?.zones?.length;
 const resident=!!s.residentOrigins?.residentTop?.length,active=!!s.residentOrigins?.activeTop?.length;
 const heat=grid||!!s.hotspots?.length,barrier=!!s.routes?.length;
 panel.hidden=!(heat||tide||resident||active||barrier);
 $('qyGridCard').hidden=!heat;
 $('qyTideCard').hidden=!tide;
 $('qyOriginCard').hidden=!resident&&!active;
 $('qyBarrierCard').hidden=!barrier;
 function controls(id,buttons,value){
  const el=$(id);
  const html=buttons.map(([key,name])=>'<button type="button" data-value="'+key+'" aria-pressed="'+(value===key)+'">'+name+'</button>').join('');
  if(el.innerHTML!==html)el.innerHTML=html
 }
 if(heat){
  const buttons=[['competitor','竞品'],['supply','供给']];
  if(grid&&Object.keys(s.poiGrid.keywordTotals||{}).length)buttons.push(['keyword','关键词']);
  if(grid)buttons.push(['gap','机会缺口']);
  const mode=buttons.find(([v])=>v===qyLayerState.heat)?.[0]||'competitor';
  $('qyGridTitle').textContent=grid?qyCellSize()*1000+'m 网格热力图':'热点分布示意图';
  controls('qyGridControls',buttons,mode);
  qyRenderGrid(grid?s.poiGrid:null,mode)
 }else qyGridView.reset();
 if(resident||active){
  const buttons=[];
  if(resident)buttons.push(['resident','常驻来源']);
  if(active)buttons.push(['active','活跃商圈']);
  const mode=buttons.find(([v])=>v===qyLayerState.origin)?.[0]||buttons[0][0];
  controls('qySourceControls',buttons,mode);
  $('qyOriginChart').innerHTML=qyOriginHtml(mode)
 }
 if(barrier)$('qyBarrierChart').innerHTML=qyBarrierHtml()
}
$('qyAnalysis').onclick=e=>{
 const cell=e.target.closest('[data-cell]');
 if(cell)$('qyCellInfo').textContent=cell.dataset.cell;
 const button=e.target.closest('[data-value]');
 if(!button)return;
 const key=button.closest('#qyGridControls')?'heat':'origin';
 qyLayerState[key]=button.dataset.value;
 qyRenderAnalysis();
 $(key==='heat'?'qyGridControls':'qySourceControls').querySelector('[aria-pressed=true]').focus({preventScroll:true})
};
function qyWindowShare(zone,rule){
 return zone.values.reduce((sum,v,i)=>sum+(rule.peakSlots.includes(zone.values.length===24?Math.floor(i/2):i)?v||0:0),0)
}
function qyTideValues(z){
 const factor=qyLayerState.dayType==='weekend'?(z.weekendFactor??1):1;
 return z.values.map(v=>v===null?null:v*factor)
}
function qyTideSvgChart(zones,labels){
 if(!zones?.length)return '';
 const w=520,h=150,padL=34,padR=14,padT=14,padB=24;
 const maxV=Math.max(.08,...zones.flatMap(qyTideValues));
 const palette=['#d84315','#245cc0','#007e6b'];
 const xAt=i=>padL+(w-padL-padR)*(i/Math.max(1,(labels.length||12)-1));
 const yAt=v=>h-padB-(h-padT-padB)*(v/maxV);
 let grid='';
 for(let g=0;g<=3;g++){
  const y=padT+(h-padT-padB)*(g/3),val=((1-g/3)*maxV*100).toFixed(0)+'%';
  grid+='<line x1="'+padL+'" y1="'+y.toFixed(1)+'" x2="'+(w-padR)+'" y2="'+y.toFixed(1)+'" stroke="#eceef0"/>'+
   '<text x="'+(padL-4)+'" y="'+(y+3).toFixed(1)+'" font-size="10" text-anchor="end" fill="#777">'+val+'</text>'
 }
 const activeX=xAt(qyLayerState.tideSlot);
 let lines='<line x1="'+activeX.toFixed(1)+'" y1="'+padT+'" x2="'+activeX.toFixed(1)+'" y2="'+(h-padB)+'" stroke="#ff7300" stroke-dasharray="4 3" stroke-width="1.5"/>';
 zones.slice(0,3).forEach((z,zi)=>{
  const vals=qyTideValues(z);if(!vals.length)return;
  const d=vals.map((v,i)=>v===null?'':(i&&vals[i-1]!==null?'L':'M')+xAt(i).toFixed(1)+' '+yAt(v).toFixed(1)).join(' ');
  lines+='<path d="'+d+'" fill="none" stroke="'+palette[zi%3]+'" stroke-width="2.2"/>';
  const v=vals[qyLayerState.tideSlot];
  if(Number.isFinite(v))lines+='<circle cx="'+activeX+'" cy="'+yAt(v)+'" r="4" stroke="white" fill="'+palette[zi%3]+'"/>'
 });
 const xLabels=labels.map((lb,i)=>labels.length>12&&i%2?'':'<text x="'+xAt(i).toFixed(1)+'" y="'+(h-6)+'" font-size="10" text-anchor="middle" fill="#666">'+esc(lb)+'</text>').join('');
 const legend=zones.slice(0,3).map((z,i)=>'<span><i style="background:'+palette[i%3]+'"></i>'+esc(z.zoneId)+' <b>'+qyFmtPct(qyTideValues(z)[qyLayerState.tideSlot])+'</b></span>').join('');
 return '<div class="qyTideChartWrap"><div class="qyTideLegend">'+legend+'</div><svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="片区 24 小时潮汐对比折线图">'+grid+lines+xLabels+'</svg></div>'
}
function qianyuSiteDiagnosticHtml(r){
 if(!qianyuStore||!r)return '';
 const parts=[];
 const near=qyNearestGrid(r.p,.8);
 if(near){
  const m=qyGridMetrics(near.grid);
  parts.push('<li><b>紧邻 500m 网格</b>（距格心 '+Math.round(near.distKm*1000)+'m）：竞品 '+m.comp+' · 市场/超市供给 '+m.supply+(m.kw?' · 关键词 '+m.kw:'')+'</li>')
 }else if(qianyuStore.poiGrid?.rows?.length){
  parts.push('<li><b>500m 网格</b>：该位置距已导入的 500m 网格超过 800m，处于网格覆盖边缘</li>')
 }
 let matchedZone=null,bestD=Infinity;
 for(const z of qianyuStore.zoneScores||[]){
  const anchor=qyEstimateZoneAnchor(z.zoneId);
  if(anchor){const d=dist(r.p,anchor.p);if(d<bestD){bestD=d;matchedZone=z}}
 }
 if(matchedZone){
  const tz=(qianyuStore.tide?.zones||[]).find(t=>t.zoneId===matchedZone.zoneId);
  parts.push('<li><b>关联千舆片区（'+esc(matchedZone.zoneId)+'）</b>：客流指数 '+(matchedZone.footfallIndex??'—')+' · 竞品指数 '+(matchedZone.competitionIndex??'—')+' · 供给指数 '+(matchedZone.supplyAccessIndex??'—')+(tz?' · '+esc(tz.type)+'（周末×'+(tz.weekendFactor??'—')+'）':'')+'</li>');
  if(matchedZone.barrierNotes?.length)parts.push('<li><b>阻隔提示</b>：'+esc(matchedZone.barrierNotes[0])+'</li>');
  if(matchedZone.unverified?.length)parts.push('<li><b>待实地核验</b>：'+esc(matchedZone.unverified.join('、'))+'</li>')
 }
 if(!parts.length)return '';
 return '<div class="qyDiagBox"><h3>千舆铺位诊断</h3><ul>'+parts.join('')+'</ul></div>'
}
function renderPnlQianyuCheck(totals){
 const box=$('pnlQianyuCheck');if(!box)return;
 if(!qianyuStore){box.hidden=true;box.replaceChildren();return}
 const p=qianyuStore.profile||{},items=[];
 const ticket=spatialPnlConfig.avgTicket;
 if(p.diningBudgetTop?.length){
  const top=p.diningBudgetTop[0],second=p.diningBudgetTop[1];
  const band=top.label;
  let verdict='请核对目标客单价与主力消费档位';
  const m=band.match(/(\d+)\s*-\s*(\d+)/);
  if(m&&Number.isFinite(ticket)){
   const lo=Number(m[1]),hi=Number(m[2]);
   verdict=ticket<=hi?'当前客单价 ¥'+ticket+' 处于主力档位（'+band+'）内，价格带接受度较高':'当前客单价 ¥'+ticket+' 高于主力档位（'+band+'），需靠品质/场景溢价支撑'
  }
  items.push('<div><small>消费档次校验</small><strong>'+esc(band)+' 占 '+qyFmtPct(top.share)+'</strong><span>'+esc(verdict)+(second?'；次档 '+esc(second.label)+' '+qyFmtPct(second.share):'')+'</span></div>')
 }
 if(qianyuStore.tide?.zones?.length){
  const wfText=qianyuStore.tide.zones.slice(0,3).map(z=>z.zoneId+' ×'+(z.weekendFactor??'—')).join(' · ');
  items.push('<div><small>周末客流稳健度</small><strong>'+esc(wfText)+'</strong><span>周末回落片区需预留淡季租金缓冲</span></div>')
 }
 if(p.transportWorkday?.length){
  const trans=p.transportWorkday.slice(0,4).map(t=>t.label+' '+qyFmtPct(t.share)).join(' · ');
  const subway=p.transportWorkday.find(t=>t.label.includes('地铁'));
  items.push('<div><small>工作日出行方式</small><strong>'+esc(trans)+'</strong><span>'+(subway&&subway.share>=.3?'强依赖地铁动线与外卖/外带，优先近地铁口':'综合出行均衡，注意临街可达与停车')+'</span></div>')
 }
 if(p.topBrands?.length){
  const brands=p.topBrands.slice(0,5).map(b=>b.name+' '+qyFmtPct(b.share)).join(' · ');
  items.push('<div><small>同商圈餐饮品牌参照</small><strong>'+esc(brands)+'</strong><span>来自 5km 偏好分析，用于锚定竞品价格带</span></div>')
 }
 if(!items.length){box.hidden=true;box.replaceChildren();return}
 box.hidden=false;
 box.innerHTML='<h3>千舆商业匹配校验（辅助谈租与定价）</h3><div class="qyCheckGrid">'+items.join('')+'</div><p class="hint">仅作定价与抗压辅助参考，不代表平台承诺营业额；租金与转化仍需实地核验。</p>'
}
function qyBuildAdviceCards(){
 if(!qianyuStore)return [];
 const cards=[],zs=qianyuStore.zoneScores||[],tides=qianyuStore.tide?.zones||[],p=qianyuStore.profile||{},routes=qianyuStore.routes||[];
 // 1. 店型定位方案
 if(zs.length){
  const lines=zs.slice(0,3).map(z=>{
   const t=tides.find(x=>x.zoneId===z.zoneId);
   const wf=t?.weekendFactor;
   let model='平衡型标准门店';
   if((z.footfallIndex||0)>=80&&(z.competitionIndex||0)>=85)model='拼周转 / 外卖爆品紧凑店型（警惕红海价格战）';
   else if((z.footfallIndex||0)>=80&&(wf===null||wf===undefined||wf>=.98))model='写字楼午后外卖 + 晚间商圈双窗口店型';
   else if((z.footfallIndex||0)<50&&(z.supplyAccessIndex||0)>=60)model='低租金社区稳态店型或前置备料/仓配点';
   return '<b>'+esc(z.zoneId)+'</b>：'+model
  });
  cards.push({title:'店型定位方案',body:lines.join('<br>'),basis:'依据：片区客流/竞品/供给指数与周末系数',check:'待核验：铺面租金、转让费与消防产权'})
 }
 // 2. 定价与产品带方案
 if(p.diningBudgetTop?.length||p.topBrands?.length||p.age19to34Share){
  const bits=[];
  if(p.diningBudgetTop?.length)bits.push('餐饮主力档位 '+esc(p.diningBudgetTop[0].label)+'（'+qyFmtPct(p.diningBudgetTop[0].share)+'）');
  if(p.age19to34Share)bits.push('19-34 岁占比 '+qyFmtPct(p.age19to34Share));
  if(p.topBrands?.length)bits.push('头部品牌参照：'+p.topBrands.slice(0,4).map(b=>esc(b.name)).join('、'));
  const ticket=spatialPnlConfig.avgTicket;
  bits.push('当前账本客单价 ¥'+ticket+'，建议围绕大众高频走量单品+午后双杯/组合提升客单');
  cards.push({title:'定价与产品带方案',body:bits.join('；')+'。',basis:'依据：消费档位与客群画像',check:'待核验：同街区竞品实际券后到手价'})
 }
 // 3. 营业时段与排班备货方案
 if(tides.length){
  const rule=qyRule();
  const lines=tides.slice(0,3).map(t=>{
   const peak=t.peakHour!==null&&t.peakHour!==undefined?t.peakHour+':00':'未取得';
   const peakShare=qyWindowShare(t,rule);
   return '<b>'+esc(t.zoneId)+'</b>（'+esc(t.type)+'）：主峰 '+peak+'，目标窗口占全日 '+(peakShare*100).toFixed(1)+'%，周末×'+(t.weekendFactor??'—')
  });
  cards.push({title:'营业时段与排班备货',body:lines.join('<br>')+'<br>建议在主峰前 1 小时完成集中备料与人员排班。',basis:'依据：已导入的分时客流曲线',check:'待核验：周边赛事/节假日脉冲与外卖截单时间'})
 }
 // 4. 供应链补货与拼单方案
 const supLines=[];
 if(qianyuStore.poiGrid?.columnTotals){
  const topSup=Object.entries(qianyuStore.poiGrid.columnTotals).filter(([c])=>c.startsWith('0607')).sort((a,b)=>b[1]-a[1]).slice(0,2);
  if(topSup.length)supLines.push('网格核心供给：'+esc(topSup.map(([c,n])=>qyCategoryName(c)+'('+n+')').join('、')));
 }
 const worstRoute=[...routes].filter(r=>Number.isFinite(r.detourRatio)).sort((a,b)=>b.detourRatio-a.detourRatio)[0];
 if(worstRoute)supLines.push('注意规避高绕行阻隔：'+esc(worstRoute.from+'→'+worstRoute.to)+' 绕行 ×'+worstRoute.detourRatio+(worstRoute.mins?'（约 '+Math.round(worstRoute.mins)+' 分钟）':''));
 supLines.push('建议结合「顺路拼单」集采降低高频补货成本，并核对驾车装卸条件。');
 cards.push({title:'供应链补货与拼单方案',body:supLines.join('；'),basis:'依据：可用的供给网格和路线数据',check:'待核验：批发市场散户起批规则、包材档口与货车限行'})
 return cards
}
function qyAdviceCardsHtml(){
 const cards=qyBuildAdviceCards();
 if(!cards.length)return '';
 return '<div class="qyAdviceSection"><h3>综合方案推荐卡（选铺之外的可执行调整）</h3><div class="qyAdviceGrid">'+
  cards.map(c=>'<article class="qyAdviceCard"><b>'+esc(c.title)+'</b><p>'+c.body+'</p><small class="qyBasis">'+esc(c.basis)+'</small><small class="qyCheck">'+esc(c.check)+'</small></article>').join('')+
  '</div></div>'
}
function qyFollowupButtonsHtml(){
 const gaps=qyDetectGaps();
 if(!gaps.length)return '';
 return '<div class="qyFollowRow"><span>检测到可补强项：</span>'+
  gaps.map(g=>{
   if(g.id==='driving'||g.id==='pk')return '<button type="button" class="mini" data-qy-gap="'+g.id+'" title="'+esc(g.reason)+'">追问：'+esc(g.label)+'</button>';
   return '<span class="tag warm" title="'+esc(g.reason)+'">'+esc(g.label)+'</span>'
  }).join('')+'</div>'
}

function stopQianyuTidePlay(){
 if(qyTideTimer){clearInterval(qyTideTimer);qyTideTimer=null}
 const btn=$('qyTidePlay');
 if(btn){btn.setAttribute('aria-pressed','false');btn.textContent='▶ 播放'}
}
function qyUpdateTide(){
 const {labels,zones}=qianyuStore.tide;
 qyLayerState.tideSlot%=labels.length;
 const slot=qyLayerState.tideSlot;
 const hour=i=>String(labels[i%labels.length]).replace(/:00$/,'').padStart(2,'0')+':00';
 $('qyTideTime').textContent=hour(slot)+'–'+hour(slot+1);
 $('qyTideSlot').max=String(labels.length-1);
 $('qyTideSlot').value=String(slot);
 $('qyDayType').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(qyLayerState.dayType===b.dataset.day)));
 $('qyTideHint').textContent=qyLayerState.dayType==='weekend'?'按周末日均比估算，缺少系数的片区沿用工作日。':'各时段占工作日全天客流的比例';
 const chart=current==='insight'?$('qyTideChart'):$('qySiteTideChart');
 if(chart)chart.innerHTML=qyTideSvgChart(zones,labels);
 if(current==='site'){
  $('qyTideReadout').textContent=zones.slice(0,3).map(z=>z.zoneId+' '+qyFmtPct(qyTideValues(z)[slot])).join(' · ');
 }
}
function qySyncLayerDock(){
 const dock=$('qianyuLayerDock'),sitePanel=$('qianyuSitePanel');
 const insight=current==='insight',onSite=current==='site'&&site;
 dock.hidden=!qianyuStore||!onSite;
 sitePanel.hidden=true;
 $('qySiteReadout').hidden=true;
 if(!qianyuStore||(!insight&&!onSite)){stopQianyuTidePlay();return}
 const bar=$('qyTideBar');
 if(insight)$('qyTideControls').append(bar);
 else if(bar.parentElement!==dock)dock.insertBefore(bar,$('qyLayerNotice'));
 const showTide=!!qianyuStore.tide?.zones?.length&&(insight||qyLayerState.tide);
 bar.hidden=!showTide;
 if(!showTide)stopQianyuTidePlay();
 if(insight){if(showTide)qyUpdateTide();return}
 const hasGrid=!!(qianyuStore.poiGrid?.rows?.length),hasHot=!!(qianyuStore.hotspots?.length);
 const hasKw=hasGrid&&Object.keys(qianyuStore.poiGrid.keywordTotals||{}).length>0;
 const hasTide=!!(qianyuStore.tide?.zones?.length);
 const hasRes=!!(qianyuStore.residentOrigins?.residentTop?.length);
 const hasAct=!!(qianyuStore.residentOrigins?.activeTop?.length);
 const hasBar=!!(qianyuStore.routes?.length);
 dock.querySelectorAll('#qyHeatBtns button').forEach(b=>{
  const m=b.dataset.heat;
  b.disabled=m!=='off'&&((m==='keyword'&&!hasKw)||(m==='gap'&&!hasGrid)||(!hasGrid&&!hasHot));
  b.setAttribute('aria-pressed',String(qyLayerState.heat===m))
 });
 $('qyTideToggle').disabled=!hasTide;
 $('qyTideToggle').setAttribute('aria-pressed',String(qyLayerState.tide&&hasTide));
 $('qyTideReadout').hidden=!showTide;
 dock.querySelectorAll('#qyOriginBtns button').forEach(b=>{
  const m=b.dataset.origin;
  b.disabled=(m==='resident'&&!hasRes)||(m==='active'&&!hasAct);
  b.setAttribute('aria-pressed',String(qyLayerState.origin===m))
 });
 $('qyBarrierToggle').disabled=!hasBar;
 $('qyBarrierToggle').setAttribute('aria-pressed',String(qyLayerState.barrier&&hasBar));
 const srcs=qianyuStore.meta?.sources||[];
 $('qyDockMeta').textContent=(hasGrid?qyCellSize()*1000+'m 网格（'+qianyuStore.poiGrid.rows.length+'格）':'摘要模式')+(srcs.length?' · '+srcs.length+' 源':'');
 const origins=qyLayerState.origin==='off'?'':qyOriginHtml(qyLayerState.origin);
 const barriers=qyLayerState.barrier?qyBarrierHtml():'';
 const readout=$('qySiteReadout');
 readout.hidden=!origins&&!barriers;
 readout.innerHTML=(origins?'<article><h3>人口来源向心图</h3>'+origins+'</article>':'')+(barriers?'<article><h3>阻隔警示图</h3>'+barriers+'</article>':'');
 const cross=qianyuStore.crossCheckNotes?.length?'<p class="hint">口径交叉校验提示：'+esc(qianyuStore.crossCheckNotes.join('；'))+'</p>':'';
 sitePanel.innerHTML=(hasTide?'<h2>千舆片区潮汐与综合方案</h2><div id="qySiteTideChart"></div>':'')+qyAdviceCardsHtml()+qyFollowupButtonsHtml()+cross;
 sitePanel.hidden=!sitePanel.innerHTML;
 if(hasTide)qyUpdateTide()
}
function syncQianyuWorkbench(){
 qianyuStore=qianyuByShop.get(shopKey())||null;
 const ctx=buildQianyuContext();
 const promptText=qyPromptOverride?qyPromptOverride.text:buildSiteSelectionPrompt();
 const stageMsg='已根据你当前阶段自动生成：'+ctx.stage.name+' · '+ctx.shopProfile;
 if($('qianyuPrompt'))$('qianyuPrompt').value=promptText;
 if($('qianyuStage'))$('qianyuStage').textContent=qyPromptOverride?'当前为追问精修提示词（'+qyPromptOverride.label+'）· 点下方按钮可切回主模板':stageMsg;
 const hasData=!!qianyuStore,canScore=qyHasScoringData();
 const goalOpt=$('goal')?.querySelector('[value=qianyu]');
 if(goalOpt){
  goalOpt.disabled=!canScore;
  if(!canScore&&$('goal').value==='qianyu')$('goal').value='avg'
 }
 if($('qianyuWeights'))$('qianyuWeights').hidden=$('goal')?.value!=='qianyu'||!canScore;
 const srcs=qianyuStore?.meta?.sources||[];
 const statusLine=hasData?'已导入 '+(qianyuStore.area||'千舆数据')+'（来源：'+srcs.join('、')+'），已接入地图图层、综合评分、铺位诊断与盈亏账本。':'先复制专属提示词到千舆，再将返回的 JSON 或 Excel 拖入此处。';
 const sample=srcs.includes('合成示例')&&!!qianyuStore?.poiGrid?.rows?.length;
 $('qyIntro').textContent=sample?'模拟选址演示 · '+(profile?.label||'通用店型')+'。竞品、供给与分时客流均为虚构数据。':hasData?'当前区域 · '+(qianyuStore.area||'已导入的区域统计'):'可加载虚构示例，或导入有权使用的区域统计。';
 $('qyUseForSite').hidden=!canScore;
 $('qyViewTide').hidden=!qianyuStore?.tide?.zones?.length;
 $('qianyuSample').hidden=hasData&&!sample;
 $('qianyuSample').textContent=sample?'查看模拟网格':qyLanding&&profile===qyDemoShop?'恢复模拟示例':'加载模拟示例';
 $('qianyuStatus').textContent=sample?'已载入 '+qianyuStore.poiGrid.rows.length+' 个 500 米模拟网格。切换竞品与供给图层，或播放三个示例片区的分时客流。':statusLine;
 if($('siteQianyuStatus'))$('siteQianyuStatus').textContent=hasData?(qianyuStore.area||'千舆数据')+' · 已加载 '+srcs.length+' 份数据，可在地图开启热力/潮汐/来源图':stageMsg;
 if($('siteQianyuBadge')){$('siteQianyuBadge').textContent=hasData?'已闭环':'待导入';$('siteQianyuBadge').className='tag '+(hasData?'good':'')}
 if($('siteQianyuClear'))$('siteQianyuClear').hidden=!hasData;
 if($('qianyuClear'))$('qianyuClear').hidden=!hasData;
 if($('qianyuExport'))$('qianyuExport').hidden=!hasData;

 const fu=$('qianyuFollowups');
 if(fu){
  const fHtml=(qyPromptOverride?'<button type="button" class="mini" id="qyResetPrompt">切回当前阶段主提示词</button>':'')+qyFollowupButtonsHtml();
  fu.hidden=!fHtml;fu.innerHTML=fHtml
 }

 // Render rich workbench visuals
 const vis=$('qianyuVisual');
 if(vis){
  if(!hasData){
   vis.innerHTML='<p class="hint">导入 v2 / probe.v1 JSON 或千舆导出的 1~5 份 Excel（POI 网格 / 分类统计 / 客流画像 / 到达画像）后，这里与「供应链选址」地图将同步更新。</p>'
  }else{
   const g=qianyuStore.poiGrid;
   const totals=Object.entries(g?.columnTotals||{}).slice(0,4).map(([c,n])=>qyCategoryName(c)+' '+n);
   for(const [k,n] of Object.entries(g?.keywordTotals||{}))totals.push('关键词「'+k+'」 '+n);
   const gridHtml=g?.rows?.length?'<div class="qianyuGridSummary"><b>'+qyCellSize()*1000+'m POI 网格</b><span>'+g.rows.length+' 个网格 · '+esc(totals.join(' · '))+'</span><small>可在「供应链选址」地图切换图层。数据仅保存在当前浏览器。</small></div>':'';
   const p=qianyuStore.profile||{};
   const profBits=[];
   if(p.arrivalDevices3km)profBits.push('3km 周去重 '+Math.round(p.arrivalDevices3km).toLocaleString('zh-CN')+' 台');
   if(p.arrivalDevices5km)profBits.push('5km 周去重 '+Math.round(p.arrivalDevices5km).toLocaleString('zh-CN')+' 台');
   if(p.age19to34Share)profBits.push('19-34 岁 '+qyFmtPct(p.age19to34Share));
   if(p.bachelorPlusShare)profBits.push('本科+ '+qyFmtPct(p.bachelorPlusShare));
   if(p.diningBudgetTop?.length)profBits.push('餐饮主力 '+p.diningBudgetTop[0].label+' '+qyFmtPct(p.diningBudgetTop[0].share));
   if(p.transportWorkday?.length)profBits.push('工作日'+p.transportWorkday[0].label+' '+qyFmtPct(p.transportWorkday[0].share));
   const profHtml=profBits.length?'<div class="qianyuGridSummary"><b>客群与消费画像</b><span>'+esc(profBits.join(' · '))+'</span>'+(p.topBrands?.length?'<small>餐饮品牌偏好 TOP：'+esc(p.topBrands.slice(0,5).map(b=>b.name+'('+qyFmtPct(b.share)+')').join('、'))+'</small>':'')+'</div>':'';
   const crossHtml=qianyuStore.crossCheckNotes?.length?'<p class="hint">交叉核对提示：'+esc(qianyuStore.crossCheckNotes.join('；'))+'</p>':'';
   vis.innerHTML=qyAdviceCardsHtml()+gridHtml+profHtml+crossHtml
  }
 }
 $('qyPromptDetails').open=!hasData||!!qyPromptOverride;
 qyRenderAnalysis();
 qySyncLayerDock()
}
function renderQianyuWorkbench(){syncQianyuWorkbench()}

async function importQianyuFiles(files){
 for(const file of files){
  if(/\.xlsx$/i.test(file.name)){const part=await parseQianyuXlsx(file);mergeQianyu(part)}
  else {
   const data=normalizeQianyu(extractQianyuJson(await file.text()));
   mergeQianyu({meta:{schemaVersion:data.schemaVersion,area:data.area,importedAt:new Date().toISOString(),sources:[file.name==='pasted.json'?'千舆 JSON':file.name]},...data})
  }
 }
}
function openQianyuImport(){
 if(qianyuStore?.meta?.sources?.includes('合成示例'))return toast('请先清空模拟示例，再导入自己的数据。');
 dialog('导入千舆数据包（JSON + 多份 Excel）','<form class="stack" id="qianyuForm"><p class="hint">支持粘贴千舆整段回复（自动提取最后一个 JSON 代码块），也支持一次多选拖入 1~5 份千舆导出的 .xlsx（POI 网格 / 分类统计 / 客流画像 / 到达画像）。所有数据仅在当前浏览器解析，不上传外部服务器。</p><label>选择 JSON 或 Excel 文件（支持多选）<input id="qianyuFile" type="file" accept=".json,.txt,.xlsx" multiple></label><label>粘贴千舆回复全文或 JSON（可选）<textarea rows="8" id="qianyuText" maxlength="300000" placeholder="直接粘贴千舆完整回复即可，无需手动截取"></textarea></label><p class="error" role="alert" id="qianyuError"></p><button class="primary">解析并更新地图与选址</button></form>');
 $('qianyuForm').onsubmit=async e=>{
  e.preventDefault();$('qianyuError').textContent='';
  try{
   const files=[...$('qianyuFile').files];
   if($('qianyuText').value.trim())files.push(new File([$('qianyuText').value],'pasted.json',{type:'application/json'}));
   if(!files.length)throw Error('请先选择文件或粘贴千舆回复');
   await importQianyuFiles(files);
   qyPromptOverride=null;
   if(qianyuStore?.poiGrid?.rows?.length||qianyuStore?.hotspots?.length)qyLayerState.heat='competitor';
   if(qianyuStore?.tide?.zones?.length)qyLayerState.tide=true;
   $('modal').close();
   go('insight');
   render();
   toast('千舆数据包已导入并联动选址与地图')
  }catch(err){$('qianyuError').textContent=err.message}
 }
}
function clearQianyuData(){
 if(!qianyuStore||!confirm('清空当前行业已导入的千舆数据包与地图叠加层？'))return;
 qianyuByShop.delete(shopKey());qianyuStore=null;qyPromptOverride=null;
 qyLayerState.heat='off';qyLayerState.tide=false;qyLayerState.origin='off';qyLayerState.barrier=false;
 stopQianyuTidePlay();clearQianyuLiveOverlays(false);
 if($('goal').value==='qianyu')$('goal').value='avg';
 render();toast('已清空当前行业的千舆数据')
}
function exportQianyuSummary(){
 if(!qianyuStore)return toast('还没有可导出的千舆摘要');
 const safe={
  schemaVersion:qianyuStore.schemaVersion||'pulian.qianyu.v2',
  area:qianyuStore.area,center:qianyuStore.center,dataWindow:qianyuStore.dataWindow,
  summary:qianyuStore.summary,profile:qianyuStore.profile,
  tide:qianyuStore.tide,residentOrigins:qianyuStore.residentOrigins,
  routes:qianyuStore.routes,zoneScores:qianyuStore.zoneScores,
  method:qianyuStore.method,limits:qianyuStore.limits,
  note:'已自动省略 500m 逐格坐标明细以符合分享合规边界'
 };
 const link=document.createElement('a');
 link.href=URL.createObjectURL(new Blob([JSON.stringify(safe,null,2)],{type:'application/json;charset=utf-8'}));
 link.download='铺链通-千舆脱敏摘要-'+(new Date().toISOString().slice(0,10))+'.json';
 link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000)
}
function copyTextSync(text,msg){
 if(navigator.clipboard?.writeText){
  navigator.clipboard.writeText(text).then(()=>toast(msg)).catch(()=>fallbackCopy(text,msg))
 }else fallbackCopy(text,msg)
}
function fallbackCopy(text,msg){
 const ta=document.createElement('textarea');ta.value=text;ta.style.position='fixed';ta.style.opacity='0';
 document.body.append(ta);ta.select();
 try{document.execCommand('copy');toast(msg)}catch{toast('自动复制受限，请点击“预览”手动复制')}
 ta.remove()
}
function openQianyuPreview(){
 const text=qyPromptOverride?qyPromptOverride.text:buildSiteSelectionPrompt();
 dialog('当前千舆专属提示词预览','<div class="stack"><p class="hint">'+esc(buildQianyuContext().stage.name)+' · 已自动带入行业分类码、中心锚点与经营参数。</p><textarea id="qyPreviewText" rows="14" readonly></textarea><div class="flex"><button type="button" id="qyPreviewCopy" class="primary">复制提示词</button><a class="btn black" href="https://lbsai.amap.com/" target="_blank" rel="noreferrer">打开高德千舆</a><button type="button" id="qyGoInsight" class="mini">前往千舆工作台</button></div></div>');
 $('qyPreviewText').value=text;
 $('qyPreviewCopy').onclick=()=>copyTextSync($('qyPreviewText').value,'已复制当前千舆专属提示词');
 $('qyGoInsight').onclick=()=>{$('modal').close();go('insight')}
}

// Event bindings for Qianyu workbench, weights, follow-ups and Map Layer Dock
$('qianyuCopy').onclick=()=>copyTextSync($('qianyuPrompt').value,'已复制本轮千舆专属提示词');
$('qianyuImport').onclick=openQianyuImport;
$('qianyuClear').onclick=clearQianyuData;
$('qianyuExport').onclick=exportQianyuSummary;
$('siteQianyuPrompt').onclick=()=>copyTextSync(qyPromptOverride?qyPromptOverride.text:buildSiteSelectionPrompt(),'已复制当前选址专属提示词，可直接粘贴到高德千舆');
$('siteQianyuPreview').onclick=openQianyuPreview;
$('siteQianyuImport').onclick=openQianyuImport;
$('siteQianyuClear').onclick=clearQianyuData;

for(const [id,key,valId] of [['qyWSupply','supply','qyWSupplyVal'],['qyWFoot','foot','qyWFootVal'],['qyWComp','comp','qyWCompVal']]){
 const el=$(id);
 if(el)el.oninput=()=>{qyWeights[key]=+el.value;$(valId).textContent=el.value+'%';if($('goal').value==='qianyu')render()}
}
if($('qyCompMode'))$('qyCompMode').onchange=e=>{qyWeights.compMode=e.target.value;if($('goal').value==='qianyu')render()};

$('qianyuLayerDock').onclick=e=>{
 const hBtn=e.target.closest('[data-heat]');
 if(hBtn&&!hBtn.disabled){qyLayerState.heat=hBtn.dataset.heat;qySyncLayerDock();draw();return}
 const oBtn=e.target.closest('[data-origin]');
 if(oBtn&&!oBtn.disabled){qyLayerState.origin=oBtn.dataset.origin;qySyncLayerDock();draw();return}
 if(e.target.closest('#qyTideToggle')&&!$('qyTideToggle').disabled){
  qyLayerState.tide=!qyLayerState.tide;if(!qyLayerState.tide)stopQianyuTidePlay();qySyncLayerDock();draw();return
 }
 if(e.target.closest('#qyBarrierToggle')&&!$('qyBarrierToggle').disabled){
  qyLayerState.barrier=!qyLayerState.barrier;qySyncLayerDock();draw();return
 }
};
function qyMoveTide(){
 qyUpdateTide();
 if(current==='site'){
  if(online)drawQianyuLiveOverlays();else draw()
 }
}
$('qyTideBar').onclick=e=>{
 const day=e.target.closest('[data-day]');
 if(day){qyLayerState.dayType=day.dataset.day;qyMoveTide();return}
 if(!e.target.closest('#qyTidePlay'))return;
 if(qyTideTimer){stopQianyuTidePlay();return}
 $('qyTidePlay').setAttribute('aria-pressed','true');$('qyTidePlay').textContent='⏸ 暂停';
 qyTideTimer=setInterval(()=>{qyLayerState.tideSlot++;qyMoveTide()},1100)
};
$('qyTideSlot').oninput=e=>{stopQianyuTidePlay();qyLayerState.tideSlot=+e.target.value;qyMoveTide()};

function handleGapClick(e){
 const resetBtn=e.target.closest('#qyResetPrompt');
 if(resetBtn){qyPromptOverride=null;syncQianyuWorkbench();return}
 const btn=e.target.closest('[data-qy-gap]');
 if(!btn)return;
 const gap=btn.dataset.qyGap;
 const label=gap==='driving'?'驾车补货路线补查':'前两名铺位 PK 复核';
 qyPromptOverride={label,text:buildSiteSelectionPrompt(gap)};
 syncQianyuWorkbench();
 copyTextSync(qyPromptOverride.text,'已生成并复制追问提示词（'+label+'）')
}
$('qianyuFollowups').onclick=handleGapClick;
$('qianyuSitePanel').onclick=handleGapClick;

// A deterministic classroom example. No imported grid, device or merchant records.
// Synthetic street blocks. Keep the compact nine-cell example for the standard entry.
function demoDistrict(lng,lat,comp,supply){
 const grid=[];
 for(let y=-4.5;y<=4.5;y++)for(let x=-5;x<=5;x++){
  if(Math.abs(y)===4.5&&Math.abs(x)===5)continue;
  const peak=(cx,cy)=>Math.exp(-((x-cx)**2+(y-cy)**2)/5);
  grid.push({
   lng:+(lng+x*.0049).toFixed(6),lat:+(lat+y*.0045).toFixed(6),
   counts:{[comp]:Math.round(1+46*peak(-2,1)+26*peak(2,-2)),
    [supply]:Math.round(1+32*peak(2,2)+21*peak(-1,-3))},
   keywords:{示例物料:1+grid.length%4}
  })
 }
 return grid
}
function sampleQianyu(expanded=false){
 const [lng,lat]=first,rule=qyRule();
 const comp=rule.competitorCodes[0],supply=rule.supplyCodes.find(code=>!rule.competitorCodes.includes(code))||'060706';
 const zones=['示例西区','示例中心','示例东区'].map((zoneId,i)=>{
  const values=[1,1,2,6,14,10,13,12,8,15,12,6].map((n,h)=>(n+(h===4?i:h===9?-i:0))/100);
  return {zoneId,lng:lng+(i-1)*.005,lat,values,weekendFactor:[.8,1.1,.9][i]}
 });
 const cells=expanded?demoDistrict(lng,lat,comp,supply):Array.from({length:9},(_,i)=>({
  lng:+(lng+(i%3-1)*.0049).toFixed(6),lat:+(lat+(Math.floor(i/3)-1)*.0045).toFixed(6),
  counts:{[comp]:[18,4,2,6,9,7,5,1,3][i],[supply]:[2,6,3,4,7,8,12,5,1][i]},
  keywords:{示例物料:1+i%4}
 }));
 return {
  schemaVersion:'pulian.qianyu.v2',area:'虚构样例街区',centerLng:lng,centerLat:lat,
  dataWindow:'模拟时段',method:'仅用于演示，不是实测统计',meta:{sources:['合成示例']},
  profile:{quality:'estimated',diningBudgetTop:[{label:'10-20 元',share:.47},{label:'20-30 元',share:.28}]},
  poiGrid:{gridSizeM:500,rows:cells,source:'合成示例'},tide:{zones,quality:'estimated'},
  residentOrigins:{quality:'estimated',residentTop:[{name:'样例社区',share:.4},{name:'示例花园',share:.2}],
   activeTop:[{name:'示例商圈',share:.38},{name:'样例商场',share:.22}]},
  routes:zones.map((z,i)=>({mode:'walking',from:z.zoneId,to:zones[(i+1)%3].zoneId,mins:[9,12,20][i],detourRatio:[1.25,1.3,1.2][i]})),
  zoneScores:zones.map(({zoneId},i)=>({zoneId,footfallIndex:60+i*8,competitionIndex:75-i*15,supplyAccessIndex:45+i*10})),
  limits:'地点、数量、时段和路线均为虚构，仅用于体验界面。'
 }
}
$('qianyuSample').onclick=()=>{
 if(qianyuStore?.meta?.sources?.includes('合成示例'))return $('qyGridCard').scrollIntoView({block:'start',behavior:'smooth'});
 if(qianyuStore)return toast('请先导出并清空已有数据，再加载示例。');
 loadEmbeddedQianyu(sampleQianyu(qyLanding&&profile===qyDemoShop));
};
$('qyViewTide').onclick=()=>$('qyTideCard').scrollIntoView({block:'start',behavior:'smooth'});
$('qyUseForSite').onclick=()=>{
 if(!qyHasScoringData())return;
 $('goal').value='qianyu';go('site')
};
function loadEmbeddedQianyu(raw){
 try{
  const data=normalizeQianyu(raw);
  mergeQianyu({meta:data.meta||{sources:['内置示范']},...data});
  if(qianyuStore?.poiGrid?.rows?.length||qianyuStore?.hotspots?.length)qyLayerState.heat='competitor';
  if(qianyuStore?.tide?.zones?.length)qyLayerState.tide=true;
  render();
  return true
 }catch(err){
  const msg='千舆数据加载失败：'+(err?.message||'未知错误');
  if($('qianyuStatus'))$('qianyuStatus').textContent=msg;
  if($('siteQianyuStatus'))$('siteQianyuStatus').textContent=msg;
  console.error(msg,err);
  return false
 }
}
window.pulianLoadEmbeddedQianyu=loadEmbeddedQianyu;
window.addEventListener('pulian-embedded-qianyu',e=>loadEmbeddedQianyu(e.detail));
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
  const resp=await fetch(mapURL('/maps/'+service),{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify(params),credentials:'omit',signal:AbortSignal.timeout(42000)});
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
// BEGIN CORRIDOR ENGINE
function corridorEngine(){
 const CATEGORY_NAMES={fresh:'生鲜批仓',cold:'冻品冷链仓',pack:'包材耗材商',factory:'源头工厂'};
 function metres(a,b){
  const dxm=111320*Math.cos((a[1]+b[1])*Math.PI/360);
  return Math.hypot((a[0]-b[0])*dxm,(a[1]-b[1])*111200)
 }
 function fenText(fen){
  const sign=fen<0?'-':'';
  const v=(Math.abs(fen)/100).toFixed(2).replace(/\.00$/,'');
  return sign+'¥'+v
 }
 function clockMin(mins){
  const m=((Math.round(mins)%1440)+1440)%1440;
  return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')
 }
 function probeSupply({center,radiusKm,categories,records,demandQty,failedCategories=[],sku}){
  const wanted=new Set(categories||[]);
  const failed=[...new Set(failedCategories)].filter(c=>wanted.has(c));
  const succeeded=[...wanted].filter(c=>!failed.includes(c));
  if(!succeeded.length){
   return {
    status:'failed',radiusKm,succeeded,failed,
    leads:[],deliverable:[],quotable:[],outOfRadius:[],
    distinctEnterprises:0,quotablePending:false,
    message:'暂时无法查询，请稍后重试（不将失败结果伪装为零供应）。'
   }
  }
  const limitM=radiusKm*1000;
  const dedup=new Map();
  const outMap=new Map();
  for(const raw of records||[]){
   const cats=(raw.categories||[]).filter(c=>succeeded.includes(c));
   if(!cats.length)continue;
   const exactM=Number.isFinite(raw.exactM)?raw.exactM:metres(center,raw.p);
   const key=raw.poiId||raw.id||('n:'+String(raw.name||'').trim().toLowerCase()+'|'+String(raw.address||'').trim());
   const inRange=exactM<=limitM;
   const bucket=inRange?dedup:outMap;
   const prev=bucket.get(key);
   if(prev){
    for(const c of cats)if(!prev.categories.includes(c))prev.categories.push(c);
    prev.exactM=Math.min(prev.exactM,exactM);
    prev.metres=Math.round(prev.exactM);
    prev.verifiedDelivery=prev.verifiedDelivery||!!raw.verifiedDelivery;
    prev.fenceCovers=prev.fenceCovers||!!raw.fenceCovers;
    prev.waveValid=prev.waveValid||!!raw.waveValid;
    prev.roadReachable=prev.roadReachable||!!raw.roadReachable;
    if(raw.skus)prev.skus=[...new Set([...(prev.skus||[]),...raw.skus])];
    if(Number.isFinite(raw.stock))prev.stock=Math.max(prev.stock||0,raw.stock);
    prev.quoteValid=prev.quoteValid||!!raw.quoteValid;
   }else{
    bucket.set(key,{
     ...raw,key,exactM,metres:Math.round(exactM),categories:[...cats],
     skus:raw.skus?raw.skus.slice():[]
    })
   }
  }
  const leads=[...dedup.values()].sort((a,b)=>a.exactM-b.exactM);
  const isDeliverable=x=>!!(x.verifiedDelivery&&x.fenceCovers&&x.waveValid&&x.roadReachable);
  const deliverable=leads.filter(isDeliverable);
  const needQty=Number(demandQty);
  const quotablePending=!(Number.isFinite(needQty)&&needQty>0);
  const quotable=quotablePending?[]:deliverable.filter(x=>{
   const skuOk=!sku||!x.skus.length||x.skus.includes(sku);
   return skuOk&&x.quoteValid&&(x.stock||0)>=needQty
  });
  const outOfRadius=[...outMap.values()].filter(isDeliverable).sort((a,b)=>a.exactM-b.exactM);
  const enterprises=new Set(deliverable.map(x=>x.enterprise||x.name));
  const status=failed.length?'partial':leads.length?'ok':'empty';
  const failedText=failed.map(c=>CATEGORY_NAMES[c]||c).join('、');
  const message=status==='partial'
   ?('已检出至少 '+leads.length+' 个地点，'+failedText+'待重试。')
   :status==='empty'
   ?(radiusKm+' 公里内已成功查询，当前条件下检出 0 个匹配地点。')
   :(radiusKm+' 公里内检出 '+leads.length+' 个地点，'+deliverable.length+' 个确认可送，'+(quotablePending?'填写数量后核价':quotable.length+' 个可报本单')+(enterprises.size&&enterprises.size<deliverable.length?'（涉及 '+enterprises.size+' 家企业）':'')+'。');
  return {
   status,radiusKm,succeeded,failed,leads,deliverable,quotable,outOfRadius,
   distinctEnterprises:enterprises.size,quotablePending,message
  }
 }
 function evaluateDetour(candidate,rules={}){
  const maxKm=rules.maxDetourKm??3;
  const maxMin=rules.maxDetourMin??12;
  if(!candidate.authorized){
   return {decision:'rejected',label:'未授权线索',reason:'仅为地图线索，未主动提交或授权参团，不计入锁价量。'}
  }
  if(rules.sku&&candidate.sku&&candidate.sku!==rules.sku){
   return {decision:'rejected',label:'商品不同',reason:'采购商品不同，不能合并计入同一阶梯。'}
  }
  if(rules.packSpec&&candidate.packSpec&&candidate.packSpec!==rules.packSpec){
   return {decision:'rejected',label:'箱规不兼容',reason:'同品不同箱规（'+candidate.packSpec+' ≠ '+rules.packSpec+'），须分团或逐店同意替代。'}
  }
  if(rules.tempZone&&candidate.tempZone&&candidate.tempZone!==rules.tempZone){
   return {decision:'rejected',label:'温区冲突',reason:'温区要求不兼容，单车单温区不可混装。'}
  }
  if(candidate.prohibited){
   return {decision:'rejected',label:'禁送或限行',reason:candidate.prohibitedReason||'位于供应商禁送区或货车限行路段。'}
  }
  const extraMin=Math.round((candidate.detourDriveMin||0)+(candidate.unloadMin||0)+(candidate.waitMin||0));
  if((candidate.detourKm||0)>maxKm||extraMin>maxMin||candidate.causesLate){
   return {
    decision:'waitlist',label:'候补，等待下一班',
    reason:'绕行增加 '+(candidate.detourKm||0).toFixed(1)+' 公里、'+extraMin+' 分钟'+(candidate.causesLate?'，且会导致后续门店超时':'，超过顺路阈值（≤'+maxKm+' km / ≤'+maxMin+' 分钟）')+'。'
   }
  }
  return {
   decision:'joinable',label:'同路可加入',
   reason:'沿干道增加 '+(candidate.detourKm||0).toFixed(1)+' 公里、'+extraMin+' 分钟，全团仍可准时卸完。'
  }
 }
 function calcBill(corridor,quote){
  const active=(corridor.members||[]).filter(m=>m.active&&m.authorized!==false&&Number(m.qty)>0);
  const storeCount=active.length;
  const totalQty=active.reduce((s,m)=>s+Math.round(Number(m.qty)),0);
  const minStores=quote.minStores||1,minQty=quote.minQty||1;
  const reachedMin=storeCount>=minStores&&totalQty>=minQty;
  const tiers=[...(quote.tiers||[])].sort((a,b)=>a.minQty-b.minQty);
  let activeTier=tiers[0]||{minQty:0,unitFen:0};
  for(const t of tiers)if(totalQty>=t.minQty)activeTier=t;
  const nextTier=tiers.find(t=>t.minQty>totalQty)||null;
  const unitFen=activeTier.unitFen;
  const feeFen=Math.max(0,Math.round(quote.truckFeeFen||0));
  const splitMode=corridor.splitMode==='qty'?'qty':'equal';
  const denom=splitMode==='qty'?Math.max(1,totalQty):Math.max(1,storeCount);
  const prelim=active.map(m=>{
   const qty=Math.round(Number(m.qty));
   const weight=splitMode==='qty'?qty:1;
   const numVal=feeFen*weight;
   return {m,qty,floor:Math.floor(numVal/denom),rem:numVal%denom}
  });
  const remainderFen=feeFen-prelim.reduce((s,x)=>s+x.floor,0);
  const rankForRem=[...prelim].sort((a,b)=>b.rem-a.rem||String(a.m.id).localeCompare(String(b.m.id)));
  const bonusIds=new Set(rankForRem.slice(0,remainderFen).map(x=>x.m.id));
  const rows=prelim.map(({m,qty,floor})=>{
   const freightFen=reachedMin?(floor+(bonusIds.has(m.id)?1:0)):0;
   const extraFen=Math.max(0,Math.round(m.extraFeeFen||0));
   const goodsFen=qty*unitFen;
   const totalFen=goodsFen+freightFen+extraFen;
   const perBoxFen=qty>0?Math.round(totalFen/qty):0;
   const hasBaseline=m.baselineFen!==null&&m.baselineFen!==undefined&&Number.isFinite(m.baselineFen);
   const baselineFen=hasBaseline?Math.round(m.baselineFen):null;
   const savingFen=hasBaseline?baselineFen-totalFen:null;
   const savingPct=hasBaseline&&baselineFen>0?((savingFen/baselineFen)*100):null;
   const capFen=m.capFen!==null&&m.capFen!==undefined&&Number.isFinite(m.capFen)?Math.round(m.capFen):null;
   const overCap=reachedMin&&capFen!==null&&totalFen>capFen;
   const moreExpensive=reachedMin&&hasBaseline&&totalFen>baselineFen;
   return {
    id:m.id,name:m.name,mine:!!m.mine,qty,unitFen,goodsFen,freightFen,extraFen,totalFen,perBoxFen,
    baselineFen,savingFen,savingPct,capFen,overCap,moreExpensive,
    gotBonusCent:reachedMin&&bonusIds.has(m.id)
   }
  });
  const goodsTotalFen=rows.reduce((s,r)=>s+r.goodsFen,0);
  const freightSumFen=rows.reduce((s,r)=>s+r.freightFen,0);
  const extraSumFen=rows.reduce((s,r)=>s+r.extraFen,0);
  const groupTotalFen=goodsTotalFen+freightSumFen+extraSumFen;
  const comparable=rows.filter(r=>r.baselineFen!==null);
  const soloComparableFen=comparable.reduce((s,r)=>s+r.baselineFen,0);
  const groupComparableFen=comparable.reduce((s,r)=>s+r.totalFen,0);
  const groupSavingFen=comparable.length?soloComparableFen-groupComparableFen:null;
  const groupSavingPct=comparable.length&&soloComparableFen>0?(groupSavingFen/soloComparableFen*100):null;
  const mine=rows.find(r=>r.mine)||rows[0]||null;
  const anyOverCap=rows.some(r=>r.overCap);
  const anyMoreExpensive=rows.some(r=>r.moreExpensive);
  return {
   reachedMin,storeCount,totalQty,minStores,minQty,
   needStores:Math.max(0,minStores-storeCount),needQty:Math.max(0,minQty-totalQty),
   unitFen,activeTier,nextTier,splitMode,feeFen,remainderFen,
   freightBalanced:!reachedMin||freightSumFen===feeFen,
   goodsTotalFen,freightSumFen,extraSumFen,groupTotalFen,
   groupSavingFen,groupSavingPct,
   rows,mine,anyOverCap,anyMoreExpensive
  }
 }
 function replaySchedule(stops,options={}){
  const departMin=options.departMin??420;
  const defaultUnload=options.unloadMin??4;
  const active=(stops||[]).filter(s=>s.active);
  let cursor=departMin,driveKm=0,driveMin=0,waitMin=0,unloadTotal=0;
  let minSlack=Infinity,tightestId=null;
  const timeline=[];
  let extraApplied=false;
  for(let i=0;i<active.length;i++){
   const st=active[i];
   let legKm=st.legKm||0,legMin=st.legMin||0;
   if(extraApplied&&options.delayMin){
    legMin+=options.delayMin;
    extraApplied=false
   }
   if(options.delayAfterId&&st.id===options.delayAfterId)extraApplied=true;
   const arrive=cursor+legMin;
   const startUnload=Math.max(arrive,st.winStart??arrive);
   const wait=Math.max(0,startUnload-arrive);
   const unload=st.unloadMin??defaultUnload;
   const finish=startUnload+unload;
   const slack=Number.isFinite(st.winEnd)?st.winEnd-finish:Infinity;
   const late=Number.isFinite(st.winEnd)&&finish>st.winEnd;
   driveKm+=legKm;driveMin+=legMin;waitMin+=wait;unloadTotal+=unload;
   if(slack<minSlack){minSlack=slack;tightestId=st.id}
   timeline.push({
    id:st.id,name:st.name,mine:!!st.mine,qty:st.qty,
    legKm,legMin,winStart:st.winStart,winEnd:st.winEnd,
    arrive,wait,unload,finish,slack,late
   });
   cursor=finish
  }
  const deliveryFinishMin=cursor;
  const deliveryElapsedMin=deliveryFinishMin-departMin;
  const includeReturn=!!options.includeReturn&&active.length>0;
  const returnLeg=includeReturn?(options.returnLeg||{km:6.8,min:19}):null;
  const returnFinishMin=returnLeg?deliveryFinishMin+returnLeg.min:deliveryFinishMin;
  const roundTripKm=+(driveKm+(returnLeg?returnLeg.km:0)).toFixed(1);
  const roundTripMin=returnFinishMin-departMin;
  const issues=[];
  const lateStops=timeline.filter(t=>t.late);
  if(lateStops.length)issues.push({code:'LATE_WINDOW',text:lateStops.map(s=>s.id+' 店预计 '+clockMin(s.finish)+' 卸完，超过关窗 '+clockMin(s.winEnd)+'（晚 '+Math.abs(s.slack)+' 分钟）').join('；')});
  if(options.maxTransitMin&&deliveryElapsedMin>options.maxTransitMin){
   issues.push({code:'MAX_TRANSIT',text:'在途时长 '+deliveryElapsedMin+' 分钟，超出温区最长在途限制 '+options.maxTransitMin+' 分钟。'})
  }
  const truck=options.truckSpec;
  const totalBoxes=active.reduce((s,x)=>s+(x.qty||0),0);
  const totalKg=+(totalBoxes*(options.boxKg||12.6)).toFixed(1);
  const totalM3=+(totalBoxes*(options.boxM3||0.018)).toFixed(3);
  if(truck){
   if(truck.payloadKg&&totalKg>truck.payloadKg)issues.push({code:'OVERWEIGHT',text:'整车货重 '+totalKg+' kg 超过车型核定载重 '+truck.payloadKg+' kg，建议拆团或换车。'});
   if(truck.volumeM3&&totalM3>truck.volumeM3)issues.push({code:'OVERVOLUME',text:'整车体积 '+totalM3+' m³ 超过可用容积 '+truck.volumeM3+' m³，建议拆团。'});
   if(options.tempZone&&truck.tempZone&&options.tempZone!==truck.tempZone)issues.push({code:'TEMP_MISMATCH',text:'商品温区（'+options.tempZone+'）与车辆温区（'+truck.tempZone+'）不兼容。'});
   if(options.missedStops)issues.push({code:'MISSED_STOP',text:'排线结果存在漏站或分车，当前方案禁止锁定。'});
  }
  const truckVerified=!!truck?.truckVerified;
  return {
   ok:issues.length===0,
   liveDispatchAllowed:issues.length===0&&truckVerified,
   truckVerified,
   departMin,deliveryFinishMin,deliveryElapsedMin,
   driveKm:+driveKm.toFixed(1),driveMin,waitMin,unloadTotal,
   minSlack:Number.isFinite(minSlack)?minSlack:null,tightestId,
   includeReturn,returnLeg,returnFinishMin,roundTripKm,roundTripMin,
   totalKg,totalM3,timeline,issues
  }
 }
 function calcStreetScore(checks){
  const weights=[['unload',35,'卸货可达'],['access',25,'通行阻隔'],['signage',20,'招牌可见性'],['walk',20,'步行入口便利']];
  const factor={pass:1,limited:0.5,blocked:0};
  let verified=0,sum=0;
  const details=[];
  for(const [key,max,title] of weights){
   const item=checks?.[key]||{state:'pending'};
   const ok=Object.hasOwn(factor,item.state);
   const pts=ok?max*factor[item.state]:null;
   if(ok){verified++;sum+=pts}
   details.push({key,title,max,state:item.state||'pending',pts,evidence:item.evidence||'待现场补充',date:item.date||'—',hours:item.hours||'全天'})
  }
  const veto=checks?.unload?.state==='blocked'||checks?.access?.state==='blocked';
  const complete=verified===weights.length;
  return {
   complete,verified,total:weights.length,
   score:complete?sum:null,
   veto,
   headline:veto?'本车型不可送（硬性阻隔，分数不能抵消）':complete?(sum+' / 100 分'):('待核验 '+verified+'/'+weights.length),
   details
  }
 }
 function createLedger(initialStock={}){
  const stock=new Map(Object.entries(initialStock).map(([k,v])=>[k,Number(v)]));
  const holds=new Map();
  const seenKeys=new Map();
  function available(warehouseId,excludeCorridorId=''){
   const total=stock.get(warehouseId)||0;
   let held=0;
   for(const [cid,rec] of holds.entries()){
    if(cid!==excludeCorridorId&&rec.warehouseId===warehouseId)held+=rec.qty
   }
   return Math.max(0,total-held)
  }
  function reserve({warehouseId,corridorId,version,qty,idempotencyKey,expiresAt,now=Date.now()}){
   if(idempotencyKey&&seenKeys.has(idempotencyKey))return seenKeys.get(idempotencyKey);
   let result;
   if(expiresAt&&now>=expiresAt){
    result={ok:false,code:'QUOTE_EXPIRED',message:'报价已过期，无法锁团，请重新询价。',available:available(warehouseId)}
   }else{
    const free=available(warehouseId,corridorId);
    if(qty>free){
     result={ok:false,code:'OUT_OF_STOCK',message:'仓库可用库存不足（仅余 '+free+' 箱，本团需 '+qty+' 箱），已防超卖并退回待报价。',available:free}
    }else{
     holds.set(corridorId,{warehouseId,qty,version,expiresAt,at:now});
     result={ok:true,code:'RESERVED',message:'已原子预留 '+qty+' 箱（版本 v'+version+'），仓库剩余 '+available(warehouseId)+' 箱。',available:available(warehouseId)}
    }
   }
   if(idempotencyKey)seenKeys.set(idempotencyKey,result);
   return result
  }
  function release({corridorId,idempotencyKey}){
   if(idempotencyKey&&seenKeys.has(idempotencyKey))return seenKeys.get(idempotencyKey);
   const prev=holds.get(corridorId);
   let result;
   if(!prev){
    result={ok:true,released:0,message:'该团无未释放预留（幂等保护，未重复回补库存）。'}
   }else{
    holds.delete(corridorId);
    result={ok:true,released:prev.qty,warehouseId:prev.warehouseId,available:available(prev.warehouseId),message:'已释放 '+prev.qty+' 箱预留库存，仓库当前可用 '+available(prev.warehouseId)+' 箱。'}
   }
   if(idempotencyKey)seenKeys.set(idempotencyKey,result);
   return result
  }
  return {available,reserve,release,holds:()=>[...holds.entries()],setStock:(w,q)=>stock.set(w,q)}
 }
 function zoomTier(zoom,prev='district'){
  if(prev==='city')return zoom>=12.3?(zoom>=16.3?'street':'district'):'city';
  if(prev==='street')return zoom<15.7?(zoom<11.7?'city':'district'):'street';
  if(zoom<11.7)return 'city';
  if(zoom>=16.3)return 'street';
  return 'district'
 }
 return {CATEGORY_NAMES,metres,fenText,clockMin,probeSupply,evaluateDetour,calcBill,replaySchedule,calcStreetScore,createLedger,zoomTier}
}
// END CORRIDOR ENGINE

function createCorridorWorkbench(){
 const ce=corridorEngine();
 const stageDefs=[
  ['recruiting','招募中'],['quoting','待报价'],['confirming','待全员确认'],
  ['locked','已锁团'],['delivering','配送中'],['completed','已完成']
 ];
 const skuToCategories={
  milk:['cold','factory','fresh'],
  cup:['pack','factory'],
  fresh:['fresh','cold'],
  frozen:['cold','factory']
 };
 const skuLabels={
  milk:'冷藏牛奶 · 1L×12盒/箱',
  cup:'标准杯具 · 500ml×1000个/箱',
  fresh:'生鲜果蔬 · 批仓直配',
  frozen:'冻品冷链 · -18°C 配送'
 };
 // Curated baseline supply records around Tianhe (used offline/demo and merged with live AMap POI 2.0 on local server)
 const verifiedDepots=[
  {id:'wh-th-cold',poiId:'WH_TH_COLD',name:'天河冷链批仓 A',enterprise:'粤鲜冷链配送',p:[113.2988,23.1422],address:'天河区燕岭路 120 号冷库 B 区',categories:['cold','fresh'],verifiedDelivery:true,fenceCovers:true,waveValid:true,roadReachable:true,skus:['milk','fresh','frozen'],stock:30,quoteValid:true,basis:'已核验冷藏出货口 · 覆盖天河商圈 · 07:00 早班车'},
  {id:'wh-zj-milk',poiId:'WH_ZJ_MILK',name:'珠江乳品直发仓 B',enterprise:'珠江乳业供应链',p:[113.3465,23.1245],address:'天河区员村西街 28 号乳品中转仓',categories:['cold','factory'],verifiedDelivery:true,fenceCovers:true,waveValid:true,roadReachable:true,skus:['milk'],stock:48,quoteValid:true,basis:'厂方直发冷链车 · 06:50 发车 · 支持 1L×12盒标准箱'},
  {id:'wh-sp-cold',poiId:'WH_SP_COLD',name:'华南乳饮冷配仓 C',enterprise:'粤鲜冷链配送',p:[113.3145,23.1538],address:'天河区林和东路 210 号冷配站',categories:['cold'],verifiedDelivery:true,fenceCovers:true,waveValid:true,roadReachable:true,skus:['milk','frozen'],stock:26,quoteValid:true,basis:'同企业第二仓 · 冷藏双温区 · 覆盖 5km 商圈'},
  {id:'wh-th-pack1',poiId:'WH_PACK_1',name:'云杉餐饮包材中心仓',enterprise:'云杉包材',p:[113.3422,23.1388],address:'天河区石牌东路 66 号仓储园',categories:['pack'],verifiedDelivery:true,fenceCovers:true,waveValid:true,roadReachable:true,skus:['cup'],stock:120,quoteValid:true,basis:'500ml PET 杯与杯盖现货 · 午班厢货直配'},
  {id:'wh-th-pack2',poiId:'WH_PACK_2',name:'合盛杯具包装厂直发点',enterprise:'合盛包装',p:[113.3062,23.1492],address:'天河区沙河顶包装物流园 3 栋',categories:['pack','factory'],verifiedDelivery:true,fenceCovers:true,waveValid:true,roadReachable:true,skus:['cup'],stock:80,quoteValid:true,basis:'源头厂直配 · 最低 12 箱起送 · 围栏覆盖天河'},
  {id:'wh-fresh-1',poiId:'WH_FRESH_1',name:'天平架生鲜农批集散仓',enterprise:'天平农配',p:[113.3198,23.1585],address:'天河区兴华路生鲜配送中心',categories:['fresh'],verifiedDelivery:true,fenceCovers:true,waveValid:true,roadReachable:true,skus:['fresh'],stock:60,quoteValid:true,basis:'凌晨农批直采 · 06:30 班车可达天河体育西'},
  {id:'wh-fresh-2',poiId:'WH_FRESH_2',name:'天河东生鲜净菜配送仓',enterprise:'东盛生鲜',p:[113.3512,23.1342],address:'天河区岗顶龙口西冷配点',categories:['fresh','cold'],verifiedDelivery:true,fenceCovers:true,waveValid:true,roadReachable:true,skus:['fresh','milk'],stock:14,quoteValid:false,basis:'已核验可配送 · 本单乳品报价已到期待续约'},
  {id:'wh-cold-4',poiId:'WH_COLD_4',name:'体育东冻品冷库站',enterprise:'海星冷链',p:[113.3328,23.1332],address:'天河区体育东横街冷库 1 号',categories:['cold'],verifiedDelivery:true,fenceCovers:true,waveValid:true,roadReachable:true,skus:['frozen'],stock:40,quoteValid:true,basis:'-18°C 冻品专车 · 仅接冻品不含鲜奶'},
  {id:'wh-fresh-3',poiId:'WH_FRESH_3',name:'猎德果蔬快配中心',enterprise:'穗农快配',p:[113.3364,23.1205],address:'天河区猎德大道物流配货区',categories:['fresh'],verifiedDelivery:true,fenceCovers:true,waveValid:true,roadReachable:true,skus:['fresh'],stock:55,quoteValid:true,basis:'覆盖珠江新城至体育西 · 班次有效'},
  {id:'wh-fact-2',poiId:'WH_FACT_2',name:'粤东乳品中转前置仓',enterprise:'粤东乳品',p:[113.3392,23.1495],address:'天河区五山路食品中转仓',categories:['factory','cold'],verifiedDelivery:true,fenceCovers:true,waveValid:true,roadReachable:true,skus:['milk'],stock:12,quoteValid:false,basis:'已核验可送 · 当前可供量 12 箱低于整团起订'},
  {id:'wh-out-1',poiId:'WH_OUT_1',name:'黄埔港冷链总仓（圈外）',enterprise:'港湾冷链',p:[113.4185,23.1120],address:'黄埔区港前路冷链物流园 8 栋',categories:['cold','factory'],verifiedDelivery:true,fenceCovers:true,waveValid:true,roadReachable:true,skus:['milk','frozen'],stock:200,quoteValid:true,basis:'距门店超 5km，但服务围栏覆盖天河全区（圈外补充）'},
  {id:'wh-out-2',poiId:'WH_OUT_2',name:'白云食品包材大仓（圈外）',enterprise:'白云包材',p:[113.2680,23.2140],address:'白云区太和物流港 B6 仓',categories:['pack','factory'],verifiedDelivery:true,fenceCovers:true,waveValid:true,roadReachable:true,skus:['cup'],stock:300,quoteValid:true,basis:'距门店超 5km，次日班车覆盖天河（圈外补充）'}
 ];
 function buildSyntheticLeads(center){
  // Deterministic nearby POI leads around the reference center to demonstrate 3/5/10/15km exact boundaries & dedup
  const ringSpecs=[
   ['冷链批发行',0.8,35,'cold'],['鲜奶经销档口',1.2,80,'cold'],['咖啡包材商行',1.5,140,'pack'],
   ['生鲜配送站',1.9,205,'fresh'],['食品加工中转点',2.1,260,'factory'],['冷冻水产批发',2.4,315,'cold'],
   ['一次性杯具档口',2.7,55,'pack'],['农副产品批零',2.9,115,'fresh'],['乳品经销商',3.2,175,'cold'],
   ['餐饮耗材批仓',3.5,230,'pack'],['生鲜蔬果集散',3.8,295,'fresh'],['冻品商贸部',4.1,20,'cold'],
   ['包装制品经销',4.3,95,'pack'],['食品厂办事处',4.5,165,'factory'],['鲜奶冷库点',4.7,245,'cold'],
   ['综合生鲜批零',4.9,330,'fresh'],['边界测试仓(4999m)',4.999,15,'cold'],['边界测试仓(5000m)',5.0,60,'cold'],
   ['边界外测试点(5001m)',5.001,105,'cold'],['芳村冷链分拨',6.4,210,'cold'],['海珠包材市场',7.1,160,'pack'],
   ['白云生鲜农批',8.6,340,'fresh'],['番禺食品加工厂',11.8,185,'factory'],['黄埔冻品冷库',13.4,95,'cold']
  ];
  const base=[];
  for(let i=0;i<ringSpecs.length;i++){
   const [title,kmDist,deg,cat]=ringSpecs[i];
   const rad=deg*Math.PI/180;
   const dLat=(kmDist*Math.sin(rad))/111.2;
   const dLng=(kmDist*Math.cos(rad))/(111.32*Math.cos(center[1]*Math.PI/180));
   base.push({
    id:'lead-'+i,poiId:'POI_LEAD_'+i,name:'天河'+title,p:[+(center[0]+dLng).toFixed(6),+(center[1]+dLat).toFixed(6)],
    exactM:Math.round(kmDist*1000),address:'地图经营线索 · 距收货口约 '+Math.round(kmDist*1000)+' 米',
    categories:i%5===0?[cat,'fresh']:[cat],
    verifiedDelivery:false,fenceCovers:false,waveValid:false,roadReachable:false,
    basis:'地图公开线索（仅有门头或电话，出货能力与围栏待补证）',source:'演示底库线索'
   })
  }
  return base
 }
 function makeInitialCorridors(){
  return [
   {
    id:'C01',code:'#C01',tone:'#00715c',
    name:'天河早班冷链走廊 · 冷藏牛奶',
    sku:'milk',skuName:'冷藏纯牛奶（1L × 12盒/箱）',packSpec:'1L×12盒/箱',tempZone:'冷藏 2–6°C',
    boxKg:12.6,boxM3:0.018,maxTransitMin:120,
    cutoffText:'明早 06:30 截单 · 07:00 批仓发车',
    depot:{id:'DEPOT',name:'天河冷链批仓 A',p:[113.301,23.140],xy:[50,167]},
    splitMode:'equal',
    status:'recruiting',version:1,
    confirmations:{},
    overCapAccepted:false,
    moreExpensiveAccepted:false,
    versionReason:'',
    activeQuoteId:'Q1',
    quotes:[
     {
      id:'Q1',warehouseId:'wh-th-cold',supplier:'天河冷链批仓 A',truckLabel:'4.2m 冷藏厢车 · 单温区',
      minStores:6,minQty:18,stock:30,truckFeeFen:12000,includesStopFee:true,includesColdFee:true,taxIncluded:true,
      validUntil:Date.now()+4*3600000,departMin:420,
      tiers:[{minQty:18,unitFen:7800},{minQty:24,unitFen:7200}],
      truckSpec:{payloadKg:1200,volumeM3:4.2,tempZone:'冷藏 2–6°C',truckVerified:false},
      returnLeg:{km:6.8,min:19}
     },
     {
      id:'Q2',warehouseId:'wh-zj-milk',supplier:'珠江乳品直发仓 B',truckLabel:'依维柯冷链车 · 厂方直发',
      minStores:5,minQty:15,stock:48,truckFeeFen:14500,includesStopFee:true,includesColdFee:true,taxIncluded:true,
      validUntil:Date.now()+5*3600000,departMin:410,
      tiers:[{minQty:15,unitFen:7900},{minQty:20,unitFen:7400}],
      truckSpec:{payloadKg:1500,volumeM3:5.2,tempZone:'冷藏 2–6°C',truckVerified:false},
      returnLeg:{km:7.4,min:21}
     }
    ],
    members:[
     {id:'A',name:'A 店 · 燕塘晨咖',qty:3,active:true,authorized:true,mine:false,p:[113.310,23.141],xy:[135,167],legKm:3.2,legMin:10,winStart:430,winEnd:450,unloadMin:4,baselineFen:27600,capFen:26500,extraFeeFen:0},
     {id:'B',name:'B 店 · 林和西角',qty:3,active:true,authorized:true,mine:false,p:[113.318,23.140],xy:[221,167],legKm:1.1,legMin:4,winStart:435,winEnd:455,unloadMin:4,baselineFen:27600,capFen:26500,extraFeeFen:0},
     {id:'C',name:'C 店 · 体育中心北',qty:3,active:true,authorized:true,mine:false,p:[113.323,23.136],xy:[280,117],legKm:0.9,legMin:3,winStart:450,winEnd:465,unloadMin:4,baselineFen:27600,capFen:26500,extraFeeFen:0},
     {id:'D',name:'D 店 · 体育西咖啡馆',qty:3,active:true,authorized:true,mine:true,p:[113.328,23.135],xy:[375,117],legKm:1.2,legMin:5,winStart:450,winEnd:475,unloadMin:4,baselineFen:27600,capFen:24000,extraFeeFen:0},
     {id:'E',name:'E 店 · 石牌西手冲',qty:3,active:true,authorized:true,mine:false,p:[113.334,23.133],xy:[445,150],legKm:0.8,legMin:3,winStart:465,winEnd:480,unloadMin:4,baselineFen:27600,capFen:26500,extraFeeFen:0},
     {id:'F',name:'F 店 · 石牌桥白领咖',qty:3,active:true,authorized:true,mine:false,p:[113.340,23.132],xy:[540,150],legKm:1.4,legMin:5,winStart:470,winEnd:495,unloadMin:4,baselineFen:27600,capFen:26500,extraFeeFen:0},
     {id:'G',name:'G 店 · 岗顶烘焙咖',qty:3,active:true,authorized:true,mine:false,p:[113.347,23.134],xy:[617,116],legKm:0.7,legMin:3,winStart:480,winEnd:495,unloadMin:4,baselineFen:27600,capFen:26500,extraFeeFen:0},
     {id:'H',name:'H 店 · 华师南门咖啡',qty:3,active:true,authorized:true,mine:false,p:[113.354,23.135],xy:[729,116],legKm:1.1,legMin:4,winStart:480,winEnd:500,unloadMin:4,baselineFen:27600,capFen:26500,extraFeeFen:0}
    ],
    candidates:[
     {id:'X',name:'甲店（隔河候补 X）',lineKm:0.4,detourKm:4.8,detourDriveMin:14,unloadMin:4,waitMin:0,authorized:true,sku:'milk',packSpec:'1L×12盒/箱',tempZone:'冷藏 2–6°C',causesLate:true,p:[113.328,23.149],xy:[380,29]},
     {id:'Y',name:'乙店（沿干道测试店）',lineKm:1.2,detourKm:1.6,detourDriveMin:3,unloadMin:4,waitMin:0,authorized:true,sku:'milk',packSpec:'1L×12盒/箱',tempZone:'冷藏 2–6°C',causesLate:false,p:[113.337,23.131]},
     {id:'M',name:'丙店（同品不同箱规）',lineKm:0.7,detourKm:1.1,detourDriveMin:3,unloadMin:4,waitMin:0,authorized:true,sku:'milk',packSpec:'1L×6盒/箱',tempZone:'冷藏 2–6°C',causesLate:false},
     {id:'U',name:'丁店（未授权地图 POI）',lineKm:0.5,detourKm:0.9,detourDriveMin:2,unloadMin:4,waitMin:0,authorized:false,sku:'milk',packSpec:'1L×12盒/箱',tempZone:'冷藏 2–6°C',causesLate:false}
    ],
    receipt:null
   },
   {
    id:'C02',code:'#C02',tone:'#c04400',
    name:'石牌桥午班包材走廊 · 500ml 标准杯具',
    sku:'cup',skuName:'500ml PET 冷饮杯 + 平盖（1000套/箱）',packSpec:'500ml×1000套/箱',tempZone:'常温防压',
    boxKg:9.5,boxM3:0.095,maxTransitMin:180,
    cutoffText:'今日 13:30 截单 · 14:00 批仓发车',
    depot:{id:'DEPOT',name:'云杉餐饮包材中心仓',p:[113.342,23.139],xy:[50,167]},
    splitMode:'equal',
    status:'recruiting',version:1,
    confirmations:{},
    overCapAccepted:false,
    moreExpensiveAccepted:false,
    versionReason:'',
    activeQuoteId:'Q3',
    quotes:[
     {
      id:'Q3',warehouseId:'wh-th-pack1',supplier:'云杉餐饮包材中心仓',truckLabel:'中面厢货 · 常温防压',
      minStores:4,minQty:12,stock:120,truckFeeFen:8000,includesStopFee:true,includesColdFee:false,taxIncluded:true,
      validUntil:Date.now()+6*3600000,departMin:840,
      tiers:[{minQty:12,unitFen:11800},{minQty:18,unitFen:10800}],
      truckSpec:{payloadKg:1000,volumeM3:4.5,tempZone:'常温防压',truckVerified:false},
      returnLeg:{km:5.2,min:15}
     },
     {
      id:'Q4',warehouseId:'wh-th-pack2',supplier:'合盛杯具包装厂直发点',truckLabel:'金杯厢货 · 源头厂直配',
      minStores:4,minQty:12,stock:80,truckFeeFen:9600,includesStopFee:true,includesColdFee:false,taxIncluded:true,
      validUntil:Date.now()+6*3600000,departMin:840,
      tiers:[{minQty:12,unitFen:11400},{minQty:20,unitFen:10500}],
      truckSpec:{payloadKg:1100,volumeM3:4.8,tempZone:'常温防压',truckVerified:false},
      returnLeg:{km:6.1,min:18}
     }
    ],
    members:[
     {id:'A',name:'A 店 · 岗顶茶饮',qty:3,active:true,authorized:true,mine:false,p:[113.347,23.134],xy:[135,167],legKm:1.8,legMin:6,winStart:845,winEnd:875,unloadMin:4,baselineFen:40500,capFen:39000,extraFeeFen:0},
     {id:'B',name:'B 店 · 石牌东鲜茶',qty:3,active:true,authorized:true,mine:false,p:[113.340,23.133],xy:[221,167],legKm:1.0,legMin:4,winStart:850,winEnd:885,unloadMin:4,baselineFen:40500,capFen:39000,extraFeeFen:0},
     {id:'C',name:'C 店 · 体育东茶室',qty:3,active:true,authorized:true,mine:false,p:[113.333,23.134],xy:[280,117],legKm:1.1,legMin:4,winStart:860,winEnd:895,unloadMin:4,baselineFen:40500,capFen:39000,extraFeeFen:0},
     {id:'D',name:'D 店 · 体育西咖啡馆',qty:3,active:true,authorized:true,mine:true,p:[113.328,23.135],xy:[375,117],legKm:0.9,legMin:4,winStart:865,winEnd:905,unloadMin:4,baselineFen:40500,capFen:38000,extraFeeFen:0},
     {id:'E',name:'E 店 · 天河南饮品',qty:3,active:true,authorized:true,mine:false,p:[113.324,23.131],xy:[445,150],legKm:0.8,legMin:3,winStart:875,winEnd:915,unloadMin:4,baselineFen:40500,capFen:39000,extraFeeFen:0},
     {id:'F',name:'F 店 · 珠江新城咖啡吧',qty:3,active:true,authorized:true,mine:false,p:[113.321,23.122],xy:[540,150],legKm:1.5,legMin:6,winStart:885,winEnd:930,unloadMin:4,baselineFen:40500,capFen:39000,extraFeeFen:0}
    ],
    candidates:[
     {id:'X',name:'隔江候补店 K',lineKm:0.6,detourKm:5.1,detourDriveMin:16,unloadMin:4,waitMin:0,authorized:true,sku:'cup',packSpec:'500ml×1000套/箱',tempZone:'常温防压',causesLate:true,p:[113.321,23.108],xy:[380,29]},
     {id:'Y',name:'沿线体育西茶吧',lineKm:0.9,detourKm:1.2,detourDriveMin:4,unloadMin:4,waitMin:0,authorized:true,sku:'cup',packSpec:'500ml×1000套/箱',tempZone:'常温防压',causesLate:false}
    ],
    receipt:null
   }
  ]
 }
 const state={
  poolMode:'corridor',
  store:{name:'D 店 · 体育西咖啡馆',address:'天河体育西路 88 号',entrance:'后街 2 号卸货入口（限高 2.8m）',p:[113.328,23.135],needsEntrance:false,source:'演示门店'},
  probeSku:'milk',
  probeRadiusKm:5,
  probeSeq:0,
  probeFaultMode:'none',
  probeResult:null,
  probeAt:null,
  corridors:makeInitialCorridors(),
  activeCorridorId:'C01',
  zoomTier:'district',
  viewKm:3,
  mapEngine:'svg',
  subTab:'schedule',
  includeReturn:false,
  delayTest:false,
  selectedNodeId:'D',
  streetChecks:{
   unload:{state:'pass',evidence:'后街临停卸货位可停 15 分钟',date:'2026-12-24',hours:'06:30–10:30'},
   access:{state:'pass',evidence:'主路无早高峰货车禁行标志',date:'2026-12-24',hours:'06:00–09:00'},
   signage:{state:'limited',evidence:'行道树轻度遮挡西侧视线',date:'2026-12-24',hours:'全天'},
   walk:{state:'pass',evidence:'距体育西路地铁口步行 180 米',date:'2026-12-24',hours:'全天'}
  },
  ledger:ce.createLedger({'wh-th-cold':30,'wh-zj-milk':48,'wh-th-pack1':120,'wh-th-pack2':80})
 };
 let cMap=null,cOverlays=[],cMapPending=false,cMapErr='';
 const activeCorridor=()=>state.corridors.find(c=>c.id===state.activeCorridorId)||state.corridors[0];
 const activeQuote=c=>c.quotes.find(q=>q.id===c.activeQuoteId)||c.quotes[0];
 const myMember=c=>c.members.find(m=>m.mine)||c.members[0];

 function bumpVersion(c,reason){
  const hadConfirm=Object.keys(c.confirmations).length>0||['confirming','locked'].includes(c.status);
  if(c.status==='locked'){
   state.ledger.release({corridorId:c.id,idempotencyKey:'rel-auto-'+c.id+'-v'+c.version});
  }
  c.version++;
  c.confirmations={};
  c.moreExpensiveAccepted=false;
  if(['locked','confirming'].includes(c.status))c.status='quoting';
  c.versionReason=hadConfirm?(reason+'，版本号升至 v'+c.version+'，此前全员确认已自动失效，需重新确认。'):'';
 }
 function syncPoolMode(){
  const isCorridor=state.poolMode==='corridor';
  $('corridorWorkspace').hidden=!isCorridor;
  $('tripHallWorkspace').hidden=isCorridor;
  document.querySelectorAll('#poolModeSwitch [data-pool-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.poolMode===state.poolMode)));
  $('poolLead').textContent=isCorridor
   ?'门店定好位置后，先查附近谁能送，再和同路门店拼阶梯价、算清含运费到手价。'
   :'零散急单顺路拼车：最多 6 人先取后送，核对装车体积与最晚送达时间。';
  if(isCorridor&&state.mapEngine==='amap'&&cMap)requestAnimationFrame(()=>cMap.resize?.());
 }
 function renderStoreBar(){
  $('corridorStoreTitle').textContent=state.store.name;
  $('corridorStoreMeta').textContent=state.store.needsEntrance?'仅选中片区中心 · 待补门牌入口':(state.store.address+' · '+state.store.entrance);
  const banner=$('storeEntranceBanner');
  banner.hidden=!state.store.needsEntrance;
  if(state.store.needsEntrance){
   banner.innerHTML='<span><b>待补收货入口：</b>当前选中的是推荐片区中心，正式入团排线前需补充门牌号与货车卸货口（选址页方案与成本试算已自动保留）。</span><button type="button" class="mini" id="fixEntranceNow">立即补录门牌与卸货口</button>';
   $('fixEntranceNow').onclick=openStorePicker
  }
 }
 async function runProbe(silent=false){
  const seq=++state.probeSeq;
  const center=state.store.p.slice();
  const radiusKm=state.probeRadiusKm;
  const cats=skuToCategories[state.probeSku]||['cold','fresh','pack','factory'];
  const c=activeCorridor();
  const mine=myMember(c);
  const demandQty=mine&&mine.active?mine.qty:0;
  if(!silent)$('probeStatus').textContent='正在按 '+radiusKm+' 公里核对附近供应点…';
  let liveLeads=[],failed=[];
  if(state.probeFaultMode==='partial')failed=[cats[0]];
  else if(state.probeFaultMode==='all')failed=cats.slice();
  else if(!portable&&typeof localSupplyProbe==='function'&&navigator.onLine&&!silent){
   try{
    const live=await localSupplyProbe(center,radiusKm,cats);
    if(seq!==state.probeSeq)return;
    liveLeads=(live.leads||[]).map(x=>({...x,poiId:x.id,verifiedDelivery:false,basis:'高德 POI 2.0 实时检索线索（出货与服务围栏待补证）'}));
    failed=live.failed||[]
   }catch{}
  }
  if(seq!==state.probeSeq)return;
  const combined=[...verifiedDepots,...(liveLeads.length?liveLeads:buildSyntheticLeads(center))];
  state.probeResult=ce.probeSupply({center,radiusKm,categories:cats,records:combined,demandQty,failedCategories:failed,sku:state.probeSku});
  state.probeAt=clockText(Date.now());
  renderProbeBar();
  if(current==='pool')renderMap()
 }
 function renderProbeBar(){
  $('probeSku').value=state.probeSku;
  document.querySelectorAll('[data-probe-km]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.probeKm===state.probeRadiusKm)));
  const r=state.probeResult;
  if(!r){
   $('cntLeads').textContent='—';$('cntDeliverable').textContent='—';$('cntQuotable').textContent='—';
   return
  }
  if(r.status==='failed'){
   $('cntLeads').textContent='失败';$('cntDeliverable').textContent='—';$('cntQuotable').textContent='—';
   $('probeStatus').textContent=r.message+(state.probeAt?'（'+state.probeAt+'）':'');
   $('probeOutRadiusBtn').hidden=true;
   return
  }
  $('cntLeads').textContent=(r.status==='partial'?'≥':'')+r.leads.length;
  $('cntDeliverable').textContent=String(r.deliverable.length);
  $('cntQuotable').textContent=r.quotablePending?'待填量':String(r.quotable.length);
  $('probeStatus').textContent=r.message+' · '+state.probeAt+' 更新';
  $('probeOutRadiusBtn').hidden=!r.outOfRadius.length;
  if(r.outOfRadius.length)$('probeOutRadiusBtn').textContent='圈外可送补充 ('+r.outOfRadius.length+')';
  $('probeFaultBtn').textContent=state.probeFaultMode==='none'?'容错演练':state.probeFaultMode==='partial'?'演练：部分超时':'演练：全部失败';
 }
 function openProbeList(initialTier='deliverable'){
  if(!state.probeResult){toast('请先点击“探测附近供应商”');return}
  const r=state.probeResult;
  let tier=initialTier;
  function paint(){
   const tabs=[
    ['leads','周边线索 ('+r.leads.length+')'],
    ['deliverable','确认可配送 ('+r.deliverable.length+')'],
    ['quotable','本次可报价 ('+(r.quotablePending?'待填箱数':r.quotable.length)+')'],
    ['out','圈外补充 ('+r.outOfRadius.length+')']
   ];
   const list=tier==='leads'?r.leads:tier==='deliverable'?r.deliverable:tier==='quotable'?r.quotable:r.outOfRadius;
   const hint=tier==='out'
    ?'以下仓库位于 '+r.radiusKm+' 公里圈外，但声明服务围栏覆盖本店；单列展示，不计入圈内计数。'
    :tier==='quotable'&&r.quotablePending
    ?'请先在左侧“本店报量”填写大于 0 的箱数后再核对可报价仓库。'
    :'共 '+list.length+' 条记录（按距收货入口未舍入直线距离精确复核 ≤ '+r.radiusKm*1000+' 米，多品类按并集去重）。';
   dialog('附近供应商分层名单 · '+r.radiusKm+' 公里',
    '<div class="stack"><div class="corridorModalTabs" id="probeTierTabs">'+tabs.map(([k,t])=>'<button type="button" class="mini" data-pt="'+k+'" aria-pressed="'+(k===tier)+'">'+t+'</button>').join('')+'</div>'+
    '<p class="hint">'+esc(hint)+'</p>'+
    '<div class="corridorModalList">'+(list.length?list.map(x=>'<article class="corridorModalItem"><div class="flex between"><strong>'+esc(x.name)+'</strong><span class="tag '+(x.verifiedDelivery?'good':'warm')+'">'+(x.verifiedDelivery?'已核验可送':'仅地图线索')+'</span></div><small>距收货口 '+x.metres+' 米 · 品类：'+x.categories.map(k=>ce.CATEGORY_NAMES[k]||k).join(' / ')+(x.enterprise?' · 企业：'+esc(x.enterprise):'')+'</small><small>'+esc(x.address||'位置待核')+'</small><small><b>判定依据：</b>'+esc(x.basis||'地图检索命中')+(x.stock?' · 当前可供 '+x.stock+' 箱':'')+'</small></article>').join(''):'<p class="box hint">当前分层暂无匹配记录。</p>')+'</div></div>');
   $('probeTierTabs').onclick=e=>{const b=e.target.closest('[data-pt]');if(b){tier=b.dataset.pt;paint()}}
  }
  paint()
 }
 function openStorePicker(){
  const siteShops=shortlist.map(s=>({name:s.name,p:s.p,address:s.area||('选址备选铺位 · '+F(s.p,4)),entrance:'请现场核对货车停靠口',needsEntrance:false,source:'来自供应链选址'}));
  const zoneCenters=ranks.slice(0,3).map(z=>({name:z.label+'（推荐片区中心）',p:z.p,address:areaText(z)||('片区坐标 · '+F(z.p,4)),entrance:'',needsEntrance:true,source:'选址推荐片区'}));
  dialog('切换收货门店 / 补录卸货入口',
   '<div class="stack">'+
   '<p class="hint">可从“供应链选址”直接导入备选铺位，或单独登记老店。切换门店不会改动选址页的备选铺位和成本试算。</p>'+
   (siteShops.length?'<div class="stack"><h3>从供应链选址导入已选铺位</h3><div class="flex">'+siteShops.map((s,i)=>'<button type="button" class="mini" data-pick-shop="'+i+'">'+esc(s.name)+'</button>').join('')+'</div></div>':'')+
   (zoneCenters.length?'<div class="stack"><h3>测试选中片区中心（需补门牌入口）</h3><div class="flex">'+zoneCenters.map((z,i)=>'<button type="button" class="mini" data-pick-zone="'+i+'">'+esc(z.name)+'</button>').join('')+'</div></div>':'')+
   '<form id="corridorStoreForm" class="stack">'+
   '<label>门店名称<input id="csName" required maxlength="40" value="'+esc(state.store.name)+'"></label>'+
   '<label>门牌地址<input id="csAddr" required maxlength="80" value="'+esc(state.store.address)+'" placeholder="如 天河体育西路 88 号"></label>'+
   '<label>货车卸货入口（选址片区必填）<input id="csGate" required maxlength="60" value="'+esc(state.store.entrance)+'" placeholder="如 后街 2 号卸货口"></label>'+
   '<div class="flex between"><button type="button" class="mini" id="csResetDefault">恢复默认 D 店</button><button class="primary" type="submit">确认并更新门店</button></div>'+
   '</form></div>');
  $('dlg').querySelectorAll('[data-pick-shop]').forEach(b=>b.onclick=()=>{
   const s=siteShops[+b.dataset.pickShop];
   state.store={...s};$('modal').close();applyStoreChange()
  });
  $('dlg').querySelectorAll('[data-pick-zone]').forEach(b=>b.onclick=()=>{
   const z=zoneCenters[+b.dataset.pickZone];
   state.store={...z};$('modal').close();applyStoreChange();
   toast('已选中推荐片区中心，请先补充门牌与卸货入口。')
  });
  $('csResetDefault').onclick=()=>{
   state.store={name:'D 店 · 体育西咖啡馆',address:'天河体育西路 88 号',entrance:'后街 2 号卸货入口（限高 2.8m）',p:[113.328,23.135],needsEntrance:false,source:'演示门店'};
   $('modal').close();applyStoreChange()
  };
  $('corridorStoreForm').onsubmit=e=>{
   e.preventDefault();
   state.store={...state.store,name:$('csName').value.trim(),address:$('csAddr').value.trim(),entrance:$('csGate').value.trim(),needsEntrance:false,source:'手动登记'};
   $('modal').close();applyStoreChange()
  }
 }
 function applyStoreChange(){
  const c=activeCorridor(),mine=myMember(c);
  if(mine){mine.name=state.store.name;mine.p=state.store.p.slice()}
  renderStoreBar();runProbe(true);renderAll()
 }
 function renderCorridorList(){
  const list=$('corridorList');
  list.innerHTML=state.corridors.map(c=>{
   const q=activeQuote(c),bill=ce.calcBill(c,q);
   const on=c.id===state.activeCorridorId;
   const statusLabel=(stageDefs.find(s=>s[0]===c.status)||['','已取消'])[1];
   const gapText=!bill.reachedMin
    ?('差 '+Math.max(0,bill.needStores)+' 店 / '+Math.max(0,bill.needQty)+' 箱成团')
    :bill.nextTier
    ?('再加 '+(bill.nextTier.minQty-bill.totalQty)+' 箱每箱降 '+ce.fenText(bill.unitFen-bill.nextTier.unitFen))
    :('已达最优档 '+ce.fenText(bill.unitFen)+'/箱');
   return '<button type="button" class="corridorCard" style="--corridor-tone:'+c.tone+'" data-cid="'+c.id+'" aria-pressed="'+on+'">'+
    '<span class="corridorCardHead"><span class="corridorCode"><i></i>'+c.code+' · '+esc(c.tempZone)+'</span><span class="tag '+(c.status==='cancelled'?'warm':bill.reachedMin?'good':'warm')+'">'+statusLabel+'</span></span>'+
    '<strong>'+esc(c.name)+'</strong>'+
    '<small>'+bill.storeCount+' 店 · '+bill.totalQty+' 箱 · '+gapText+'</small>'+
    '<small>'+esc(c.cutoffText)+'</small></button>'
  }).join('')
 }
 function renderLeftControls(c,bill){
  const activeCount=c.members.filter(m=>m.active).length;
  const isMilk8=c.members.length===8;
  $('corridorQuickN').parentElement.hidden=!isMilk8;
  if(isMilk8){
   document.querySelectorAll('#corridorQuickN [data-corridor-n]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.corridorN===activeCount)))
  }
  const mine=myMember(c);
  if(mine){
   if(document.activeElement!==$('myQtyInput'))$('myQtyInput').value=mine.qty;
   if(document.activeElement!==$('myCapInput'))$('myCapInput').value=mine.capFen!=null?(mine.capFen/100):'';
   if(document.activeElement!==$('myBaselineInput'))$('myBaselineInput').value=mine.baselineFen!=null?(mine.baselineFen/100):'';
  }
  $('corridorSplitMode').value=c.splitMode;
  $('corridorSplitMode').disabled=['locked','delivering','completed'].includes(c.status);
  $('corridorActiveSummary').textContent=activeCount+' / '+c.members.length+' 店参与 · 共 '+bill.totalQty+' 箱';
  $('corridorMemberList').innerHTML=c.members.map(m=>'<button type="button" class="memberChip '+(m.mine?'mine ':'')+(m.active?'':'off')+'" data-toggle-member="'+m.id+'" title="'+(m.mine?'本店（点击切换选中查看）':'点击切换'+esc(m.name)+'参与或退团')+'"><b>'+esc(m.id)+(m.mine?' 本店':'')+'</b><small>'+(m.active?m.qty+' 箱':'已退出')+'</small></button>').join('');
  const xCand=c.candidates[0];
  $('corridorWaitlistBox').innerHTML=xCand
   ?'<strong>候补反例 · '+esc(xCand.name)+'：</strong>直线仅 '+xCand.lineKm+' km，但绕行增加 '+xCand.detourKm+' km / '+(xCand.detourDriveMin+xCand.unloadMin)+' 分钟，自动排入候补不拖慢本团。'
   :'当前走廊暂无候补门店。'
 }
 function renderSvgMap(c,bill,sched){
  const wrap=$('corridorSvgWrap');
  const tier=state.zoomTier;
  const activeCount=c.members.filter(m=>m.active).length;
  const routeColor=!bill.reachedMin||!sched.ok?'#6b8480':c.tone;
  const dash=!bill.reachedMin||!sched.ok?'7 5':'none';
  if(tier==='city'){
   // City / District overview: corridors flylines + clusters (only show demand heat when >= 3 stores)
   const clusters=state.corridors.map((cor,idx)=>{
    const cb=ce.calcBill(cor,activeQuote(cor));
    const tx=idx===0?520:590,ty=idx===0?115:182,dx=idx===0?140:175,dy=idx===0?165:75;
    const width=Math.min(10,Math.max(3,Math.round(cb.totalQty/3.5)));
    return '<g data-cid-map="'+cor.id+'" class="cNode">'+
     (cb.storeCount>=3?'<circle cx="'+tx+'" cy="'+ty+'" r="'+(30+cb.storeCount*3)+'" fill="'+cor.tone+'" opacity="0.16"/><circle cx="'+tx+'" cy="'+ty+'" r="'+(16+cb.storeCount*2)+'" fill="'+cor.tone+'" opacity="0.24"/>':'')+
     '<path d="M'+dx+' '+dy+' Q'+((dx+tx)/2)+' '+(Math.min(dy,ty)-48)+' '+tx+' '+ty+'" fill="none" stroke="'+cor.tone+'" stroke-width="'+width+'" stroke-dasharray="10 5" opacity="0.88"/>'+
     '<rect x="'+(dx-46)+'" y="'+(dy-17)+'" width="92" height="34" rx="8" fill="#123b38"/><text x="'+dx+'" y="'+(dy+5)+'" text-anchor="middle" fill="#fff" font-size="13">'+esc(cor.code)+' 批仓</text>'+
     '<circle cx="'+tx+'" cy="'+ty+'" r="18" fill="'+cor.tone+'" stroke="#fff" stroke-width="3"/><text x="'+tx+'" y="'+(ty+5)+'" text-anchor="middle" fill="#fff" font-size="13" font-weight="700">'+cb.storeCount+'店</text>'+
     '<rect x="'+(tx+24)+'" y="'+(ty-22)+'" width="206" height="44" rx="8" fill="#fff" stroke="'+cor.tone+'" stroke-width="1.5"/>'+
     '<text x="'+(tx+34)+'" y="'+(ty-3)+'" fill="#163532" font-size="12.5" font-weight="700">'+esc(cor.name.slice(0,14))+'</text>'+
     '<text x="'+(tx+34)+'" y="'+(ty+14)+'" fill="#4c645f" font-size="11.5">'+cb.totalQty+' 箱 · 近7天活跃团 4 次</text></g>'
   }).join('');
   wrap.innerHTML='<svg viewBox="0 0 800 320" role="img" aria-label="城市区级走廊总览图">'+
    '<rect width="800" height="320" fill="#edf2ec"/><path d="M-10 242 Q260 225 460 232 T820 212" stroke="#b6dde5" stroke-width="22" fill="none"/>'+
    '<text x="640" y="238" fill="#2c6678" font-size="12">珠江主航道</text>'+
    '<path d="M0 95H800M0 190H800M250 0V320M520 0V320" stroke="#fff" stroke-width="6" fill="none"/>'+
    clusters+
    '<rect x="16" y="274" width="420" height="30" rx="8" fill="#ffffffeb"/><text x="28" y="294" fill="#3a4f4b" font-size="12">平台报量热度（仅 ≥3 家授权店片区显示，线宽按已报箱数分档）</text></svg>';
   wrap.querySelectorAll('[data-cid-map]').forEach(el=>el.onclick=()=>{state.activeCorridorId=el.dataset.cidMap;state.zoomTier='district';renderAll()});
   return
  }
  if(tier==='street'){
   const score=ce.calcStreetScore(state.streetChecks);
   wrap.innerHTML='<svg viewBox="0 0 800 320" role="img" aria-label="街道级收货入口与卸货风险图">'+
    '<rect width="800" height="320" fill="#eef2eb"/>'+
    '<rect x="40" y="24" width="210" height="90" rx="10" fill="#dde5da"/><rect x="295" y="24" width="220" height="90" rx="10" fill="#dde5da"/><rect x="555" y="24" width="205" height="90" rx="10" fill="#dde5da"/>'+
    '<rect x="40" y="205" width="310" height="90" rx="10" fill="#dde5da"/><rect x="400" y="205" width="360" height="90" rx="10" fill="#dde5da"/>'+
    '<path d="M0 158H800" stroke="#fff" stroke-width="34" fill="none"/><path d="M0 158H800" stroke="#cbd5ce" stroke-width="2" stroke-dasharray="10 8" fill="none"/>'+
    '<path d="M272 0V320M535 0V158" stroke="#fff" stroke-width="20" fill="none"/>'+
    '<path d="M30 150 H395 V122" stroke="'+(score.veto?'#b3261e':'#00715c')+'" stroke-width="6" fill="none" stroke-linecap="round"/>'+
    '<path d="M415 170 H620 V206" stroke="#2f66c4" stroke-width="4" stroke-dasharray="6 5" fill="none"/>'+
    '<g class="cNode" data-node="ENTRANCE" transform="translate(405 110)"><rect x="-74" y="-34" width="148" height="44" rx="10" fill="#c04400" stroke="#fff" stroke-width="2.5"/><text x="0" y="-15" text-anchor="middle" fill="#fff" font-size="13" font-weight="700">'+esc(state.store.name.slice(0,11))+'</text><text x="0" y="1" text-anchor="middle" fill="#ffe6d5" font-size="10.5">本店收货入口</text></g>'+
    '<g class="cNode" data-node="UNLOAD" transform="translate(345 148)"><circle r="13" fill="'+(score.veto?'#b3261e':'#00715c')+'" stroke="#fff" stroke-width="2.5"/><text y="4" text-anchor="middle" fill="#fff" font-size="11" font-weight="700">卸</text></g>'+
    '<rect x="148" y="122" width="175" height="28" rx="7" fill="#fff" stroke="'+(score.veto?'#b3261e':'#00715c')+'"/><text x="235" y="141" text-anchor="middle" fill="'+(score.veto?'#b3261e':'#0f5246')+'" font-size="12">'+(score.veto?'货车受限 · 不可卸货':'后街卸货点 · 临停 15 分')+'</text>'+
    '<g class="cNode" data-node="COMP1" transform="translate(625 225)"><circle r="12" fill="#5e6d7d" stroke="#fff" stroke-width="2"/><text y="4" text-anchor="middle" fill="#fff" font-size="11">竞</text></g>'+
    '<rect x="645" y="210" width="132" height="30" rx="7" fill="#fff"/><text x="711" y="230" text-anchor="middle" fill="#3a4552" font-size="11.5">同类咖啡店 · 140m</text>'+
    '<rect x="16" y="274" width="490" height="30" rx="8" fill="#ffffffeb"/><text x="28" y="294" fill="#374d48" font-size="12">实线：货车进场路径 · 蓝色虚线：步行推荐路径（非实测客流，详见下方风险卡）</text></svg>';
   wrap.querySelectorAll('[data-node]').forEach(el=>el.onclick=()=>{state.selectedNodeId=el.dataset.node;renderInspector(c,bill,sched)});
   return
  }
  // District view (default 12 <= z < 16): exact PRD 8-stop corridor + river + across-river X detour + 15-min approx ring + probed depots
  const activePts=[[c.depot.xy[0],c.depot.xy[1]],...c.members.filter(m=>m.active).map(m=>m.xy)];
  const mine=myMember(c);
  const ringR=state.viewKm===1?62:state.viewKm===3?112:156;
  const depotDots=(state.probeResult?.deliverable||[]).slice(0,5).map((d,i)=>{
   const px=88+i*148,py=i%2?234:76;
   return '<g class="cNode" data-probe-dot="'+d.id+'" transform="translate('+px+' '+py+')"><rect x="-7" y="-7" width="14" height="14" rx="3" fill="#245cc0" stroke="#fff" stroke-width="2"/><title>'+esc(d.name)+'（'+d.metres+'m）</title></g>'
  }).join('');
  const xCand=c.candidates[0];
  wrap.innerHTML='<svg viewBox="0 0 800 280" role="img" aria-label="商圈级走廊路线图，点击任意节点查看详情">'+
   '<defs><pattern id="cBlocks" x="0" y="0" width="96" height="75" patternUnits="userSpaceOnUse"><rect width="90" height="69" fill="#e2e9df" rx="5"/><path d="M52 0V69M0 45H52" stroke="#f1f4ed" stroke-width="4"/></pattern></defs>'+
   '<rect width="800" height="280" fill="url(#cBlocks)"/>'+
   '<circle cx="'+mine.xy[0]+'" cy="'+mine.xy[1]+'" r="'+ringR+'" fill="#00715c" fill-opacity="0.06" stroke="#00715c" stroke-opacity="0.35" stroke-dasharray="6 5" stroke-width="1.5"/>'+
   '<rect x="16" y="214" width="218" height="24" rx="7" fill="#ffffffeb" stroke="#cde0d9"/><text x="26" y="230" fill="#20594e" font-size="11.5">距离圈约 '+state.viewKm+' km（缺等时圈接口）</text>'+
   '<path d="M-10 85Q170 66 293 68T516 69T820 45" stroke="#b3dce4" stroke-width="25" fill="none"/>'+
   '<path d="M105 0V280M665 0V280M0 230H800M380 100V280M516 93V280M0 29H800" fill="none" stroke="#fff" stroke-width="8"/>'+
   '<path d="M0 167H221L280 117H375L445 150H540L617 116H800" stroke="#fff" stroke-width="21" stroke-linejoin="round" fill="none"/>'+
   (xCand?.xy?'<path d="M375 117L280 117L221 167H105V29H380" fill="none" stroke="#927a6b" stroke-dasharray="5 6" stroke-width="2.2"/><g class="cNode" data-node="X" transform="translate(380 29)"><circle r="13" fill="#fff" stroke="#9b614a" stroke-width="2.5"/><text y="5" text-anchor="middle" fill="#924823" font-size="14" font-weight="700">X</text></g><rect x="402" y="12" width="248" height="32" rx="8" fill="#fff" stroke="#e2c2ad"/><text x="414" y="33" fill="#89401c" font-size="13">隔河候补 · 绕行 +'+(xCand.detourDriveMin+xCand.unloadMin)+' 分钟</text>':'')+
   '<text x="166" y="78" fill="#286378" font-size="12.5">河 道</text>'+
   '<polyline points="'+activePts.map(p=>p.join(',')).join(' ')+'" fill="none" stroke="'+routeColor+'" stroke-width="6" stroke-dasharray="'+dash+'" stroke-linejoin="round" stroke-linecap="round"/>'+
   depotDots+
   '<g class="cNode" data-node="DEPOT" transform="translate(50 167)"><rect x="-25" y="-20" width="50" height="40" rx="9" fill="#133f3d" stroke="'+(state.selectedNodeId==='DEPOT'?'#ff8933':'#fff')+'" stroke-width="2.5"/><text y="5" text-anchor="middle" fill="#fff" font-size="14" font-weight="700">批仓</text></g>'+
   c.members.map(m=>{
    const fill=!m.active?'#768782':m.mine?'#c45213':c.tone;
    const sel=state.selectedNodeId===m.id;
    const stopInfo=sched.timeline.find(t=>t.id===m.id);
    const ring=stopInfo?.late?'#d92d20':sel?'#ff9e44':'#fff';
    return '<g class="cNode" data-node="'+m.id+'" transform="translate('+m.xy[0]+' '+m.xy[1]+')"><circle r="'+(sel?18:16)+'" fill="'+fill+'" stroke="'+ring+'" stroke-width="'+(sel||stopInfo?.late?4:3)+'"/><text y="5" text-anchor="middle" fill="#fff" font-size="14" font-weight="700">'+esc(m.id)+'</text></g>'
   }).join('')+
   '<rect x="'+(mine.xy[0]-42)+'" y="'+(mine.xy[1]+25)+'" rx="6" width="84" height="25" fill="#fff2e8" stroke="#f0b892"/><text x="'+mine.xy[0]+'" y="'+(mine.xy[1]+42)+'" fill="#9b400d" font-size="12.5" font-weight="700" text-anchor="middle">本店 '+mine.qty+' 箱</text>'+
   '<text x="20" y="264" font-size="12" fill="#47615a">点击任意站点查看账单与到站时刻 · '+activeCount+' 家参与</text>'+
   '<text x="780" y="264" font-size="12" fill="#47615a" text-anchor="end">'+esc(c.tempZone)+' · 单仓单车</text></svg>';
  wrap.querySelectorAll('[data-node]').forEach(el=>el.onclick=()=>{state.selectedNodeId=el.dataset.node;renderAll()});
  wrap.querySelectorAll('[data-probe-dot]').forEach(el=>el.onclick=()=>openProbeList('deliverable'))
 }
 async function renderAmap(c,bill,sched){
  const box=$('corridorAmapCanvas');
  if(!navigator.onLine){
   cMapErr='离线中，已自动回退到示意路网。';
   state.mapEngine='svg';renderMap();return
  }
  if(!cMap&&!cMapPending){
   cMapPending=true;
   $('corridorMapBadge').textContent='正在加载高德实图…';
   try{
    await loadMapAPI();
    if(current!=='pool'||state.mapEngine!=='amap'){cMapPending=false;return}
    cMap=new AMap.Map('corridorAmapCanvas',{
     viewMode:'2D',zoom:state.zoomTier==='city'?11:state.zoomTier==='street'?16.5:13.8,
     center:state.store.p,zooms:[9,18.5],resizeEnable:true
    });
    cMap.on('zoomend',()=>{
     const next=ce.zoomTier(cMap.getZoom(),state.zoomTier);
     if(next!==state.zoomTier){
      state.zoomTier=next;
      syncMapToolButtons();
      paintAmapOverlays(activeCorridor(),ce.calcBill(activeCorridor(),activeQuote(activeCorridor())),buildSched(activeCorridor()));
      renderInspector(activeCorridor(),ce.calcBill(activeCorridor(),activeQuote(activeCorridor())),buildSched(activeCorridor()))
     }
    });
    cMapErr=''
   }catch(e){
    cMapErr='高德实图暂不可用（'+e.message+'），已降级为示意路网。';
    state.mapEngine='svg';
    cMapPending=false;
    renderMap();
    toast(cMapErr);
    return
   }
   cMapPending=false
  }
  if(cMap){
   box.hidden=false;
   requestAnimationFrame(()=>cMap.resize?.());
   paintAmapOverlays(c,bill,sched)
  }
 }
 function paintAmapOverlays(c,bill,sched){
  if(!cMap)return;
  if(cOverlays.length)cMap.remove(cOverlays);
  cOverlays=[];
  const activePts=[c.depot.p,...c.members.filter(m=>m.active).map(m=>m.p)];
  const routeColor=!bill.reachedMin||!sched.ok?'#6b8480':c.tone;
  cOverlays.push(new AMap.Polyline({
   path:activePts,strokeColor:routeColor,strokeWeight:5,
   strokeStyle:!bill.reachedMin||!sched.ok?'dashed':'solid',strokeOpacity:0.9
  }));
  if(state.zoomTier==='district'){
   cOverlays.push(new AMap.Circle({
    center:state.store.p,radius:state.viewKm*1000,
    fillColor:'#00715c',fillOpacity:0.06,strokeColor:'#00715c',strokeWeight:1.5,strokeStyle:'dashed'
   }))
  }
  const addMark=(pos,text,bg,id)=>{
   const m=new AMap.Marker({
    position:pos,anchor:'center',
    content:'<div style="padding:4px 9px;border-radius:99px;background:'+bg+';color:#fff;font:700 12px/1.2 sans-serif;border:2px solid #fff;box-shadow:0 2px 8px #0003;white-space:nowrap">'+esc(text)+'</div>'
   });
   m.on('click',()=>{state.selectedNodeId=id;renderAll()});
   cOverlays.push(m)
  };
  addMark(c.depot.p,'批仓','#123b38','DEPOT');
  for(const m of c.members){
   addMark(m.p,m.mine?m.id+' 本店':m.id,!m.active?'#768782':m.mine?'#c45213':c.tone,m.id)
  }
  const xCand=c.candidates[0];
  if(xCand?.p)addMark(xCand.p,'X 候补','#924823','X');
  cMap.add(cOverlays)
 }
 function syncMapToolButtons(){
  document.querySelectorAll('#corridorZoomTabs [data-zoom-tier]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.zoomTier===state.zoomTier)));
  document.querySelectorAll('#corridorRangePills [data-view-km]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.viewKm===state.viewKm)));
  document.querySelectorAll('#corridorMapEngine [data-map-engine]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mapEngine===state.mapEngine)));
  $('corridorRangePills').hidden=state.zoomTier!=='district';
  const tierLabels={city:'城市/区级 (z < 12) · 活跃走廊飞线',district:'商圈级 (12 ≤ z < 16) · 走廊与 '+state.viewKm+'km 范围',street:'街道级 (z ≥ 16) · 入口卸货与便利度'};
  $('corridorMapBadge').textContent=tierLabels[state.zoomTier]
 }
 function renderMap(){
  const c=activeCorridor(),q=activeQuote(c),bill=ce.calcBill(c,q),sched=buildSched(c);
  syncMapToolButtons();
  const useAmap=state.mapEngine==='amap';
  $('corridorSvgWrap').hidden=useAmap;
  $('corridorAmapCanvas').hidden=!useAmap;
  $('corridorMapSource').textContent=(q.truckSpec.truckVerified?'已核货车路网':'模拟演练路线 · 缺货车权限禁止正式发车')+(cMapErr?' · '+cMapErr:'');
  if(useAmap)renderAmap(c,bill,sched);else renderSvgMap(c,bill,sched);
  renderInspector(c,bill,sched);
  $('corridorLegend').innerHTML=
   '<span><i style="background:'+c.tone+'"></i>参与门店</span>'+
   '<span><i style="background:#c45213"></i>本店</span>'+
   '<span><i style="background:#768782"></i>退出店</span>'+
   '<span><i style="background:#245cc0;border-radius:2px"></i>可配送仓</span>'+
   '<span><i class="lineKey" style="border-color:'+c.tone+'"></i>走廊路径</span>'+
   '<span><i class="dashKey"></i>候补绕行 / 待核</span>'
 }
 function renderInspector(c,bill,sched){
  const el=$('corridorNodeInspector'),id=state.selectedNodeId;
  if(id==='DEPOT'){
   const q=activeQuote(c);
   el.innerHTML='<span><b>发货仓：</b>'+esc(q.supplier)+' · '+esc(q.truckLabel)+' · 可供 '+state.ledger.available(q.warehouseId,c.status==='locked'?c.id:'')+' 箱 · '+ce.clockMin(q.departMin)+' 发车</span><button type="button" class="mini" id="inspQuoteBtn">调报价/车型</button>';
   $('inspQuoteBtn').onclick=openSupplierQuoteDialog;return
  }
  if(id==='X'){
   const x=c.candidates[0];
   el.innerHTML='<span><b>'+esc(x.name)+'：</b>距线路仅 '+x.lineKm+' km，隔河绕行增加 '+x.detourKm+' km / '+(x.detourDriveMin+x.unloadMin)+' 分钟 → 排入候补。</span><button type="button" class="mini" id="inspDetourBtn">查看同路校验</button>';
   $('inspDetourBtn').onclick=()=>{state.subTab='detour';renderSubPanel(c,bill,sched)};return
  }
  if(['ENTRANCE','UNLOAD','COMP1'].includes(id)){
   const score=ce.calcStreetScore(state.streetChecks);
   el.innerHTML='<span><b>街道现场：</b>'+esc(state.store.entrance)+' · 到店便利度 <b>'+score.headline+'</b></span><button type="button" class="mini" id="inspStreetBtn">编辑风险卡</button>';
   $('inspStreetBtn').onclick=()=>{state.subTab='street';renderSubPanel(c,bill,sched)};return
  }
  const m=c.members.find(x=>x.id===id)||myMember(c);
  const bRow=bill.rows.find(r=>r.id===m.id);
  const sRow=sched.timeline.find(t=>t.id===m.id);
  el.innerHTML='<span><b>'+esc(m.name)+'</b>'+(m.active?' · '+m.qty+' 箱 · '+(sRow?'预计 '+ce.clockMin(sRow.finish)+' 卸完（窗口 '+ce.clockMin(sRow.winStart)+'–'+ce.clockMin(sRow.winEnd)+'）':'')+(bRow&&bill.reachedMin?' · 应付 '+ce.fenText(bRow.totalFen):''):' · 当前已退出本团')+'</span>'+
   (m.mine?'<span class="tag cold">当前本店</span>':'<button type="button" class="mini" id="inspToggleBtn">'+(m.active?'演练退团':'重新加入')+'</button>');
  if($('inspToggleBtn'))$('inspToggleBtn').onclick=()=>toggleMember(m.id)
 }
 function buildSched(c){
  const q=activeQuote(c);
  const delayAfter=state.delayTest&&c.members.some(m=>m.id==='G'&&m.active)?'G':null;
  return ce.replaySchedule(c.members,{
   departMin:q.departMin,unloadMin:4,
   delayAfterId:delayAfter,delayMin:delayAfter?7:0,
   includeReturn:state.includeReturn,returnLeg:q.returnLeg,
   maxTransitMin:c.maxTransitMin,
   boxKg:c.boxKg,boxM3:c.boxM3,tempZone:c.tempZone,
   truckSpec:q.truckSpec
  })
 }
 function renderSubPanel(c,bill,sched){
  document.querySelectorAll('#corridorSubTabs [data-subtab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.subtab===state.subTab)));
  $('corridorScheduleToggles').hidden=state.subTab!=='schedule';
  $('toggleReturnLeg').checked=state.includeReturn;
  $('toggleDelayTest').checked=state.delayTest;
  const host=$('corridorSubPanel');
  if(state.subTab==='schedule'){
   const q=activeQuote(c);
   host.innerHTML='<div class="scheduleSummary '+(sched.ok?'':'bad')+'">'+
    '<span><b>发车：</b>'+ce.clockMin(sched.departMin)+'</span>'+
    '<span><b>送货全程：</b>'+sched.driveKm+' km / '+sched.deliveryElapsedMin+' 分钟（行驶 '+sched.driveMin+' + 等待 '+sched.waitMin+' + 卸货 '+sched.unloadTotal+'）</span>'+
    '<span><b>最紧张站：</b>'+(sched.tightestId?sched.tightestId+' 店（'+(sched.minSlack>=0?'余 '+sched.minSlack:'超 '+Math.abs(sched.minSlack))+' 分）':'—')+'</span>'+
    '<span><b>载重 / 容积：</b>'+sched.totalKg+' / '+q.truckSpec.payloadKg+' kg · '+sched.totalM3+' / '+q.truckSpec.volumeM3+' m³</span>'+
    (sched.includeReturn&&sched.returnLeg?'<span><b>含返仓段：</b>+'+sched.returnLeg.km+' km / +'+sched.returnLeg.min+' 分钟 → '+ce.clockMin(sched.returnFinishMin)+' 回仓（往返共 '+sched.roundTripKm+' km）</span>':'')+
    '</div>'+
    (sched.issues.length?'<div class="corridorAlert err"><span><b>排线拦截：</b>'+sched.issues.map(i=>esc(i.text)).join('；')+'</span></div>':'')+
    '<div class="corridorTableWrap"><table><thead><tr><th>站点</th><th>状态</th><th>增驶</th><th>收货窗口</th><th>抵达 → 卸完</th><th>余量</th></tr></thead><tbody>'+
    c.members.map(m=>{
     const t=sched.timeline.find(x=>x.id===m.id);
     if(!t)return '<tr class="isOff"><td>'+esc(m.name)+'</td><td>已退出</td><td>—</td><td>'+ce.clockMin(m.winStart)+'–'+ce.clockMin(m.winEnd)+'</td><td colspan="2">未纳入本趟排线</td></tr>';
     return '<tr class="'+(t.late?'isLate':m.mine?'isMine':'')+'"><td>'+esc(m.name)+(m.mine?' ★':'')+'</td><td>'+(t.late?'<span class="tag warm">超时</span>':'<span class="tag good">准时</span>')+'</td><td>'+t.legKm+'km/'+t.legMin+'分</td><td>'+ce.clockMin(t.winStart)+'–'+ce.clockMin(t.winEnd)+'</td><td>'+ce.clockMin(t.arrive)+(t.wait?'(等'+t.wait+'分)':'')+' → <b>'+ce.clockMin(t.finish)+'</b></td><td>'+(t.slack>=0?'余 '+t.slack+' 分':'超 '+Math.abs(t.slack)+' 分')+'</td></tr>'
    }).join('')+
    '</tbody></table></div>'+
    '<p class="hint" style="margin-top:.55rem">当前为演练排线模型（单仓单车单温区）。正式发车前须由服务端核验高德物流排线与货车限行，未核实货车权限时仅允许议价试算。</p>';
   return
  }
  if(state.subTab==='street'){
   const s=ce.calcStreetScore(state.streetChecks);
   host.innerHTML='<div class="streetScoreHead '+(s.veto?'veto':'')+'"><div><small>街道级 · 到店便利度评分（满分 100，缺项不硬凑）</small><div class="streetBigScore">'+esc(s.headline)+'</div></div><span class="hint">证据日期：2026-12-24 · 切换任一项状态实时重算</span></div>'+
    '<div class="streetChecks">'+s.details.map(d=>'<article class="streetCheckCard"><div class="flex between"><strong>'+d.title+'（满分 '+d.max+'）</strong><span class="tag '+(d.state==='pass'?'good':d.state==='pending'?'':'warm')+'">'+(d.pts===null?'待核验':d.pts+' 分')+'</span></div><select data-street-key="'+d.key+'" aria-label="'+d.title+'核验状态">'+[['pass','通过（满分）'],['limited','受限（半分）'],['blocked','不可用 / 货车禁行（0 分）'],['pending','待核验（暂不计总分）']].map(([v,lbl])=>'<option value="'+v+'" '+(d.state===v?'selected':'')+'>'+lbl+'</option>').join('')+'</select><small><b>现场证据：</b>'+esc(d.evidence)+'（适用 '+esc(d.hours)+'）</small></article>').join('')+'</div>';
   host.querySelectorAll('[data-street-key]').forEach(sel=>sel.onchange=()=>{
    state.streetChecks[sel.dataset.streetKey].state=sel.value;
    renderAll()
   });
   return
  }
  // Detour counterexamples tab (T04)
  const rules={maxDetourKm:3,maxDetourMin:12,sku:c.sku,packSpec:c.packSpec,tempZone:c.tempZone};
  host.innerHTML='<p class="hint" style="margin-bottom:.65rem">同路判定阈值：增驶 ≤ 3.0 km 且含等待卸货增时 ≤ 12 分钟，且须满足同商品、同箱规、同温区与已授权条件。以下为 PRD 第 04 节反例校验：</p>'+
   '<div class="detourGrid">'+c.candidates.map(cand=>{
    const ev=ce.evaluateDetour(cand,rules);
    const cls=ev.decision==='joinable'?'pass':ev.decision==='waitlist'?'waitlist':'reject';
    return '<article class="detourCard '+cls+'"><div class="flex between"><strong>'+esc(cand.name)+'</strong><span class="tag '+(cls==='pass'?'good':'warm')+'">'+esc(ev.label)+'</span></div>'+
     '<small>直线距线路 '+cand.lineKm+' km · 实测增驶 '+cand.detourKm+' km / '+(cand.detourDriveMin+cand.unloadMin)+' 分钟 · 箱规 '+esc(cand.packSpec)+'</small>'+
     '<p style="margin:0;font-size:.84rem">'+esc(ev.reason)+'</p></article>'
   }).join('')+'</div>'
 }
 function renderBillPanel(c,bill,sched){
  const q=activeQuote(c),mine=bill.mine;
  const statusIdx=stageDefs.findIndex(s=>s[0]===c.status);
  const statusLabel=c.status==='cancelled'?'已取消':(stageDefs[statusIdx]?.[1]||'招募中');
  $('corridorStateBadge').textContent=statusLabel+' · v'+c.version;
  $('corridorStateBadge').className='tag '+(c.status==='cancelled'||!bill.reachedMin?'warm':'good');
  $('corridorStageRail').innerHTML=stageDefs.map(([k,lbl],idx)=>{
   const cls=c.status==='cancelled'?'cancelled':idx<statusIdx?'done':idx===statusIdx?'now':'';
   return '<span class="stageStep '+cls+'">'+lbl+'</span>'
  }).join('');
  // 4 KPI boxes
  if(!bill.reachedMin||!mine){
   $('kpiMyTotal').textContent='未成团';
   $('kpiPerBox').textContent='差 '+bill.needStores+' 店 / '+bill.needQty+' 箱';
   $('kpiMySave').textContent='—';
   $('kpiSavePct').textContent='达起订门槛后锁价';
   $('kpiUnitPrice').textContent='预估 '+ce.fenText(bill.unitFen)+'/箱';
   $('mobPriceVal').textContent='暂未成团';
   $('mobPriceSub').textContent='差 '+bill.needStores+' 店 / '+bill.needQty+' 箱';
  }else{
   $('kpiMyTotal').textContent=ce.fenText(mine.totalFen);
   $('kpiPerBox').textContent='折合 '+ce.fenText(mine.perBoxFen)+' / 箱';
   if(mine.baselineFen===null){
    $('kpiMySave').textContent='待补单采价';
    $('kpiSavePct').textContent='左侧填写单采基线后比较'
   }else if(mine.savingFen>=0){
    $('kpiMySave').textContent='省 '+ce.fenText(mine.savingFen);
    $('kpiSavePct').textContent=mine.savingPct!==null?('降幅 '+mine.savingPct.toFixed(1)+'%'):'基线为 0 不计占比'
   }else{
    $('kpiMySave').textContent='贵 '+ce.fenText(-mine.savingFen);
    $('kpiSavePct').textContent='高于单采，须明确接受'
   }
   $('kpiUnitPrice').textContent='团价 '+ce.fenText(bill.unitFen)+' / 箱';
   $('mobPriceVal').textContent=ce.fenText(mine.totalFen);
   $('mobPriceSub').textContent=mine.savingFen>0?('比单采省 '+ce.fenText(mine.savingFen)):'本店含运费到手价';
  }
  const myStop=mine?sched.timeline.find(t=>t.id===mine.id):null;
  $('kpiMyEta').textContent=myStop?(ce.clockMin(myStop.finish)+(myStop.late?' 超时':' 卸完')):'—';
  $('kpiMyWindow').textContent=myStop?('窗口 '+ce.clockMin(myStop.winStart)+'–'+ce.clockMin(myStop.winEnd)):'本店未参与';
  $('kpiGroupQty').textContent=bill.storeCount+' 店 · '+bill.totalQty+' 箱';
  // Tier progress
  const topTier=q.tiers[q.tiers.length-1]||q.tiers[0];
  const pct=Math.min(100,Math.round((bill.totalQty/Math.max(1,topTier.minQty))*100));
  $('tierBarFill').style.width=pct+'%';
  $('tierVersionTag').textContent='版本 v'+c.version;
  if(!bill.reachedMin){
   $('tierHeadline').textContent='暂未成团：还差 '+bill.needStores+' 家店、'+bill.needQty+' 箱';
   $('tierSubHint').textContent='起订门槛为至少 '+bill.minStores+' 店且 '+bill.minQty+' 箱。达到后解锁整单阶梯价。'
  }else if(bill.nextTier){
   const need=bill.nextTier.minQty-bill.totalQty;
   const drop=bill.unitFen-bill.nextTier.unitFen;
   $('tierHeadline').textContent='再加 '+need+' 箱，全团每箱再降 '+ce.fenText(drop);
   $('tierSubHint').textContent='当前 '+bill.totalQty+' 箱按 '+ce.fenText(bill.unitFen)+'/箱，满 '+bill.nextTier.minQty+' 箱整单同档降至 '+ce.fenText(bill.nextTier.unitFen)+'/箱。'
  }else{
   $('tierHeadline').textContent='已达最高优惠档 '+ce.fenText(bill.unitFen)+' / 箱';
   $('tierSubHint').textContent='全团 '+bill.storeCount+' 店共 '+bill.totalQty+' 箱，'+(bill.groupSavingFen>0?'全团合计比单采省 '+ce.fenText(bill.groupSavingFen)+(bill.groupSavingPct?'（约 '+bill.groupSavingPct.toFixed(1)+'%）':''):'可确认本版账单并锁团')+'。'
  }
  // Alerts
  const alerts=[];
  if(c.versionReason)alerts.push(['warn',c.versionReason]);
  if(state.store.needsEntrance)alerts.push(['warn','当前仅选中推荐片区中心，请先在顶部补录门牌与卸货入口后再锁团。']);
  if(mine?.overCap)alerts.push(['err','本店应付 '+ce.fenText(mine.totalFen)+' 超出预算上限 '+ce.fenText(mine.capFen)+'（超 '+ce.fenText(mine.totalFen-mine.capFen)+'），已暂停锁团。建议再补 '+(bill.nextTier?(bill.nextTier.minQty-bill.totalQty)+' 箱降档':'箱数')+'或切换报价。']);
  if(mine?.moreExpensive)alerts.push(['warn','本店到手价高于单采基线 '+ce.fenText(mine.totalFen-mine.baselineFen)+'，确认前须勾选明确接受。']);
  if(!sched.ok)alerts.push(['err','排线未通过：'+sched.issues.map(i=>i.text).join('；')]);
  const streetScore=ce.calcStreetScore(state.streetChecks);
  if(streetScore.veto)alerts.push(['err','街道风险卡显示本店卸货或货车通行受阻，本车型不可送。']);
  if(Date.now()>=q.validUntil)alerts.push(['err','当前供应商报价已过期，请刷新报价后再确认锁团。']);
  $('corridorBillAlerts').innerHTML=alerts.map(([cls,txt])=>'<div class="corridorAlert '+cls+'" style="margin:0">'+esc(txt)+'</div>').join('');
  // Quote list
  $('corridorQuoteList').innerHTML=c.quotes.map(qt=>{
   const b=ce.calcBill(c,qt),on=qt.id===q.id;
   const freeStock=state.ledger.available(qt.warehouseId,c.status==='locked'?c.id:'');
   return '<button type="button" class="quoteCard" data-qid="'+qt.id+'" aria-pressed="'+on+'">'+
    '<div class="flex between"><strong>'+esc(qt.supplier)+'</strong><span class="tag '+(on?'good':'')+'">'+(b.reachedMin&&b.mine?ce.fenText(b.mine.totalFen):'待成团')+'</span></div>'+
    '<small>'+qt.tiers.map(t=>t.minQty+'箱起'+ce.fenText(t.unitFen)).join(' · ')+' · 整车 '+ce.fenText(qt.truckFeeFen)+' · 余库 '+freeStock+' 箱</small></button>'
  }).join('');
  if(document.activeElement!==$('corridorTruckFee'))$('corridorTruckFee').value=(q.truckFeeFen/100);
  if(document.activeElement!==$('corridorExtraFee'))$('corridorExtraFee').value=((myMember(c)?.extraFeeFen||0)/100);
  // Breakdown lines
  if(mine&&bill.reachedMin){
   const confirmedCount=c.members.filter(m=>m.active&&c.confirmations[m.id]===c.version).length;
   $('corridorBillBreakdown').innerHTML=
    '<div class="billLine"><span>本店货款（'+mine.qty+' 箱 × '+ce.fenText(mine.unitFen)+'）</span><b>'+ce.fenText(mine.goodsFen)+'</b></div>'+
    '<div class="billLine"><span>共享运费（'+(bill.splitMode==='qty'?'按箱占比':'按 '+bill.storeCount+' 店均摊')+(mine.gotBonusCent?' · 含+1分余分':'')+'）</span><b>'+ce.fenText(mine.freightFen)+'</b></div>'+
    (mine.extraFen?'<div class="billLine"><span>本店专属附加费</span><b>'+ce.fenText(mine.extraFen)+'</b></div>':'')+
    '<div class="billLine total"><span>本店应付总额</span><b>'+ce.fenText(mine.totalFen)+'</b></div>'+
    '<div class="billLine"><span>全团到手总计（运费校验 '+(bill.freightBalanced?'✓ 精确平衡':'异常')+'）</span><span>'+ce.fenText(bill.groupTotalFen)+'</span></div>'+
    '<div class="billLine"><span>本版确认进度（v'+c.version+'）</span><span>'+confirmedCount+' / '+bill.storeCount+' 店已确认</span></div>'+
    (mine.moreExpensive?'<label class="inlineToggle" style="margin-top:.35rem"><input type="checkbox" id="acceptHigherPrice" '+(c.moreExpensiveAccepted?'checked':'')+'>我已知悉高于单采基线并确认接受本版价格</label>':'');
   if($('acceptHigherPrice'))$('acceptHigherPrice').onchange=e=>{c.moreExpensiveAccepted=e.target.checked;renderBillPanel(c,bill,sched)}
  }else{
   $('corridorBillBreakdown').innerHTML='<p class="hint" style="margin:0">满足最低 '+bill.minStores+' 店且 '+bill.minQty+' 箱后，系统按分精确生成本店账单与余分分配明细。</p>'
  }
  // Action buttons by lifecycle stage
  const btns=$('corridorActionButtons');
  const activeIds=c.members.filter(m=>m.active).map(m=>m.id);
  const myConfirmed=mine&&c.confirmations[mine.id]===c.version;
  const allConfirmed=activeIds.length>0&&activeIds.every(id=>c.confirmations[id]===c.version);
  const canConfirm=bill.reachedMin&&sched.ok&&!mine?.overCap&&!state.store.needsEntrance&&!streetScore.veto&&Date.now()<q.validUntil&&(!mine?.moreExpensive||c.moreExpensiveAccepted);
  if(c.status==='cancelled'){
   btns.innerHTML='<button type="button" class="primary" id="btnReopenCorridor">重新开团询价</button>';
   $('btnReopenCorridor').onclick=()=>{c.status='recruiting';c.confirmations={};c.version++;c.versionReason='';renderAll()}
  }else if(c.status==='completed'){
   btns.innerHTML='<button type="button" class="primary" id="btnCloneNextWeek">复制本次需求发起下周新团</button>';
   $('btnCloneNextWeek').onclick=()=>cloneCorridorNextWeek(c)
  }else if(c.status==='delivering'){
   btns.innerHTML='<button type="button" class="primary" id="btnReceipt">登记到店签收 / 异常</button>';
   $('btnReceipt').onclick=()=>openReceiptDialog(c,bill)
  }else if(c.status==='locked'){
   btns.innerHTML='<button type="button" class="primary" id="btnDispatch">发车演练（模拟配送）</button><button type="button" id="btnCancelLock">取消锁团释放库存</button>';
   $('btnDispatch').onclick=()=>{
    c.status='delivering';
    toast(sched.liveDispatchAllowed?'已发车进入配送中':'已进入模拟配送演练（未核货车限行，非正式发车）');
    renderAll()
   };
   $('btnCancelLock').onclick=()=>{
    const rel=state.ledger.release({corridorId:c.id,idempotencyKey:'cancel-'+c.id+'-v'+c.version});
    c.status='cancelled';c.confirmations={};
    toast(rel.message);renderAll()
   }
  }else{
   let html='';
   if(!myConfirmed){
    html+='<button type="button" class="primary" id="btnConfirmMine" '+(canConfirm?'':'disabled')+'>确认本版账单 (v'+c.version+')</button>'
   }else if(!allConfirmed){
    html+='<button type="button" class="primary" id="btnConfirmOthers">模拟其余同路店确认</button>'
   }else{
    html+='<button type="button" class="primary" id="btnLockCorridor" '+(canConfirm?'':'disabled')+'>供应商接单并锁团</button>'
   }
   btns.innerHTML=html;
   if($('btnConfirmMine'))$('btnConfirmMine').onclick=()=>{
    c.confirmations[mine.id]=c.version;c.status='confirming';c.versionReason='';
    toast('本店已确认 v'+c.version+' 账单，等待其余同路店确认。');renderAll()
   };
   if($('btnConfirmOthers'))$('btnConfirmOthers').onclick=()=>{
    for(const id of activeIds)c.confirmations[id]=c.version;
    c.status='confirming';
    toast('全团 '+activeIds.length+' 店均已确认 v'+c.version+'，可由供应商锁货接单。');renderAll()
   };
   if($('btnLockCorridor'))$('btnLockCorridor').onclick=()=>{
    const res=state.ledger.reserve({warehouseId:q.warehouseId,corridorId:c.id,version:c.version,qty:bill.totalQty,idempotencyKey:'lock-'+c.id+'-v'+c.version,expiresAt:q.validUntil});
    if(!res.ok){c.status='quoting';toast(res.message);renderAll();return}
    c.status='locked';toast('锁团成功！'+res.message);renderAll()
   }
  }
 }
 function openAllStoreBillsDialog(){
  const c=activeCorridor(),q=activeQuote(c),bill=ce.calcBill(c,q);
  if(!bill.reachedMin){toast('当前尚未达到成团门槛，暂不生成分摊账单。');return}
  dialog('全团逐店账单与余分校验 · v'+c.version,
   '<div class="stack"><p class="hint">金额统一按分计算。'+(bill.splitMode==='qty'?'按各店箱数占比分摊共享运费':'按 '+bill.storeCount+' 家参与店均摊共享运费')+'，余分 '+bill.remainderFen+' 分按小数余数从大到小、相同按固定门店编号 A→H 升序补 1 分。隐私边界：其他门店单采底价仅本店可见。</p>'+
   '<div class="corridorTableWrap"><table><thead><tr><th>门店</th><th>箱数</th><th>货款</th><th>共享运费</th><th>附加费</th><th>到手合计</th><th>备注</th></tr></thead><tbody>'+
   bill.rows.map(r=>'<tr class="'+(r.mine?'isMine':'')+'"><td><b>'+esc(r.name)+'</b></td><td>'+r.qty+' 箱</td><td>'+ce.fenText(r.goodsFen)+'</td><td>'+ce.fenText(r.freightFen)+(r.gotBonusCent?' (+1分)':'')+'</td><td>'+ce.fenText(r.extraFen)+'</td><td><b>'+ce.fenText(r.totalFen)+'</b></td><td>'+(r.mine?(r.overCap?'超预算':'本店'):'已隐藏底价')+'</td></tr>').join('')+
   '</tbody></table></div>'+
   '<div class="box"><b>校验汇总：</b>货款合计 '+ce.fenText(bill.goodsTotalFen)+' + 共享运费合计 '+ce.fenText(bill.freightSumFen)+'（目标 '+ce.fenText(bill.feeFen)+'，'+(bill.freightBalanced?'零误差平衡':'不平衡')+'）= 全团总计 <b>'+ce.fenText(bill.groupTotalFen)+'</b>。</div></div>')
 }
 function openSupplierQuoteDialog(){
  const c=activeCorridor(),q=activeQuote(c);
  const t1=q.tiers[0]||{minQty:18,unitFen:7800},t2=q.tiers[1]||{minQty:24,unitFen:7200};
  dialog('供应商报价与车辆条件 · '+q.supplier,
   '<form id="supplierQuoteForm" class="stack">'+
   '<p class="hint">修改阶梯价、起订门槛、整车运费、可供库存或车型载重/温区后，版本自动递增且原有门店确认失效。</p>'+
   '<div class="cols"><label>最低店数<input id="sqMinStores" type="number" min="1" max="20" value="'+q.minStores+'" required></label><label>最低起订箱数<input id="sqMinQty" type="number" min="1" max="500" value="'+q.minQty+'" required></label></div>'+
   '<div class="cols"><label>第一档单价（元/箱）<input id="sqT1Price" type="number" min="1" max="9999" step="0.01" value="'+(t1.unitFen/100)+'" required></label><label>优惠档门槛（箱）<input id="sqT2Qty" type="number" min="1" max="500" value="'+t2.minQty+'" required></label></div>'+
   '<div class="cols"><label>优惠档单价（元/箱）<input id="sqT2Price" type="number" min="1" max="9999" step="0.01" value="'+(t2.unitFen/100)+'" required></label><label>整车配送费（元）<input id="sqTruckFee" type="number" min="0" max="99999" step="0.01" value="'+(q.truckFeeFen/100)+'" required></label></div>'+
   '<div class="cols"><label>仓库可供库存（箱）<input id="sqStock" type="number" min="0" max="1000" value="'+state.ledger.available(q.warehouseId,c.status==='locked'?c.id:'')+'" required></label><label>车辆核定载重（kg）<input id="sqPayload" type="number" min="50" max="20000" value="'+q.truckSpec.payloadKg+'" required></label></div>'+
   '<div class="cols"><label>车辆温区<select id="sqTemp"><option value="冷藏 2–6°C">冷藏 2–6°C</option><option value="常温防压">常温防压</option><option value="冷冻 -18°C">冷冻 -18°C</option></select></label><label>报价状态<select id="sqValid"><option value="valid">有效期内</option><option value="expired">模拟报价已过期</option></select></label></div>'+
   '<label class="check"><input id="sqIncludesCold" type="checkbox" '+(q.includesColdFee?'checked':'')+'>整车运费已包含常规停靠与冷链费（不重复加收）</label>'+
   '<button class="primary" type="submit">保存报价并重新核算</button></form>');
  $('sqTemp').value=q.truckSpec.tempZone;
  $('sqValid').value=Date.now()>=q.validUntil?'expired':'valid';
  $('supplierQuoteForm').onsubmit=e=>{
   e.preventDefault();
   q.minStores=+$('sqMinStores').value;q.minQty=+$('sqMinQty').value;
   q.tiers=[{minQty:q.minQty,unitFen:Math.round(+$('sqT1Price').value*100)},{minQty:+$('sqT2Qty').value,unitFen:Math.round(+$('sqT2Price').value*100)}].sort((a,b)=>a.minQty-b.minQty);
   q.truckFeeFen=Math.round(+$('sqTruckFee').value*100);
   q.truckSpec.payloadKg=+$('sqPayload').value;
   q.truckSpec.tempZone=$('sqTemp').value;
   q.includesColdFee=$('sqIncludesCold').checked;
   q.validUntil=$('sqValid').value==='expired'?Date.now()-60000:Date.now()+4*3600000;
   state.ledger.setStock(q.warehouseId,+$('sqStock').value);
   bumpVersion(c,'供应商更新了报价或车型参数');
   $('modal').close();renderAll()
  }
 }
 function openNewCorridorDialog(){
  dialog('发起走廊新团（发布前隐私预览）',
   '<form id="newCorridorForm" class="stack">'+
   '<div class="cols"><label>走廊名称<input id="ncName" required maxlength="36" value="天河晚班鲜奶走廊 · 新团"></label><label>采购品类<select id="ncSku"><option value="milk">冷藏牛奶 · 1L×12盒/箱</option><option value="cup">标准杯具 · 500ml×1000套/箱</option><option value="fresh">生鲜果蔬 · 标准周转筐</option></select></label></div>'+
   '<div class="cols"><label>本店报量（箱）<input id="ncQty" type="number" min="1" max="50" value="4" required></label><label>最高可接受总价（元）<input id="ncCap" type="number" min="0" max="99999" value="320" required></label></div>'+
   '<div class="cols"><label>单采基线（元，选填）<input id="ncBase" type="number" min="0" max="99999" value="368"></label><label>运费分摊方式<select id="ncSplit"><option value="equal">按不同门店均摊</option><option value="qty">按箱数占比分摊</option></select></label></div>'+
   '<div class="box" id="ncPreview"></div>'+
   '<button class="primary" type="submit">确认发起走廊新团</button></form>');
  function syncPrev(){
   $('ncPreview').innerHTML='<b>对外可见内容预览：</b>商品 '+esc($('ncSku').selectedOptions[0].textContent)+' · 本店报量 '+$('ncQty').value+' 箱 · 区域 '+esc(state.store.address.slice(0,12))+' 一带。<small style="display:block;margin-top:4px">隐私保护：预算上限（¥'+$('ncCap').value+'）与单采基线仅本店可见，不向其他门店或供应商暴露。</small>'
  }
  syncPrev();$('newCorridorForm').oninput=syncPrev;
  $('newCorridorForm').onsubmit=e=>{
   e.preventDefault();
   const sku=$('ncSku').value,qty=+$('ncQty').value,cap=Math.round(+$('ncCap').value*100);
   const baseVal=$('ncBase').value===''?null:Math.round(+$('ncBase').value*100);
   const id='C0'+(state.corridors.length+1);
   const isCup=sku==='cup';
   state.corridors.unshift({
    id,code:'#'+id,tone:'#1f5ca8',name:$('ncName').value.trim(),
    sku,skuName:skuLabels[sku]||sku,packSpec:isCup?'500ml×1000套/箱':'1L×12盒/箱',tempZone:isCup?'常温防压':'冷藏 2–6°C',
    boxKg:isCup?9.5:12.6,boxM3:isCup?0.095:0.018,maxTransitMin:120,
    cutoffText:'今日 18:00 截单 · 次日 07:00 发车',
    depot:{id:'DEPOT',name:'天河冷链批仓 A',p:[113.301,23.140],xy:[50,167]},
    splitMode:$('ncSplit').value,status:'recruiting',version:1,confirmations:{},versionReason:'',
    activeQuoteId:'QN1',
    quotes:[{
     id:'QN1',warehouseId:'wh-th-cold',supplier:isCup?'云杉餐饮包材中心仓':'天河冷链批仓 A',truckLabel:'标准城配车',
     minStores:3,minQty:10,stock:40,truckFeeFen:9000,includesStopFee:true,includesColdFee:!isCup,taxIncluded:true,
     validUntil:Date.now()+6*3600000,departMin:420,
     tiers:isCup?[{minQty:10,unitFen:11800},{minQty:16,unitFen:10800}]:[{minQty:10,unitFen:7800},{minQty:16,unitFen:7200}],
     truckSpec:{payloadKg:1200,volumeM3:4.2,tempZone:isCup?'常温防压':'冷藏 2–6°C',truckVerified:false},
     returnLeg:{km:6.0,min:17}
    }],
    members:[
     {id:'A',name:'A 店 · 周边同路店 1',qty:4,active:true,authorized:true,mine:false,p:[113.318,23.140],xy:[175,167],legKm:2.4,legMin:8,winStart:435,winEnd:460,unloadMin:4,baselineFen:baseVal,capFen:null,extraFeeFen:0},
     {id:'B',name:'B 店 · 周边同路店 2',qty:4,active:true,authorized:true,mine:false,p:[113.323,23.136],xy:[290,117],legKm:1.1,legMin:4,winStart:445,winEnd:470,unloadMin:4,baselineFen:baseVal,capFen:null,extraFeeFen:0},
     {id:'D',name:state.store.name,qty,active:true,authorized:true,mine:true,p:state.store.p.slice(),xy:[420,117],legKm:1.2,legMin:5,winStart:450,winEnd:480,unloadMin:4,baselineFen:baseVal,capFen:cap,extraFeeFen:0}
    ],
    candidates:[{id:'X',name:'隔河候补门店',lineKm:0.5,detourKm:4.6,detourDriveMin:15,unloadMin:4,waitMin:0,authorized:true,sku,packSpec:isCup?'500ml×1000套/箱':'1L×12盒/箱',tempZone:isCup?'常温防压':'冷藏 2–6°C',causesLate:true,p:[113.328,23.149],xy:[380,29]}],
    receipt:null
   });
   state.activeCorridorId=id;state.selectedNodeId='D';
   $('modal').close();toast('已发起新走廊团 '+id);renderAll()
  }
 }
 function openReceiptDialog(c,bill){
  const mine=bill.mine;
  dialog('到店签收与异常登记 · '+c.code,
   '<form id="receiptForm" class="stack">'+
   '<p class="hint">仅当实收足量、准时且无温区异常时计入“按时收齐且降本”成果；异常站点单列登记，不自动标为正常签收。</p>'+
   '<div class="cols"><label>实收箱数（应交 '+mine.qty+' 箱）<input id="rcQty" type="number" min="0" max="99" value="'+mine.qty+'" required></label><label>实际送达时间<input id="rcTime" value="07:42" required maxlength="10"></label></div>'+
   '<label>签收状态<select id="rcIssue"><option value="ok">按时足量签收（无异常）</option><option value="late">迟到（超关窗时间）</option><option value="short">短装 / 缺货</option><option value="temp">温区异常 / 破损</option></select></label>'+
   '<button class="primary" type="submit">提交签收记录</button></form>');
  $('receiptForm').onsubmit=e=>{
   e.preventDefault();
   const issue=$('rcIssue').value,got=+$('rcQty').value;
   c.receipt={qty:got,time:$('rcTime').value.trim(),issue};
   c.status='completed';
   $('modal').close();
   toast(issue==='ok'&&got>=mine.qty?'已正常签收！可一键复制需求发起下周新团。':'已登记到店异常（'+$('rcIssue').selectedOptions[0].textContent+'），未计入正常签收率。');
   renderAll()
  }
 }
 function cloneCorridorNextWeek(c){
  const clone=JSON.parse(JSON.stringify(c));
  clone.id='C0'+(state.corridors.length+1);
  clone.code='#'+clone.id;
  clone.name=c.name.replace(/（下周续团）$/,'')+'（下周续团）';
  clone.status='recruiting';clone.version=1;clone.confirmations={};clone.versionReason='';clone.receipt=null;
  state.corridors.unshift(clone);state.activeCorridorId=clone.id;
  toast('已复制上期需求，生成下周新团 '+clone.code+'，需重新询价与排线。');renderAll()
 }
 function openInventoryRaceDialog(){
  const sim=ce.createLedger({'WH_LAST':28});
  const logs=[];
  function drawRace(){
   dialog('跨团库存预留防超卖演练（T08）',
    '<div class="stack"><p class="hint">仓库 WH_LAST 初始剩余 <b>28 箱</b>。两个团同时争抢最后一批库存（A 团需 24 箱，B 团需 12 箱），并验证幂等重复提交、过期报价拦截与取消单次释放。</p>'+
    '<div class="box"><b>当前仓库可用库存：</b>'+sim.available('WH_LAST')+' / 28 箱</div>'+
    '<div class="flex"><button type="button" class="primary" id="raceRunA">1. A 团锁 24 箱</button><button type="button" id="raceRunB">2. B 团争抢 12 箱</button><button type="button" id="raceExpired">3. 过期报价尝试锁</button><button type="button" id="raceCancelA">4. A 团取消（连点验幂等）</button></div>'+
    '<div class="corridorModalList">'+(logs.length?logs.map(l=>'<div class="corridorModalItem"><small>'+esc(l)+'</small></div>').join(''):'<p class="hint">点击上方按钮逐步验证跨团库存台账。</p>')+'</div></div>');
   $('raceRunA').onclick=()=>{const r=sim.reserve({warehouseId:'WH_LAST',corridorId:'A',version:1,qty:24,idempotencyKey:'k-A-1',expiresAt:Date.now()+60000});logs.unshift('['+(r.ok?'成功':'拦截')+'] A 团锁 24 箱：'+r.message);drawRace()};
   $('raceRunB').onclick=()=>{const r=sim.reserve({warehouseId:'WH_LAST',corridorId:'B',version:1,qty:12,idempotencyKey:'k-B-1',expiresAt:Date.now()+60000});logs.unshift('['+(r.ok?'成功':'拦截')+'] B 团争抢 12 箱：'+r.message);drawRace()};
   $('raceExpired').onclick=()=>{const r=sim.reserve({warehouseId:'WH_LAST',corridorId:'C',version:1,qty:6,idempotencyKey:'k-C-exp',expiresAt:Date.now()-1000});logs.unshift('['+(r.ok?'成功':'拦截')+'] C 团过期报价：'+r.message);drawRace()};
   $('raceCancelA').onclick=()=>{const r=sim.release({corridorId:'A',idempotencyKey:'rel-A-'+(logs.length+1)});logs.unshift('[释放] A 团取消：'+r.message);drawRace()}
  }
  drawRace()
 }
 function toggleMember(id){
  const c=activeCorridor(),m=c.members.find(x=>x.id===id);
  if(!m)return;
  if(m.mine){state.selectedNodeId=m.id;renderAll();return}
  m.active=!m.active;
  bumpVersion(c,m.name+(m.active?' 重新加入':' 退出本团'));
  state.selectedNodeId=m.id;renderAll()
 }
 function renderAll(){
  const c=activeCorridor(),q=activeQuote(c),bill=ce.calcBill(c,q),sched=buildSched(c);
  renderStoreBar();
  renderProbeBar();
  renderCorridorList();
  renderLeftControls(c,bill);
  renderMap();
  renderSubPanel(c,bill,sched);
  renderBillPanel(c,bill,sched)
 }
 // Event bindings (all scoped inside #pool)
 $('poolModeSwitch').onclick=e=>{
  const b=e.target.closest('[data-pool-mode]');if(!b)return;
  state.poolMode=b.dataset.poolMode;syncPoolMode()
 };
 $('corridorChangeStore').onclick=openStorePicker;
 $('probeSku').onchange=e=>{state.probeSku=e.target.value;runProbe()};
 document.querySelectorAll('[data-probe-km]').forEach(b=>b.onclick=()=>{state.probeRadiusKm=+b.dataset.probeKm;runProbe()});
 $('runSupplyProbe').onclick=()=>runProbe(false);
 $('findCorridorPeers').onclick=()=>{
  const match=state.corridors.find(c=>c.sku===state.probeSku)||state.corridors[0];
  state.activeCorridorId=match.id;state.zoomTier='district';renderAll();
  toast('已定位到匹配品类的同路走廊：'+match.name)
 };
 $('newCorridorBtn').onclick=openNewCorridorDialog;
 $('probeCounters').onclick=e=>{const b=e.target.closest('[data-probe-tier]');if(b)openProbeList(b.dataset.probeTier)};
 $('probeOutRadiusBtn').onclick=()=>openProbeList('out');
 $('probeFaultBtn').onclick=()=>{
  state.probeFaultMode=state.probeFaultMode==='none'?'partial':state.probeFaultMode==='partial'?'all':'none';
  runProbe(true)
 };
 $('corridorList').onclick=e=>{
  const b=e.target.closest('[data-cid]');if(!b)return;
  state.activeCorridorId=b.dataset.cid;state.selectedNodeId=myMember(activeCorridor())?.id||'D';
  state.probeSku=activeCorridor().sku;runProbe(true);renderAll()
 };
 $('corridorQuickN').onclick=e=>{
  const b=e.target.closest('[data-corridor-n]');if(!b)return;
  const n=+b.dataset.corridorN,c=activeCorridor();
  c.members.forEach((m,i)=>{m.active=i<n});
  bumpVersion(c,'参与店数调整为 '+n+' 家');renderAll()
 };
 $('corridorResetDemo').onclick=()=>{
  state.corridors=makeInitialCorridors();state.activeCorridorId='C01';
  state.includeReturn=false;state.delayTest=false;state.selectedNodeId='D';
  state.probeSku='milk';state.probeRadiusKm=5;state.probeFaultMode='none';
  state.ledger=ce.createLedger({'wh-th-cold':30,'wh-zj-milk':48,'wh-th-pack1':120,'wh-th-pack2':80});
  runProbe(true);renderAll();toast('已恢复 8 店牛奶集采演练示例')
 };
 const setMyQty=val=>{
  const c=activeCorridor(),mine=myMember(c);if(!mine)return;
  const n=Math.max(0,Math.min(50,Math.round(val)));
  if(mine.qty===n)return;
  mine.qty=n;mine.active=n>0;
  bumpVersion(c,'本店报量调整为 '+n+' 箱');runProbe(true);renderAll()
 };
 $('myQtyMinus').onclick=()=>setMyQty((myMember(activeCorridor())?.qty||0)-1);
 $('myQtyPlus').onclick=()=>setMyQty((myMember(activeCorridor())?.qty||0)+1);
 $('myQtyInput').oninput=e=>{if(e.target.value!==''&&e.target.validity.valid)setMyQty(+e.target.value)};
 $('myCapInput').oninput=e=>{
  const c=activeCorridor(),mine=myMember(c);if(!mine)return;
  mine.capFen=e.target.value===''?null:Math.round(+e.target.value*100);renderAll()
 };
 $('myBaselineInput').oninput=e=>{
  const c=activeCorridor(),mine=myMember(c);if(!mine)return;
  mine.baselineFen=e.target.value===''?null:Math.round(+e.target.value*100);renderAll()
 };
 $('corridorSplitMode').onchange=e=>{
  const c=activeCorridor();c.splitMode=e.target.value;
  bumpVersion(c,'共享运费分摊方式调整为'+(c.splitMode==='qty'?'按箱数占比':'按不同门店均摊'));renderAll()
 };
 $('corridorMemberList').onclick=e=>{
  const b=e.target.closest('[data-toggle-member]');if(b)toggleMember(b.dataset.toggleMember)
 };
 $('corridorZoomTabs').onclick=e=>{
  const b=e.target.closest('[data-zoom-tier]');if(!b)return;
  state.zoomTier=b.dataset.zoomTier;
  if(state.mapEngine==='amap'&&cMap)cMap.setZoom(state.zoomTier==='city'?11:state.zoomTier==='street'?16.5:13.8,true);
  renderAll()
 };
 $('corridorRangePills').onclick=e=>{
  const b=e.target.closest('[data-view-km]');if(!b)return;
  state.viewKm=+b.dataset.viewKm;
  if(state.mapEngine==='amap'&&cMap)cMap.setZoom(state.viewKm===1?15.2:state.viewKm===3?13.8:12.8,true);
  renderMap()
 };
 $('corridorMapEngine').onclick=e=>{
  const b=e.target.closest('[data-map-engine]');if(!b)return;
  state.mapEngine=b.dataset.mapEngine;cMapErr='';renderMap()
 };
 $('corridorSubTabs').onclick=e=>{
  const b=e.target.closest('[data-subtab]');if(!b)return;
  state.subTab=b.dataset.subtab;renderAll()
 };
 $('toggleReturnLeg').onchange=e=>{state.includeReturn=e.target.checked;renderAll()};
 $('toggleDelayTest').onchange=e=>{state.delayTest=e.target.checked;renderAll()};
 $('corridorQuoteList').onclick=e=>{
  const b=e.target.closest('[data-qid]');if(!b)return;
  const c=activeCorridor();if(c.activeQuoteId===b.dataset.qid)return;
  c.activeQuoteId=b.dataset.qid;
  bumpVersion(c,'切换供应商报价方案');renderAll()
 };
 $('corridorTruckFee').oninput=e=>{
  if(e.target.value===''||!e.target.validity.valid)return;
  const c=activeCorridor(),q=activeQuote(c);
  q.truckFeeFen=Math.round(+e.target.value*100);
  bumpVersion(c,'调整整车配送费');renderAll()
 };
 $('corridorExtraFee').oninput=e=>{
  if(e.target.value===''||!e.target.validity.valid)return;
  const c=activeCorridor(),mine=myMember(c);if(!mine)return;
  mine.extraFeeFen=Math.round(+e.target.value*100);
  bumpVersion(c,'调整本店专属附加费');renderAll()
 };
 $('openSupplierQuote').onclick=openSupplierQuoteDialog;
 $('openAllStoreBills').onclick=openAllStoreBillsDialog;
 $('openInventoryRace').onclick=openInventoryRaceDialog;
 $('mobJumpBill').onclick=()=>$('corridorBillAnchor').scrollIntoView({block:'start',behavior:'smooth'});

 let initialized=false;
 return {
  enter(){
   syncPoolMode();
   if(!initialized){initialized=true;runProbe(true)}
   renderAll()
  },
  leave(){}
 }
}
const scene=createSiteScene();
const tripHall=createHall();
const corridorWorkbench=createCorridorWorkbench();
reset();
if(qyLanding)loadEmbeddedQianyu(sampleQianyu(true));
openView(location.hash.slice(1)||(qyLanding?'insight':'home'));
syncQianyuWorkbench();
setInterval(()=>{if(current==='find'&&!$('modal').open&&!$('results').contains(document.activeElement)&&!$('routeStatus')?.textContent)render()},60000);
