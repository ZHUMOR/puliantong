// 买方联调页：验证接口和交互，确认后再移植到主站 #find。
const $=id=>document.getElementById(id),form=$('seek');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
let inquiry=null,items=[],offset=0,timer,ask={},shown='';
const now=()=>Date.now()+offset,clock=t=>new Date(t).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});
const left=t=>{const s=Math.max(0,Math.ceil((t-now())/1000));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
let tt;const toast=s=>{$('toast').textContent=s;$('toast').classList.add('show');clearTimeout(tt);tt=setTimeout(()=>$('toast').classList.remove('show'),3000)};
async function api(path,data){
 let r;try{r=await fetch(path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})}catch{throw Error('网络断开，请重试')}
 const d=await r.json().catch(()=>({error:'服务没有正常响应'}));
 if(!r.ok)throw Object.assign(Error(d.error),d,{code:r.status});
 if(d.now)offset=d.now-Date.now();return d
}
const tier={live:x=>['ok','认证现货 · '+(x.age?x.age+' 分钟前确认':'刚刚确认')],ask:()=>['ok','在线可核，先问一下'],stale:()=>['warn','库存很久没确认'],busy:()=>['warn','店里正忙，暂不接急单'],closed:x=>['',x.stock==='out'?'今天缺货':'已打烊']};
function paintFound(){
 const active=inquiry?.status==='searching',waiting=active&&inquiry.offers.some(o=>o.status==='pending'),held=inquiry?.status==='held';
 $('found').innerHTML=items.map((x,i)=>{const [c,t]=tier[x.tier](x),can=['live','ask','stale'].includes(x.tier)&&!waiting&&!held;
  return '<article class="card"><div><h2>'+esc(x.name)+'</h2><p class="sub">'+esc(x.place)+'</p></div><div class="spec" style="font-size:1.05rem">'+esc(x.mat)+'</div><div class="meta"><span class="tag '+c+'">'+t+'</span>'+(x.exact?'':'<span class="tag warn">请核对规格</span>')+'<span class="tag">'+x.km+' km，约 '+x.eta+' 分钟</span><span class="tag">'+(x.qty===null?'数量待核':'登记 '+x.qty+' '+esc(x.unit))+'</span></div><button data-i="'+i+'" '+(can?'class="primary"':'disabled')+'>'+(active?'也问这家':'问有没有货')+'</button></article>'}).join('')
}
const word={pending:'等商家回复',available:'有货，可以留',partial:'有差异，请核对',out:'没有货',timeout:'2 分钟没回复，换一家吧',held:'已留货',picked:'已取货',hold_expired:'留货时间已过',cancelled:'已取消'};
function paint(){
 const q=inquiry;if(!q){$('live').innerHTML='';shown='';return paintFound()}
 const open=['searching','held'].includes(q.status);
 const html='<div class="card '+(q.status==='held'?'heldcard':'')+'"><div class="spec">'+esc(q.mat)+' <span>× '+q.qty+' '+esc(q.unit)+'</span></div>'+q.offers.map(o=>'<div class="stack" data-offer="'+o.id+'"><div class="count"><h3>'+esc(o.name)+'</h3><span class="tag '+(['available','held','picked'].includes(o.status)?'ok':'')+'">'+word[o.status]+(o.status==='pending'?' <span class="num" data-left="'+o.expiresAt+'"></span>':'')+'</span></div>'+
  (o.reply&&['available','partial','held'].includes(o.status)?'<p>'+esc(o.reply.alt||q.mat)+' '+o.reply.qty+' '+esc(q.unit)+'，备货 '+o.reply.prep+' 分钟，留到 '+clock(o.holdUntil)+(o.reply.price?'，'+esc(o.reply.price):'')+(o.reply.note?'。'+esc(o.reply.note):'')+'</p>':'')+
  (o.status==='partial'?'<label class="check"><input type="checkbox" data-accept>'+(o.reply.alt?'规格不同，我要的是 '+esc(q.mat)+'，接受 '+esc(o.reply.alt):'我要 '+q.qty+' '+esc(q.unit)+'，接受只有 '+o.reply.qty+' '+esc(q.unit))+'</label>':'')+
  (q.status==='searching'&&['available','partial'].includes(o.status)?'<button class="good" data-hold>确认留货</button>':'')+
  (o.code?'<div class="code" aria-label="核销码">'+o.code+'</div><p class="sub">到 '+esc(o.place||o.name)+' 出示这 4 位码</p>':'')+(o.phone&&o.status==='held'?'<a href="tel:'+esc(o.phone)+'">拨打 '+esc(o.phone)+'</a>':'')+'</div>').join('<hr style="width:100%;border:0;border-top:1px solid var(--line)">')+
  (q.status==='picked'?'<p class="tag ok">交易完成</p>':q.status==='expired'?'<p class="tag warn">这次询单已过期</p>':'')+(open?'<button class="quiet" data-cancel>'+(q.status==='held'?'取消留货':'不找了')+'</button>':'')+'</div>';
 if(html!==shown){shown=html;$('live').innerHTML=html;tick();paintFound()}
}
const tick=()=>document.querySelectorAll('[data-left]').forEach(x=>x.textContent=left(+x.dataset.left));setInterval(tick,1000);
async function poll(){clearTimeout(timer);if(inquiry)try{inquiry=await api('/inquiry/'+inquiry.id);paint()}catch{}if(inquiry&&['searching','held'].includes(inquiry.status))timer=setTimeout(poll,3000)}
form.onsubmit=async e=>{
 e.preventDefault();const d=Object.fromEntries(new FormData(form)),err=form.querySelector('.err');err.textContent='';
 ask={mat:d.mat.trim(),qty:+d.qty,unit:d.unit.trim(),deadlineMin:+d.deadline,mode:d.mode,origin:[+d.lng,+d.lat]};
 try{items=(await api('/market/verified',{origin:ask.origin,radiusKm:5,mat:ask.mat,mode:ask.mode})).items;paintFound();if(!items.length)err.textContent='5 公里内没有认证商家登记这种物料'}catch(x){err.textContent=x.message}
};
$('found').onclick=async e=>{
 const x=items[e.target.dataset.i];if(!x)return;e.target.disabled=true;
 try{inquiry=await api('/inquiry/create',{...ask,merchantId:x.merchantId,skuId:x.skuId,...(inquiry?.status==='searching'?{inquiryId:inquiry.id}:{})});paint();scrollTo(0,0)}catch(x){toast(x.message)}
 paintFound();poll()
};
$('live').onclick=async e=>{
 const b=e.target;if(b.tagName!=='BUTTON')return;b.disabled=true;
 try{
  if('cancel' in b.dataset)inquiry=await api('/inquiry/'+inquiry.id+'/cancel',{});
  else{const box=b.closest('[data-offer]'),data={offerId:box.dataset.offer,version:inquiry.version,accept:!!box.querySelector('[data-accept]')?.checked};
   try{inquiry=await api('/inquiry/'+inquiry.id+'/hold',data)}catch(x){if(x.need==='promise'&&confirm(x.message))inquiry=await api('/inquiry/'+inquiry.id+'/hold',{...data,promise:true});else throw x}}
  paint()
 }catch(x){toast(x.message);b.disabled=false}
 poll()
};
try{inquiry=(await api('/inquiry/current')).inquiry;if(inquiry){paint();poll()}}catch{}
