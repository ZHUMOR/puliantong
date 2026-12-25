// 生成可以直接发给别人的单文件体验版：node build-demo.mjs
import {readFileSync,writeFileSync} from 'node:fs';
const read=(f,enc='utf8')=>readFileSync(new URL(f,import.meta.url),enc);
// 替换不到就报错，防止源文件改动后悄悄漏掉。
const swap=(s,from,to)=>{const hit=typeof from==='string'?s.includes(from):from.test(s);if(!hit)throw Error('构建时找不到：'+from);return s.replace(from,()=>to)};
const safe=s=>s.replace(/<\/script/gi,'<\\/script').replace(/<!--/g,'<\\!--');
const json=v=>JSON.stringify(v).replace(/</g,'\\u003c');
const bare=s=>s.replace(/^export /gm,'');

const coreSrc=read('core.mjs'),names=[...coreSrc.matchAll(/^export (?:const|function) (\w+)/gm)].map(m=>m[1]);
const core='const core=(()=>{\n'+bare(coreSrc)+'\nreturn {'+names+'}})();\n';
const fromCore=/^import (\{[^}]+\}) from '\.\/core\.mjs';/m;
const useCore=s=>{const m=s.match(fromCore);if(!m)throw Error('缺少 core 导入');return s.replace(fromCore,()=>'const '+m[1]+'=core;')};
const api='const makeApi=(core,crypto,Response,fetch)=>{\n'+bare(useCore(read('api.mjs')))+'\nreturn {handle,sha,codeHash,newCode}};\n';
const store=read('store.mjs'),at=store.indexOf('export async function addMerchant');if(at<0)throw Error('缺少 addMerchant');
const seed='const makeSeed=({norm},{codeHash,newCode},crypto)=>{\n'+bare(store.slice(at))+'\nreturn {addMerchant,seedDemo}};\n';

const css='<style>'+read('merchant.css')+'</style>',bridge='<script>window.fetch=(p,o)=>parent.PL.call(p,o)</script>';
function page(html,script,js){
 let s=swap(read(html),'<link rel="stylesheet" href="/merchant.css">',css);
 return swap(s,'<script type="module" src="/'+script+'"></script>',bridge+'<script type="module">'+safe(js)+'</script>')
}
let buyer=page('buyer.html','buyer.js',read('buyer.js'));
buyer=swap(buyer,'<span>买方联调页</span>','<span>急需找料</span>');
buyer=swap(buyer,/<div class="two"><label>高德经度[\s\S]*?<\/div>/,'<input type="hidden" name="lng" value="113.3245"><input type="hidden" name="lat" value="23.1353"><p class="sub">假设你在广州天河体育中心附近。也可以找 608ZZ 轴承、500 ml PET 杯，店和库存都是虚构的。</p>');
const merchant=page('merchant.html','merchant.js',core+swap(bare(useCore(read('merchant.js'))),'试点期凭邀请登录，编号和口令由铺链通提供。','体验账号 DEMO1，口令 DEMO-OWNER。'));

const wasm=read('vendor/sql-wasm.wasm',null).toString('base64');
const engine='<script>/* sql.js\n'+read('vendor/sql.js-LICENSE').replace(/\*\//g,'')+'*/\n'+safe(read('vendor/sql-wasm.js'))+'</script>\n<script type="module">\n'+
 safe(core+api+seed)+'const SCHEMA='+json(read('drizzle/0001_merchants.sql'))+',PAGES='+json({buyer,merchant})+',WASM="'+wasm+'";\n'+safe(read('demo-host.js'))+'</script>';
const out=swap(read('demo.html'),'<!--ENGINE-->',engine);
writeFileSync(new URL('铺链通-商家端体验版.html',import.meta.url),out);
console.log('已生成 铺链通-商家端体验版.html，'+(Buffer.byteLength(out)/1048576).toFixed(2)+' MB');
