import {existsSync,readFileSync as read,writeFileSync as write,mkdirSync as mkdir,copyFileSync as copy} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname} from 'node:path';
process.chdir(dirname(fileURLToPath(import.meta.url)));
const files={};
for(const [file,type] of Object.entries({'index.html':'text/html','app.js':'text/javascript','style.css':'text/css','hero.png':'image/png','prompts.js':'text/javascript','qianyu.txt':'text/plain'})){
 const bytes=read('public/'+file);
 const data=bytes.toString(type.startsWith('image/')?'base64':'utf8');
 files['/'+file]=[type,file==='index.html'?data.replace('<html lang="zh-CN">','<html lang="zh-CN" data-pool="shared">'):data];
}
const engine=files['/app.js'][1].match(/\/\/ BEGIN TRIP ENGINE[\s\S]*?\/\/ END TRIP ENGINE/)[0];
const content=engine+'\n'+read('worker.mjs','utf8')+'\nconst webFiles='+JSON.stringify(files)+';\n';
mkdir('dist/server',{recursive:true});mkdir('dist/.openai/drizzle',{recursive:true});
if(existsSync('.openai/hosting.json'))copy('.openai/hosting.json','dist/.openai/hosting.json');
else write('dist/.openai/hosting.json',JSON.stringify({d1:'DB'}));
copy('drizzle/0000_trips.sql','dist/.openai/drizzle/0000_trips.sql');
copy('site-check.mjs','dist/server/site-check.mjs');
copy('amap-response.mjs','dist/server/amap-response.mjs');
write('dist/server/index.js',content);
const mod=await import('./dist/server/index.js?build='+Date.now());
if(typeof mod.default.fetch!=='function'||!files['/index.html'][1].includes('data-pool="shared"'))throw Error('invalid site');
console.log('Ready',Buffer.byteLength(content));
