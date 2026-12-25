import {industries,units,valid,FRESH,REPLY_WINDOW} from './core.mjs';
const $=id=>document.getElementById(id),main=$('main'),sheet=$('sheet');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const statusName={online:'接单中',busy:'忙碌',offline:'已打烊'};
const modeName={walking:'步行来取',bicycling:'骑行来取',driving:'开车来取'};
let me=null,stats=null,offers=[],skus=[],tab='orders',offset=0,timer,known=null,audio,filter='all',query='',painted='';
const now=()=>Date.now()+offset;
const clock=t=>new Date(t).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});
const left=t=>{const s=Math.max(0,Math.ceil((t-now())/1000));return s>=3600?Math.floor(s/3600)+' 小时 '+Math.floor(s%3600/60)+' 分':Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
const pref=(k,v)=>{try{if(v===undefined)return localStorage.getItem('pulian.merchant.'+k)==='1';localStorage.setItem('pulian.merchant.'+k,v?'1':'0')}catch{return false}};
for(const k of ['large','contrast'])document.documentElement.classList.toggle(k,!!pref(k));

let toastTimer;
function toast(s){$('toast').textContent=s;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2800)}
async function api(method,path,data){
 let r;
 try{r=await fetch('/merchant/'+path,{method,headers:data||method!=='GET'?{'Content-Type':'application/json'}:{},body:method==='GET'?undefined:JSON.stringify(data||{})})}
 catch{throw Object.assign(Error('网络断开，请重试'),{offline:true})}
 const d=await r.json().catch(()=>({error:'服务没有正常响应'}));
 if(r.status===401&&me){me=null;clearTimeout(timer);if(sheet.open)sheet.close();loginView()}
 if(!r.ok)throw Object.assign(Error(d.error),{code:r.status});
 if(d.now)offset=d.now-Date.now();
 return d
}
// 所有提交共用：防重复点击，错误就地显示。
async function run(btn,fn,err){
 if(btn?.disabled)return;if(btn)btn.disabled=true;if(err)err.textContent='';
 try{await fn()}catch(e){if(err?.isConnected)err.textContent=e.message;else toast(e.message)}finally{if(btn)btn.disabled=false}
}
function open(title,html){
 sheet.innerHTML='<div class="sheethead"><h2 id="sheetTitle">'+esc(title)+'</h2><button class="quiet" data-close aria-label="关闭">关闭</button></div>'+html;
 sheet.querySelector('[data-close]').onclick=()=>sheet.close();
 if(!sheet.open)sheet.showModal();sheet.scrollTop=0
}
sheet.onclick=e=>{if(e.target===sheet){const r=sheet.getBoundingClientRect();if(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right)sheet.close()}};
const errLine='<p class="err" role="alert"></p>';
const onForm=(fn)=>{const f=(sheet.open?sheet:main).querySelector('form');f.onsubmit=e=>{e.preventDefault();run(f.querySelector('[type=submit]'),()=>fn(f,Object.fromEntries(new FormData(f))),f.querySelector('.err'))};return f};
const num=v=>v===''||v===undefined?null:Number(v);

