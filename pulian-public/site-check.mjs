// 同一套输入、里程与排名规则供本机服务和 Worker 使用。距离单位为公里。
const reject=(message,code=400)=>{throw Object.assign(Error(message),{code})};
const unavailable=()=>reject('高德未返回全部有效驾车路段，本次不生成路网排名。',503);
const km=(a,b)=>Math.hypot((a[0]-b[0])*111.32*Math.cos((a[1]+b[1])*Math.PI/360),(a[1]-b[1])*111.2);
const key=p=>p.map(v=>v.toFixed(6)).join(',');
export const sitePoint=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>70&&p[0]<140&&p[1]>0&&p[1]<56;

export function parseSiteCheck(text){
 let input;
 try{input=JSON.parse(text)}catch{reject('无法解析选址参数')}
 const {candidates,suppliers,radiusKm,goal}=input||{};
 if(!Array.isArray(candidates)||candidates.length<1||candidates.length>6)reject('请提供 1 至 6 个候选片区或备选铺位');
 if(!Array.isArray(suppliers)||suppliers.length<2||suppliers.length>25)reject('请提供 2 至 25 个供货点');
 if(!Number.isFinite(radiusKm)||radiusKm<.5||radiusKm>15||!['avg','max','cover'].includes(goal))reject('请检查补货半径和优化目标');
 const names=new Set();
 for(const c of candidates){
  if(!sitePoint(c?.p)||typeof c.label!=='string'||!c.label.trim()||c.label.length>32||names.has(c.label.trim()))reject('请检查候选片区的名称和坐标');
  names.add(c.label.trim())
 }
 for(const s of suppliers){
  if(!sitePoint(s?.p)||!Number.isInteger(s.freq)||s.freq<1||s.freq>999)reject('供货点坐标无效或周频次不在 1 至 999 之间')
 }
 return {candidates,suppliers,radiusKm,goal}
}

// 矩阵按候选点、供货点的输入顺序排列。每格为单程 [米, 秒]。
export function summarizeSiteCheck({candidates,suppliers,radiusKm,goal},matrix){
 const frequency=suppliers.reduce((n,s)=>n+s.freq,0);
 const rows=candidates.map(({label,p},index)=>{
  let lineKm=0,lineFarKm=0,lineHits=0,meters=0,roadMin=0,far=0,roadHits=0;
  suppliers.forEach((s,j)=>{
   const d=km(s.p,p),[m,sec]=matrix[index]?.[j]||[];
   if(!Number.isFinite(m)||!Number.isFinite(sec)||m<0||sec<0||((!m||!sec)&&d>=.02))unavailable();
   lineKm+=d*2*s.freq;lineFarKm=Math.max(lineFarKm,d);
   if(d<=radiusKm)lineHits+=s.freq;
   meters+=m*2*s.freq;roadMin+=Math.ceil(sec/60)*2*s.freq;far=Math.max(far,m);
   if(m<=radiusKm*1000)roadHits+=s.freq
  });
  return {label,index,lineKm,lineFarKm,lineCover:100*lineHits/frequency,roadKm:meters/1000,roadMin,roadFarKm:far/1000,roadCover:100*roadHits/frequency}
 });
 // 两列都使用本次复核的同一组供货点。完全同分保持候选顺序。
 const straight=(a,b)=>(goal==='avg'?a.lineKm-b.lineKm:goal==='max'?a.lineFarKm-b.lineFarKm:b.lineCover-a.lineCover)||
  Math.round(b.lineCover)-Math.round(a.lineCover)||a.lineKm-b.lineKm;
 const road=(a,b)=>goal==='avg'?a.roadKm-b.roadKm||a.roadMin-b.roadMin:
  goal==='max'?a.roadFarKm-b.roadFarKm:b.roadCover-a.roadCover||a.roadKm-b.roadKm;
 const lineFirst=rows.slice().sort(straight)[0];
 rows.sort(road).forEach((r,i)=>r.roadRank=i+1);
 const best=rows[0];
 return {rows,frequency,lineFirst:lineFirst.label,roadFirst:best.label,reversed:lineFirst!==best,
  savedKm:+(lineFirst.roadKm-best.roadKm).toFixed(3),savedMin:lineFirst.roadMin-best.roadMin}
}

export async function checkSite(input,distance){
 const matrix=[];
 let called=false;
 for(const {p} of input.candidates){
  const keys=input.suppliers.map(s=>km(s.p,p)<.02?null:key(s.p));
  const origins=[...new Set(keys.filter(Boolean))];
  const legs=new Map();
  if(origins.length){
   if(called)await new Promise(resolve=>setTimeout(resolve,280));
   called=true;
   const data=await distance({type:'1',origins:origins.join('|'),destination:key(p)});
   if(!Array.isArray(data?.results))unavailable();
   for(const row of data.results){
    if(![row?.origin_id,row?.distance,row?.duration].every(v=>(typeof v==='number'||typeof v==='string')&&/^\d+$/.test(v)))unavailable();
    const from=origins[Number(row.origin_id)-1];
    const m=Number(row?.distance),sec=Number(row?.duration);
    if(!from||legs.has(from)||(row.info!=null&&String(row.info)!=='0')||!Number.isSafeInteger(m)||!Number.isSafeInteger(sec)||m<=0||sec<=0)unavailable();
    legs.set(from,[m,sec])
   }
   if(legs.size!==origins.length)unavailable()
  }
  matrix.push(keys.map(k=>k===null?[0,0]:legs.get(k)))
 }
 return summarizeSiteCheck(input,matrix)
}
