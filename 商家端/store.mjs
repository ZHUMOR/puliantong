// 用 Node 自带 SQLite 模拟 D1 的 prepare / bind / first / all / run / batch。
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {codeHash,newCode} from './api.mjs';
import {norm} from './core.mjs';

export function openStore(file=':memory:'){
 const raw=new DatabaseSync(file);
 raw.exec('PRAGMA busy_timeout=3000');
 raw.exec('CREATE TABLE IF NOT EXISTS trip_usage (bucket TEXT PRIMARY KEY, expires INTEGER NOT NULL, used INTEGER NOT NULL)');
 if(!raw.prepare("SELECT 1 FROM sqlite_master WHERE name='merchants'").get()){
  raw.exec('BEGIN');
  try{raw.exec(readFileSync(new URL('./drizzle/0001_merchants.sql',import.meta.url),'utf8'));raw.exec('COMMIT')}catch(e){raw.exec('ROLLBACK');throw e}
 }
 const statement=(sql,args=[])=>({
  bind:(...next)=>statement(sql,next),
  first:async()=>raw.prepare(sql).get(...args)??null,
  all:async()=>({results:raw.prepare(sql).all(...args)}),
  run:async()=>({meta:{changes:Number(raw.prepare(sql).run(...args).changes)}}),
  now:()=>({meta:{changes:Number(raw.prepare(sql).run(...args).changes)}})
 });
 return {
  raw,prepare:sql=>statement(sql),
  async batch(list){raw.exec('BEGIN IMMEDIATE');try{const out=list.map(s=>s.now());raw.exec('COMMIT');return out}catch(e){raw.exec('ROLLBACK');throw e}}
 }
}
export async function addMerchant(db,name,{id='M'+newCode(6),code=newCode(),staff=newCode(),kind='商家'}={}){
 const now=Date.now();
 await db.prepare('INSERT INTO merchants(id,name,kind,lng,lat,invite_code_hash,staff_code_hash,created_at,updated_at) VALUES(?,?,?,113.3245,23.1353,?,?,?,?)').bind(id,name,kind,await codeHash(id,code),await codeHash(id,staff),now,now).run();
 return {id,code,staff}
}
// 虚构示例，只写入单独的演示库。
export async function seedDemo(db){
 const now=Date.now();
 const shops=[
  ['DEMO1','示例·恒达紧固件',113.3301,23.1379,'五金区 A 口 12 档',0,[['M3×10 内六角螺丝','颗',500,3],['M3×12 内六角螺丝','颗',300,3],['608ZZ 轴承','个',40,5]]],
  ['DEMO2','示例·天河五金机电',113.3188,23.1312,'一楼 8 号门',0,[['M3×10 内六角螺丝','颗',80,8],['2020 铝型材','根',12,15]]],
  ['DEMO3','示例·优杯包材',113.3352,23.1290,'2 号仓收货口',1,[['500 ml PET 杯','个',2000,5],['90 口径杯盖','个',2000,5]]]
 ];
 for(const [id,name,lng,lat,place,industry,skus] of shops){
  if(await db.prepare('SELECT 1 AS x FROM merchants WHERE id=?').bind(id).first())continue;
  await addMerchant(db,name,{id,code:'DEMO-OWNER',staff:'DEMO-STAFF'});
  await db.prepare("UPDATE merchants SET lng=?,lat=?,pickup_place=?,industry_id=?,ready=1,open_status='online',checkin_at=? WHERE id=?").bind(lng,lat,place,industry,now,id).run();
  for(const [mat,unit,qty,prep] of skus)await db.prepare('INSERT INTO merchant_skus(id,merchant_id,mat_name,mat_norm,unit,qty,prep_min,confirmed_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),id,mat,norm(mat),unit,qty,prep,now,now).run()
 }
}