/* ---------- 登录和建档 ---------- */
function loginView(){
 $('dock').hidden=$('pill').hidden=true;$('shop').textContent='商家工作台';painted='';
 main.innerHTML='<form class="card auth"><h1>登录工作台</h1><p class="sub">试点期凭邀请登录，编号和口令由铺链通提供。</p><label>商家编号<input name="id" autocomplete="username" autocapitalize="characters" required></label><label>口令<input name="code" type="password" autocomplete="current-password" required></label>'+errLine+'<button class="primary" type="submit">登录</button></form>';
 onForm(async(f,d)=>{me=(await api('POST','auth/login',d)).me;known=null;await start()})
}
function profileForm(first){
 const p=first?{...me,p:['','']}:me;
 return '<form class="'+(first?'card auth':'')+'">'+(first?'<h1>三分钟开张</h1><p class="sub">先填门店资料，下一步勾选常备品。</p>':'')+
 '<div class="two"><label>身份<select name="kind" '+(first?'':'disabled')+'>'+['商家','个人'].map(k=>'<option '+(p.kind===k?'selected':'')+'>'+k+'</option>').join('')+'</select></label>'+
 '<label>主营行业<select name="industry">'+industries.map((x,i)=>'<option value="'+i+'" '+(p.industry===i?'selected':'')+'>'+x.name+'</option>').join('')+'</select></label></div>'+
 '<label>店名<input name="name" maxlength="64" required value="'+esc(p.name)+'"></label>'+
 '<div><label>在高德上找位置<input name="q" placeholder="城市和店名或地标" maxlength="48"></label><div class="row" style="margin-top:8px"><button type="button" id="find">查找</button></div><div class="list" id="places"></div></div>'+
 '<div class="two"><label>高德经度<input name="lng" inputmode="decimal" required value="'+p.p[0]+'"></label><label>高德纬度<input name="lat" inputmode="decimal" required value="'+p.p[1]+'"></label></div>'+
 '<label>交接点<input name="place" maxlength="100" value="'+esc(p.place)+'" placeholder="如 五金区 A 口 12 档"></label><p class="sub">个人请填公共地点，不要填家庭住址。</p>'+
 '<div class="two"><label>默认备货分钟<input name="prep" type="number" min="0" max="1440" required value="'+p.prep+'"></label><label>营业时间<input name="hours" maxlength="40" value="'+esc(p.hours)+'" placeholder="08:30-18:00"></label></div>'+
 '<label>联系电话（可不填）<input name="phone" type="tel" value="'+esc(p.phone)+'"></label>'+
 '<label>谁能看到电话<select name="phonePolicy">'+[['after_hold','买方确认留货后'],['public','所有买方'],['none','不展示']].map(([v,t])=>'<option value="'+v+'" '+(p.phonePolicy===v?'selected':'')+'>'+t+'</option>').join('')+'</select></label>'+
 '<label class="check"><input type="checkbox" name="permission" required>我有权使用以上资料</label>'+errLine+'<button class="primary" type="submit">'+(first?'下一步':'保存')+'</button></form>'
}
function bindProfile(done){
 let poi=me.poiId;
 const f=onForm(async(f,d)=>{
  const p=[Number(d.lng),Number(d.lat)];if(!valid(p))throw Error('请核对高德坐标，或先在上面查找位置');
  me=(await api('PUT','profile',{...d,kind:d.kind||me.kind,p,poiId:poi,industry:+d.industry,prep:num(d.prep),permission:d.permission==='on'})).me;await done()
 });
 for(const k of ['lng','lat'])f[k].oninput=()=>poi='';
 const search=()=>run(f.querySelector('#find'),async()=>{
  const {items}=await api('GET','places?q='+encodeURIComponent(f.q.value.trim()));const box=f.querySelector('#places');
  box.innerHTML=items.length?items.map((x,i)=>'<div><span>'+esc(x.name)+'<br><span class="sub">'+esc(x.area)+'</span></span><button type="button" data-i="'+i+'">选这里</button></div>').join(''):'<p class="sub">没有找到，换个说法或手动填坐标</p>';
  box.onclick=e=>{const x=items[e.target.dataset.i];if(!x)return;f.lng.value=x.p[0];f.lat.value=x.p[1];if(!f.place.value)f.place.value=x.name;poi=x.id;box.innerHTML='<p class="sub">已选 '+esc(x.name)+'</p>'}
 },f.querySelector('.err'));
 f.querySelector('#find').onclick=search;f.q.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();search()}}
}
function setup(){
 $('dock').hidden=$('pill').hidden=true;
 if(me.role!=='owner'){main.innerHTML='<div class="card auth"><h1>等老板建档</h1><p>请让老板先登录，填好门店资料。</p></div>';return}
 main.innerHTML=profileForm(true);
 bindProfile(async()=>{
  const list=industries[me.industry].items;
  main.innerHTML='<form class="card auth"><h1>店里常备哪些</h1><p class="sub">勾上现在有货的，数量之后再改。</p>'+list.map(([n,u],i)=>'<label class="check"><input type="checkbox" name="s'+i+'">'+esc(n)+'（'+u+'）</label>').join('')+errLine+'<button class="primary" type="submit">开始接单</button></form>';
  onForm(async(f,d)=>{
   const items=list.filter((_,i)=>d['s'+i]).map(([name,unit])=>({name,unit}));
   if(items.length)await api('POST','skus/batch',{items});
   me=(await api('PUT','status',{status:'online'})).me;await start();toast('开张了，可以接单')
  })
 })
}

