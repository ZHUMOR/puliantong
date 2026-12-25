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
