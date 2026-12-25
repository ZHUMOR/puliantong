// 体验版回归：断网、直接以本地文件打开，走完整单。需要能解析 Playwright。
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const {chromium}=createRequire(import.meta.url)('playwright');
const edge='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||(existsSync(edge)?edge:undefined),headless:true});
const file=new URL('铺链通-商家端体验版.html',import.meta.url).href,shots=fileURLToPath(new URL('./截图/',import.meta.url)),errors=[],requests=[];
async function open(o){
 const c=await browser.newContext(o),p=await c.newPage();await c.setOffline(true);
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>m.type()==='error'&&errors.push(m.text()));p.on('request',r=>/^https?:/.test(r.url())&&requests.push(r.url()));
 await p.goto(file);return {p,b:p.frameLocator('#buyer'),m:p.frameLocator('#merchant'),guide:t=>p.locator('#guide',{hasText:t}).waitFor({timeout:9000})}
}
const ask=async(x,name)=>{await x.b.getByText('找认证商家').click();await x.b.locator('#found .card',{hasText:name}).getByRole('button').click()};
try{
 // 电脑：两台手机并排，替代规格的完整闭环
 const d=await open({viewport:{width:1280,height:860}});
 await d.m.getByText('暂时没有急单').waitFor();await d.guide('第 1 步');
 await ask(d,'恒达');await d.m.locator('.urgent').waitFor({timeout:4000});await d.guide('第 2 步');await d.p.waitForTimeout(500);await d.p.screenshot({path:shots+'10-体验版电脑.png'});
 await d.m.locator('[data-reply=partial]').click();await d.m.locator('[name=qty]').fill('12');await d.m.locator('[name=alt]').fill('M3×12 内六角螺丝');await d.m.locator('#sheet [type=submit]').click();
 await d.b.locator('[data-accept]').check();await d.b.locator('[data-hold]').click();await d.guide('第 4 步');
 const code=(await d.b.locator('#live .code').textContent()).trim();
 await d.m.locator('[data-verify]').click();await d.m.locator('[name=code]').fill(code==='0000'?'1111':'0000');await d.m.locator('#sheet [type=submit]').click();await d.m.getByText('核销码不对').waitFor();
 await d.m.locator('[name=code]').fill(code);await d.m.locator('#sheet [type=submit]').click();await d.guide('一整单走完了');await d.b.getByText('交易完成').waitFor({timeout:6000});
 console.log('通过  电脑并排走完整单');

 // 问另一家店，商家手机自动换人；回无货后再问第一家
 await ask(d,'五金机电');await d.m.locator('#shop',{hasText:'天河五金机电'}).waitFor();await d.m.locator('[data-reply=out]').click();await d.m.locator('#sheet [type=submit]').click();
 await d.guide('再问下一家');await d.b.locator('#found .card',{hasText:'恒达'}).getByRole('button',{name:'也问这家'}).click();await d.m.locator('#shop',{hasText:'恒达'}).waitFor();await d.m.locator('.urgent').waitFor();
 console.log('通过  换店与转问');

 await d.p.selectOption('#who','DEMO4:owner');await d.m.getByText('三分钟开张').waitFor();await d.m.locator('[name=q]').fill('天河');await d.m.locator('#find').click();await d.m.getByText('选这里').first().click();
 await d.m.locator('[name=permission]').check();await d.m.locator('[type=submit]').click();await d.m.locator('[name=s0]').check();await d.m.locator('[type=submit]').click();await d.m.getByText('暂时没有急单').waitFor();
 await d.b.getByText('找认证商家').click();await d.b.locator('#found .card',{hasText:'新开的店'}).waitFor();
 await d.m.locator('[data-tab=stock]').click();await d.m.locator('[data-import]').click();await d.m.locator('[name=text]').fill('物料规格\t单位\nM8 螺母\t颗');await d.m.locator('#sheet [type=submit]').click();await d.m.locator('h3',{hasText:'M8 螺母'}).waitFor();
 await d.m.locator('[data-tab=shop]').click();await d.m.locator('[data-hook]').click();await d.m.locator('[name=url]').fill('https://open.feishu.cn/x');await d.m.locator('#sheet [type=submit]').click();await d.m.getByText('不会真的往群里发消息').waitFor();await d.m.locator('[data-close]').click();
 await d.m.locator('[data-logout]').click();await d.m.locator('[name=id]').fill('DEMO1');await d.m.locator('[name=code]').fill('DEMO-OWNER');await d.m.locator('#main [type=submit]').click();await d.m.locator('#shop',{hasText:'恒达'}).waitFor();
 await d.p.selectOption('#who','DEMO1:staff');await d.m.locator('#shop',{hasText:'店员'}).waitFor();
 await d.p.click('#again');await d.guide('第 1 步');
 console.log('通过  新店、导入、登录、店员、重来');

 // 手机：上方切换身份
 const t=await open({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 await t.p.waitForSelector('#tabs');await ask(t,'恒达');await t.guide('第 2 步');await t.p.click('[data-side=merchant]');await t.m.locator('[data-reply=available]').waitFor();await t.p.waitForTimeout(500);await t.p.screenshot({path:shots+'11-体验版手机.png'});
 await t.m.locator('[data-reply=available]').click();await t.m.locator('#sheet [type=submit]').click();await t.guide('第 3 步');
 await t.p.click('[data-side=buyer]');await t.b.locator('[data-hold]').click();const c2=(await t.b.locator('#live .code').textContent()).trim();await t.p.waitForTimeout(400);await t.p.screenshot({path:shots+'12-体验版手机买方.png'});
 await t.p.click('[data-side=merchant]');await t.m.locator('[data-verify]').click();await t.m.locator('[name=code]').fill(c2);await t.m.locator('#sheet [type=submit]').click();await t.guide('一整单走完了');
 assert.ok(await t.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'手机横向溢出');
 console.log('通过  手机切换身份走完整单');
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
 console.log('体验版全部通过，没有任何联网请求')
}finally{await browser.close()}
