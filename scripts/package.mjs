// Run after building. Only tracked sources and explicitly listed build products are eligible.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {lstatSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trimEnd();
const target=resolve(process.argv[2]||'比赛提交');
const version=JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version;
if(git('rev-parse','--show-prefix') || git('status','--porcelain','--untracked-files=no')){
 throw Error('请在干净的铺链通仓库根目录打包，先检查 git status。');
}
const commit=git('rev-parse','HEAD');
const files=git('ls-files','-z').split('\0').filter(Boolean);
files.push('dist/netlify/index.html','dist/netlify/_headers','发布单文件/铺链通-单文件演示版.html','商家端/铺链通-商家端体验版.html',
 'pulian-public/dist/server/index.js','pulian-public/dist/server/site-check.mjs',
 'pulian-public/dist/server/amap-response.mjs');
const manifest={version,commit,sha256:{}};
const output=new Map();
for(const name of new Set(files)){
 const input=join(root,name);
 if(/(^|\/)(?:\.git(?:\/|$)|\.openai|\.wrangler|node_modules|\.dev\.vars|\.env(?!\.example$)|data\/|历史归档\/|宣传与截图\/)|\.db(?:-|$)|天河案例|天河区域统计|amap-netlify[.]js|铺链通-千舆分析版[.]html/i.test(name)||!lstatSync(input).isFile()){
  throw Error('禁止分发的路径或非普通文件 '+name);
 }
 const bytes=readFileSync(input);
 if(/\.(js|html|css|json|txt)$/i.test(name)&&/BEGIN LOCAL TIANHE|const caseReport\s*=|lbsai\.amap\.com\/share\/|id=["']tianheData|pulian[.]qianyu[.]probe|const bundle=\{"schemaVersion"/.test(bytes.toString('utf8'))){
  throw Error('请先移除本地案例或分享链接 '+name);
 }
 output.set(name,bytes);
 manifest.sha256[name]=createHash('sha256').update(bytes).digest('hex');
}
// Never mix an old submission, a working tree, or a database into a new package.
mkdirSync(target);
for(const [name,bytes] of output){
 const file=join(target,name);
 mkdirSync(dirname(file),{recursive:true});
 writeFileSync(file,bytes,{flag:'wx'});
}
writeFileSync(join(target,'交付清单.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
console.log('比赛提交',version,commit,output.size,'files + manifest',target);
