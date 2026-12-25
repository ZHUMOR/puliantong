// Run with Node from any directory. No credentials or local reports in the public build.
import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,join,resolve} from 'node:path';
import {Script} from 'node:vm';
const root=dirname(fileURLToPath(import.meta.url));
const target=resolve(root,'pulian-public/public');
const read=f=>readFileSync(join(root,f),'utf8').replace(/\r\n/g,'\n');
const heroName='hero-p1.jpg',hero=readFileSync(join(root,heroName));
const txt=read('qianyu.txt');
const prompts=read('prompts.js');
const assets=[heroName,'prompts.js','qianyu.txt','index.html','app.js','style.css'];
mkdirSync(target,{recursive:true});
if(readdirSync(target).some(name=>!assets.includes(name)))throw Error('发布目录有其他文件，请检查');
function between(s,a,b,insert=''){
 const start=s.indexOf(a),end=s.indexOf(b,start+a.length);
 if(start<0||end<0)throw Error('请复查版本边界 '+a+' / '+b);
 return s.slice(0,start)+insert+s.slice(end)
}
function compile(withStudy){
 let html=read('index.html'),js=read('app.js'),css=read('style.css');
 if(!withStudy){
  html=between(html,'<section class="panel casePanel"','<div class="panel pad stack" id="mySummary">')
   .replace(/<button id="(?:caseFromWork|caseFromPool|jumpToMySummary)"[^>]*>.*?<\/button>/g,'')
   .replace('查看天河案例，或导入本地统计。','获取行业提示词，导入有权使用的区域统计。');
  js=between(js,'// Fixed case study','// Qianyu reports contain aggregates.').replace(/^.*caseFromWork.*\n/gm,'');
  css=css.slice(0,css.indexOf('/* Tianhe case study')).trimEnd()+'\n';
 }else{
  js=js.replace('reset();openView(location.hash.slice(1));',"reset();openView(location.hash.slice(1)||'insight');")
 }
 js=js.replace(/^const portable=.*$/m,'const portable=true;')
  .replace(/^const localHelp=.*$/m,"const localHelp='在附近供应商页可直接查高德商家，商家电话以公开信息为准。';");
 js=js.replace("portable?mapURL('/maps/config'):'/api/config'","mapURL('/maps/config')");
 js=js.replace("portable?mapURL('/maps/site-check'):'/api/site-check'","mapURL('/maps/site-check')");
 js=between(js," $('cloudParse').onclick"," form.onsubmit=e=>");
 js=between(js,'<button type="button" id="cloudParse"','请勿填写个人信息。','</div><p class="hint">在浏览器里识别规格和数量。');
 js=between(js,'  if(portable)return guestRoute(r);','// Manual notes','  guestRoute(r);\n }\n}\n\n');
 js=between(js,'function enterMarket(){','function findMore(q)','function enterMarket(){drawMaterials();showGuestMap(guest.term)}\n');
 js=between(js,"$('refreshMarket').onclick",'function setMarketCenter(','function cancelMarketPick(){}\n');
 js=between(js,"$('moveCenter').onclick",'// Public and file editions','function fetchMarket(){showGuestMap()}\n\n');
 js=js.replace(/^.*\$\('operatorMap'\).*\n/gm,'');
 html=between(html,'<div class="marketGrid" id="operatorMap">','</section>', '</div>\n')
  .replaceAll(' ↗','').replace('按行业查高德商家和电话','在高德查商家和公开电话');
 js=js.replaceAll(' ↗','');
 // Keep the six-asset public contract; include the desktop scene in all scans and both inline editions.
 const sceneTag='<script src="site-scene.js"></script>';
 if(!html.includes(sceneTag))throw Error('缺少选址渲染入口');
 html=html.replace(sceneTag,'');
 js=read('site-scene.js')+'\n;\n'+js;
 new Script(js);new Script(prompts);
 const text=[js,html,css,txt,prompts].join('\n');
 if(/127\.0\.0\.1|localhost|启动铺链通|请打开本机|\/api\/|DEEPSEEK|AMAP_[A-Z_]+|[0-9a-f]{32}|lbsai\.amap\.com\/share/i.test(text))throw Error('发现本机接口、疑似密钥或私人链接');
 if(!withStudy&&/caseReport|caseMetrics|天河案例|天河采购与选址案例|caseFrom|天河供货线索检索|casePanel/.test(text))throw Error('发布版含案例内容');
 if(!text.includes('ssr/embed/search')||!html.includes('guestSwitch')||!css.includes('.guestView'))throw Error('公众版组件不完整');
 return {'app.js':js,'index.html':html,'style.css':css,'prompts.js':prompts,[heroName]:hero,'qianyu.txt':txt}
}
function single(files,name){
 const html=files['index.html'].replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+files['style.css']+'</style>')
  .replace('src="'+heroName+'"',()=>'src="data:image/jpeg;base64,'+hero.toString('base64')+'"')
  .replace('href="qianyu.txt"',()=>'href="data:text/plain;charset=utf-8;base64,'+Buffer.from(txt).toString('base64')+'"')
  .replace(/<script src="(prompts|app)\.js"><\/script>/g,(_,id)=>'<script>'+files[id+'.js']+'</script>');
 if(/<script src=|href="style.css"/.test(html)||!html.includes('src="data:image/jpeg;base64,'))throw Error('单文件缺少资源');
 const singleDir=resolve(root,'发布单文件');
 mkdirSync(singleDir,{recursive:true});
 writeFileSync(resolve(singleDir,name),html);
 console.log(name, Buffer.byteLength(html))
}
const publicFiles=compile(false);
const localFiles=compile(true);
for(const f of assets)writeFileSync(join(target,f),publicFiles[f]);
single(publicFiles,'铺链通-单文件演示版.html');
single(localFiles,'铺链通-天河案例本地版.html');
console.log('已更新公众版静态资源',readdirSync(target));