/* ---------- 急单 ---------- */
const mine=s=>offers.filter(o=>s.includes(o.status));
function orderCard(o){
 const head='<div class="spec">'+esc(o.mat)+' <span>× '+o.qty+' '+esc(o.unit)+'</span></div>';
 const tags=[clock(o.deadline)+' 前要',o.km+' km',modeName[o.mode]].map(t=>'<span class="tag">'+t+'</span>').join('')+(o.noShow>=2?'<span class="tag warn">'+o.noShow+' 次留货未取</span>':'');
 const got=o.reply&&o.status!=='out'?'<p class="sub">你回复了 '+(o.reply.alt?esc(o.reply.alt)+' ':'')+o.reply.qty+' '+esc(o.unit)+(o.reply.price?'，'+esc(o.reply.price):'')+'，备货 '+o.reply.prep+' 分钟</p>':'';
 if(o.status==='pending')return '<article class="card urgent" data-offer="'+o.id+'"><div class="count"><span>请回复</span><b class="num" data-left="'+o.expiresAt+'">'+left(o.expiresAt)+'</b></div><div class="bar"><i data-bar="'+o.expiresAt+'"></i></div>'+head+'<div class="meta">'+tags+'</div>'+(o.sku?'<p class="sub">店里登记 '+esc(o.sku.name)+'，'+(o.sku.qty===null?'数量未填':o.sku.qty+' '+esc(o.sku.unit))+'</p>':'')+'<div class="acts"><button class="primary" data-reply="available">有货可留</button><button data-reply="partial">部分/替代</button><button data-reply="out">无货</button></div></article>';
 if(o.status==='held')return '<article class="card heldcard" data-offer="'+o.id+'"><div class="count"><span class="tag ok">买方会来取</span><span class="num sub">还留 <span data-left="'+o.holdUntil+'">'+left(o.holdUntil)+'</span></span></div>'+head+got+'<button class="good" data-verify>输入核销码交货</button></article>';
 return '<article class="card" data-offer="'+o.id+'"><span class="tag">等买方确认，留到 '+clock(o.holdUntil)+'</span>'+head+got+'</article>'
}
const endName={out:'已回无货',timeout:'超时未回',picked:'已交货',hold_expired:'留货未取',cancelled:'已取消'};
function ordersView(){
 const a=mine(['pending']),b=mine(['held']),c=mine(['available','partial']),d=offers.filter(o=>endName[o.status]).slice(0,30);
 const part=(t,l,fn)=>l.length?'<div class="group"><h2>'+t+'</h2><span class="sub">'+l.length+'</span></div>'+fn(l):'';
 const cards=l=>'<div class="grid">'+l.map(orderCard).join('')+'</div>';
 return '<div class="head"><h1>急单</h1><button data-sound>'+(audio?'提示音已开':'开启提示音')+'</button></div>'+
 (me.autoBusy?'<p class="banner">连续 3 单没回复，已暂停派单。点右上角可以重新接单。</p>':'')+
 (a.length+b.length+c.length?part('待回复',a,cards)+part('待取货',b,cards)+part('等买方确认',c,cards):'<div class="card empty"><h2>'+(me.status==='online'?'暂时没有急单':'现在没有接单')+'</h2><p class="sub">'+(me.status==='online'?'有新单会响铃，开着这个页面就行。':'点右上角改成接单中。')+'</p></div>')+
 part('最近 7 天',d,l=>'<div class="card list">'+l.map(o=>'<div><span>'+esc(o.mat)+' × '+o.qty+' '+esc(o.unit)+'<br><span class="sub">'+new Date(o.sentAt).toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'})+' '+clock(o.sentAt)+'</span></span><span class="tag '+(o.status==='picked'?'ok':'')+'">'+endName[o.status]+'</span></div>').join('')+'</div>')
}
function replySheet(o,type){
 const post=async d=>{await api('POST','inquiries/'+o.id+'/reply',d);sheet.close();toast('已回复');await poll()};
 const title=o.mat+' × '+o.qty+' '+o.unit;
 if(type==='out'){
  open('回复无货','<form><p>'+esc(title)+'</p>'+(o.sku?'<label class="check"><input type="checkbox" name="mark" checked>同时标为今天缺货</label>':'')+errLine+'<button class="primary" type="submit">确认无货</button></form>');
  return onForm((f,d)=>post({type,markOut:d.mark==='on'}))
 }
 const prep=o.sku?.prep??me.prep;
 open(type==='partial'?'部分有货或替代':'有货可留','<form><p>'+esc(title)+'</p>'+
 (type==='partial'?'<label>能给的数量（'+esc(o.unit)+'）<input name="qty" type="number" inputmode="numeric" min="1" required></label><label>规格不同时写清实际规格<input name="alt" maxlength="100" placeholder="如 M3×12 内六角螺丝"></label>':'')+
 '<div class="two"><label>备货分钟<input name="prep" type="number" inputmode="numeric" min="0" max="1440" required value="'+prep+'"></label><label>留多久<select name="hold">'+[15,30,60,120].map(n=>'<option value="'+n+'" '+(n===30?'selected':'')+'>'+n+' 分钟</option>').join('')+'</select></label></div>'+
 '<label>参考价（可不填）<input name="price" maxlength="30"></label><label>备注（可不填）<input name="note" maxlength="100"></label>'+errLine+'<button class="primary" type="submit">发给买方</button></form>');
 onForm((f,d)=>post({type,prep:num(d.prep),holdMin:+d.hold,price:d.price,note:d.note,...(type==='partial'?{qty:num(d.qty),alt:d.alt}:{})}))
}
function verifySheet(o){
 open('核对取货','<form><p>'+esc(o.reply.alt||o.mat)+' × '+o.reply.qty+' '+esc(o.unit)+'</p><label>买方手机上的 4 位核销码<input class="code" name="code" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" required></label>'+errLine+'<button class="good" type="submit">确认交货</button></form>');
 const f=onForm(async(f,d)=>{await api('POST','inquiries/'+o.id+'/verify',{code:d.code});sheet.close();toast('已交货');await poll()});f.code.focus()
}

/* ---------- 现货 ---------- */
function freshTag(s){
 if(s.expiresAt&&s.expiresAt<=now())return '<span class="tag warn">已过期下架</span>';
 if(s.status==='out')return '<span class="tag">今天缺货</span>';
 const m=Math.max(0,Math.floor((now()-s.confirmedAt)/60000));
 return now()-s.confirmedAt<=FRESH?'<span class="tag ok">'+(m?m+' 分钟前确认':'刚刚确认')+'</span>':'<span class="tag warn">该确认了</span>'
}
function stockView(){
 const list=skus.filter(s=>(filter==='all'||(filter==='out'?s.status==='out':s.status!=='out'&&now()-s.confirmedAt>FRESH))&&s.name.toLowerCase().includes(query.toLowerCase()));
 const own=me.role==='owner';
 return '<div class="head"><h1>现货</h1><div class="row">'+(own?'<button data-add>添加</button><button data-import>批量导入</button>':'')+'</div></div>'+
 '<button class="good wide" data-fresh>都还有货，一键确认</button><p class="sub" style="margin:8px 0 14px">只更新标为有货的，同时开始接单。</p>'+
 '<input class="search" type="search" id="query" aria-label="搜索物料" placeholder="搜索物料" value="'+esc(query)+'">'+
 '<div class="seg" style="margin-bottom:14px">'+[['all','全部'],['stale','该确认'],['out','缺货']].map(([k,t])=>'<button data-filter="'+k+'" aria-pressed="'+(filter===k)+'">'+t+'</button>').join('')+'</div>'+
 (list.length?'<div class="grid">'+list.map(s=>'<article class="card" data-sku="'+s.id+'"><div class="count"><h3>'+esc(s.name)+'</h3>'+(own?'<button class="quiet" data-edit>编辑</button>':'')+'</div><div class="meta">'+freshTag(s)+'<span class="tag">'+(s.qty===null?'数量未填':s.qty+' '+esc(s.unit))+'</span>'+(s.price?'<span class="tag">'+esc(s.price)+'</span>':'')+'</div><div class="seg">'+[['in_stock','有货','on'],['low','不多',''],['out','缺货','no']].map(([k,t,c])=>'<button class="'+c+'" data-stock="'+k+'" aria-pressed="'+(s.status===k)+'">'+t+'</button>').join('')+'</div></article>').join('')+'</div>':'<div class="card empty"><h2>'+(skus.length?'没有符合的物料':'还没有物料')+'</h2><p class="sub">'+(skus.length?'换个筛选看看。':'先加最常被急找的十来种。')+'</p></div>')
}
const loadSkus=async()=>{skus=(await api('GET','skus')).skus;paint(true)};
const localTime=t=>{const d=new Date(t-new Date(t).getTimezoneOffset()*60000);return d.toISOString().slice(0,16)};
function skuSheet(s){
 open(s?'编辑物料':'添加物料','<form><label>品名和型号<input name="name" maxlength="100" required value="'+esc(s?.name)+'" placeholder="如 M3×10 内六角螺丝"></label><div class="two"><label>单位<input name="unit" list="units" maxlength="6" required value="'+esc(s?.unit)+'"></label><label>数量（可不填）<input name="qty" type="number" inputmode="numeric" min="0" max="10000000" value="'+(s?.qty??'')+'"></label></div><datalist id="units">'+units.map(u=>'<option value="'+u+'">').join('')+'</datalist><div class="two"><label>备货分钟<input name="prep" type="number" inputmode="numeric" min="0" max="1440" value="'+(s?.prep??'')+'" placeholder="默认 '+me.prep+'"></label><label>参考价<input name="price" maxlength="30" value="'+esc(s?.price)+'"></label></div>'+
 (me.kind==='个人'?'<label>自动下架时间（最长 7 天）<input name="expires" type="datetime-local" required value="'+localTime(s?.expiresAt>now()?s.expiresAt:now()+86400000)+'"></label>':'')+errLine+'<button class="primary" type="submit">保存</button>'+(s?'<button type="button" class="quiet danger" id="del">删除这条</button>':'')+'</form>');
 const f=onForm(async(f,d)=>{
  await api(s?'PUT':'POST',s?'skus/'+s.id:'skus',{name:d.name,unit:d.unit,qty:num(d.qty),prep:num(d.prep),price:d.price,status:s?.status||'in_stock',...(d.expires?{expires:new Date(d.expires).getTime()}:{})});
  sheet.close();toast('已保存');await loadSkus()
 });
 if(s){let sure=false;f.querySelector('#del').onclick=e=>{if(!sure){sure=true;e.target.textContent='再点一次确认删除';return}run(e.target,async()=>{await api('DELETE','skus/'+s.id);sheet.close();await loadSkus()},f.querySelector('.err'))}}
}
// 与主项目 csv() 一样支持制表符、逗号和双引号，额外要求单位列。
export function parseTable(text){
 text=text.replace(/^\ufeff/,'').trim();if(!text)throw Error('请粘贴表格');
 const sep=text.split(/\r?\n/)[0].includes('\t')?'\t':',',lines=[];let line=[],cell='',quoted=false;
 for(let i=0;i<=text.length;i++){const c=text[i]??'\n';
  if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++}else quoted=!quoted}
  else if(!quoted&&(c===sep||c==='\n')){line.push(cell.trim());cell='';if(c==='\n'){if(line.some(Boolean))lines.push(line);line=[]}}
  else cell+=c}
 if(quoted)throw Error('双引号没有成对');
 const head=lines.shift(),at=(...n)=>head.findIndex(h=>n.includes(h)),col={name:at('物料规格','品名','品名规格'),unit:at('单位'),qty:at('可供数量','数量'),prep:at('备货分钟'),price:at('参考价')};
 if(col.name<0||col.unit<0)throw Error('第一行要有 物料规格 和 单位 两列');
 if(!lines.length||lines.length>300)throw Error('每次请导入 1 至 300 条');
 return lines.map((r,i)=>{const v=k=>col[k]<0?'':(r[col[k]]||'').replace(/^'(?=[=+@-])/,'');
  if(!v('name')||!v('unit'))throw Error('第 '+(i+2)+' 行缺少品名或单位');
  for(const k of ['qty','prep'])if(v(k)&&!/^\d+$/.test(v(k)))throw Error('第 '+(i+2)+' 行的数量和分钟请填整数');
  return {name:v('name'),unit:v('unit'),qty:num(v('qty')),prep:num(v('prep')),price:v('price')}})
}
function importSheet(){
 open('批量导入','<form><p class="sub">从 Excel 复制带表头的行粘贴进来。需要“物料规格”和“单位”两列，可加“可供数量”“备货分钟”“参考价”。同名同单位的会更新。</p><label>选择 CSV 文件<input type="file" id="file" accept=".csv,.tsv,.txt"></label><label>或直接粘贴<textarea name="text" rows="6"></textarea></label>'+errLine+'<button class="primary" type="submit">导入</button></form>');
 const f=onForm(async(f,d)=>{const r=await api('POST','skus/batch',{items:parseTable(d.text)});sheet.close();toast('导入了 '+r.count+' 条');await loadSkus()});
 f.querySelector('#file').onchange=async e=>{const x=e.target.files[0];if(!x)return;if(x.size>300000){f.querySelector('.err').textContent='文件太大，限 300 KB';return}f.text.value=await x.text()}
}

/* ---------- 店铺 ---------- */
const rate=(a,b)=>b?Math.round(a/b*100)+'%':'—';
function shopView(){
 const own=me.role==='owner',s=stats||{};
 return '<div class="head"><h1>店铺</h1><span class="sub">最近 7 天</span></div><div class="stats">'+[['收到急单',s.total??0],['2 分钟回复率',rate(s.replied,s.settled)],['买方留货',s.held??0],['已交货',s.picked??0]].map(([t,v])=>'<div class="card"><span class="sub">'+t+'<b class="num" style="color:var(--ink)">'+v+'</b></span></div>').join('')+'</div>'+
 '<div class="group"><h2>门店</h2></div><div class="card list"><div><span>'+esc(me.name)+'<br><span class="sub">'+esc(me.place||'未填交接点')+'</span></span>'+(own?'<button data-profile>修改</button>':'')+'</div>'+
 (own?'<div><span>群机器人提醒<br><span class="sub">'+(me.hasWebhook?'已绑定，锁屏也能收到':'没绑定时，关掉页面就收不到急单')+'</span></span><button data-hook>'+(me.hasWebhook?'管理':'绑定')+'</button></div>':'')+'</div>'+
 '<div class="group"><h2>显示</h2></div><div class="card list"><label class="check"><span>强光高对比</span><input type="checkbox" data-pref="contrast" '+(pref('contrast')?'checked':'')+'></label><label class="check"><span>放大文字</span><input type="checkbox" data-pref="large" '+(pref('large')?'checked':'')+'></label></div>'+
 '<div class="row" style="margin-top:20px">'+(own?'<button data-export>导出本店数据</button>':'')+'<button data-logout>退出登录</button></div>'
}
function hookSheet(){
 open('群机器人提醒','<form><p class="sub">在企业微信、钉钉或飞书群里添加自定义机器人，把地址粘贴到这里。机器人要求关键词时填 铺链通。</p><label>机器人地址<input name="url" type="url" autocomplete="off" placeholder="'+(me.hasWebhook?'已保存，填新地址可替换':'https://')+'"></label>'+errLine+'<button class="primary" type="submit">保存并测试</button>'+(me.hasWebhook?'<button type="button" id="off" class="quiet danger">解除绑定</button>':'')+'</form>');
 const f=onForm(async(f,d)=>{
  if(d.url)me.hasWebhook=(await api('PUT','webhook',{url:d.url})).hasWebhook;
  await api('POST','webhook/test');sheet.close();toast('测试消息已发到群里');paint(true)
 });
 if(me.hasWebhook)f.querySelector('#off').onclick=e=>run(e.target,async()=>{await api('PUT','webhook',{url:''});me.hasWebhook=false;sheet.close();paint(true)},f.querySelector('.err'))
}

/* ---------- 外壳 ---------- */
function pillView(){
 const n=mine(['pending']).length,p=$('pill');p.hidden=false;p.className='pill glass '+(n?'wait':me.status);
 p.textContent=n?n+' 单待回复':statusName[me.status];$('badge').hidden=!n;$('badge').textContent=n;
 document.title=(n?'('+n+') ':'')+'铺链通 · 商家工作台'
}
$('pill').onclick=()=>{
 if(mine(['pending']).length&&tab!=='orders')return go('orders');
 open('营业状态','<div class="stack"><div class="seg">'+Object.entries(statusName).map(([k,t])=>'<button data-s="'+k+'" aria-pressed="'+(me.status===k)+'">'+t+'</button>').join('')+'</div><p class="sub">忙碌时买方看得到你，但不能发急单。</p><button class="good" id="all">都还有货，一键确认并接单</button>'+errLine+'</div>');
 const err=sheet.querySelector('.err');
 sheet.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>run(b,async()=>{me=(await api('PUT','status',{status:b.dataset.s})).me;sheet.close();toast(statusName[me.status]);paint(true)},err));
 sheet.querySelector('#all').onclick=e=>run(e.target,async()=>{await refreshAll();sheet.close()},err)
};
async function refreshAll(){const r=await api('POST','skus/confirm-all');me=r.me;toast('确认了 '+r.count+' 种，正在接单');await loadSkus()}
function paint(force){
 if(!me?.ready)return;
 pillView();$('shop').textContent=me.name+(me.role==='staff'?' · 店员':'');
 const html=tab==='orders'?ordersView():tab==='stock'?stockView():shopView();
 // 倒计时文字由 tick 更新，这里忽略它，避免每次轮询重画。
 const key=tab+html.replace(/(data-left="\d+">)[^<]*/g,'$1');
 if(force||key!==painted){painted=key;main.innerHTML=html;tick()}
 document.querySelectorAll('#dock button').forEach((b,i)=>{const on=b.dataset.tab===tab;if(on){b.setAttribute('aria-current','page');$('drop').style.transform='translateX('+i*100+'%)'}else b.removeAttribute('aria-current')})
}
function go(t){tab=t;paint(true);scrollTo(0,0);if(t==='stock')loadSkus().catch(e=>toast(e.message));if(t==='shop')api('GET','me').then(d=>{me=d.me;stats=d.stats;paint()}).catch(e=>toast(e.message))}
$('dock').onclick=e=>{const b=e.target.closest('[data-tab]');if(b)go(b.dataset.tab)};
main.oninput=e=>{if(e.target.id==='query'){query=e.target.value;const at=e.target.selectionStart;if(e.isComposing)return;paint(true);$('query').focus();$('query').setSelectionRange(at,at)}};
main.addEventListener('compositionend',e=>{if(e.target.id==='query'){query=e.target.value;paint(true);$('query').focus()}});
main.onchange=e=>{const k=e.target.dataset.pref;if(k){pref(k,e.target.checked);document.documentElement.classList.toggle(k,e.target.checked)}};
main.onclick=e=>{
 const b=e.target.closest('button');if(!b||!me?.ready)return;const d=b.dataset;
 const o=offers.find(x=>x.id===b.closest('[data-offer]')?.dataset.offer),s=skus.find(x=>x.id===b.closest('[data-sku]')?.dataset.sku);
 if(d.reply)replySheet(o,d.reply);else if('verify' in d)verifySheet(o);
 else if('sound' in d){startSound();beep();paint(true)}
 else if(d.stock)run(b,async()=>{await api('PUT','skus/'+s.id+'/stock',{status:d.stock});await loadSkus()});
 else if(d.filter){filter=d.filter;paint(true)}
 else if('fresh' in d)run(b,refreshAll);else if('add' in d)skuSheet();else if('edit' in d)skuSheet(s);else if('import' in d)importSheet();
 else if('profile' in d){open('门店资料',profileForm(false));bindProfile(async()=>{sheet.close();toast('已保存');paint(true)})}
 else if('hook' in d)hookSheet();
 else if('export' in d)run(b,async()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(await api('GET','export'),null,1)],{type:'application/json'}));a.download='铺链通-本店数据.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)});
 else if('logout' in d)run(b,async()=>{await api('POST','auth/logout');me=null;clearTimeout(timer);loginView()})
};
function startSound(){try{audio??=new AudioContext();audio.resume();if('Notification' in window&&Notification.permission==='default')Notification.requestPermission().catch(()=>{})}catch{toast('这个浏览器不支持提示音')}}
function beep(){if(!audio)return;[0,.22,.44].forEach((t,i)=>{const o=audio.createOscillator(),g=audio.createGain(),at=audio.currentTime+t;o.frequency.value=i%2?1175:880;g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(.4,at+.02);g.gain.exponentialRampToValueAtTime(.0001,at+.18);o.connect(g).connect(audio.destination);o.start(at);o.stop(at+.2)})}
function tick(){
 document.querySelectorAll('[data-left]').forEach(x=>x.textContent=left(+x.dataset.left));
 document.querySelectorAll('[data-bar]').forEach(x=>x.style.transform='scaleX('+Math.max(0,Math.min(1,(x.dataset.bar-now())/REPLY_WINDOW))+')')
}
setInterval(tick,1000);
async function poll(){
 clearTimeout(timer);
 try{
  const d=await api('GET','inquiries');if(!me)return;
  me={...d.me};offers=d.offers;$('offline').hidden=true;
  const ids=mine(['pending']).map(o=>o.id),fresh=known&&ids.filter(x=>!known.has(x));known=new Set(ids);
  if(fresh?.length){beep();navigator.vibrate?.([200,100,200]);if(document.hidden&&'Notification' in window&&Notification.permission==='granted'){const o=offers.find(x=>x.id===fresh[0]);try{new Notification('急单 '+o.mat+' × '+o.qty+' '+o.unit,{body:'请在 2 分钟内回复',tag:o.id})}catch{}}}
  if(tab==='orders')paint();else pillView()
 }catch(e){if(e.offline||e.code>=500)$('offline').hidden=false}
 if(me?.ready){clearTimeout(timer);timer=setTimeout(poll,document.hidden?15000:6000)}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&me?.ready)poll()});
let lastY=0;addEventListener('scroll',()=>{const y=scrollY;if(Math.abs(y-lastY)>8){$('dock').classList.toggle('compact',y>lastY&&y>60);lastY=y}},{passive:true});
function jump(){
 const id=location.hash.match(/^#offer=([0-9a-f-]{36})$/)?.[1];if(!id||!me?.ready)return;
 if(tab!=='orders')go('orders');
 const card=main.querySelector('[data-offer="'+id+'"]');if(card)card.scrollIntoView({block:'center'});else toast('这单已经结束');
 history.replaceState(null,'',location.pathname)
}
addEventListener('hashchange',jump);
async function start(){
 if(!me.ready)return setup();
 $('dock').hidden=false;tab='orders';await poll();paint(true);jump()
}
try{const d=await api('GET','me');me=d.me;stats=d.stats;await start()}catch(e){if(e.code===401)loginView();else{main.innerHTML='<div class="card auth"><h1>暂时连不上</h1><p>'+esc(e.message)+'</p><button class="primary" id="again">重试</button></div>';$('again').onclick=()=>location.reload()}}
