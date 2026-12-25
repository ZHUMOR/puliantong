// 邀请商家：node manage.mjs add "店名"    查看：node manage.mjs list    重置口令：node manage.mjs reset 编号
import {mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {openStore,addMerchant} from './store.mjs';
import {codeHash,newCode} from './api.mjs';
const [cmd,arg]=process.argv.slice(2);
mkdirSync(new URL('./data/',import.meta.url),{recursive:true});
const db=openStore(fileURLToPath(new URL('./data/merchant.db',import.meta.url)));
const show=r=>console.log('编号 '+r.id+'\n老板口令 '+r.code+'\n店员口令 '+r.staff+'\n口令只显示这一次，请分别交给本人。');
if(cmd==='add'&&arg?.trim()&&arg.length<=64)show(await addMerchant(db,arg.trim()));
else if(cmd==='list')console.table(db.raw.prepare("SELECT id AS 编号,name AS 名称,open_status AS 状态,ready AS 已建档 FROM merchants ORDER BY created_at").all());
else if(cmd==='reset'&&arg){
 const r={id:arg.toUpperCase(),code:newCode(),staff:newCode()};
 const out=await db.prepare('UPDATE merchants SET invite_code_hash=?,staff_code_hash=? WHERE id=?').bind(await codeHash(r.id,r.code),await codeHash(r.id,r.staff),r.id).run();
 if(!out.meta.changes){console.error('没有这个编号');process.exit(1)}
 await db.prepare('DELETE FROM merchant_sessions WHERE merchant_id=?').bind(r.id).run();show(r)
}else{console.log('用法\n  node manage.mjs add "店名"\n  node manage.mjs list\n  node manage.mjs reset 编号');process.exit(1)}
