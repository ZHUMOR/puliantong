import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import map from '../netlify/functions/map.mjs';

const dir = new URL('../dist/netlify/', import.meta.url);
assert.deepEqual(readdirSync(dir).sort(), ['_headers', 'index.html']);
const index = readFileSync(new URL('index.html',dir),'utf8');
assert.match(index, /<html [^>]*data-entry="qianyu"/);
assert.doesNotMatch(index, /<script src=|href="style\.css"|tianheData|pulian\.qianyu\.probe|amap-netlify\.js/);
const ordinary = readFileSync(new URL('../发布单文件/铺链通-单文件演示版.html', import.meta.url),'utf8');
assert.equal(index.replace(' data-entry="qianyu"',''),ordinary);

const origin = 'https://preview.test';
const get = (path, opts) => map(new Request(origin+path,opts));
const before = {...process.env};
try {
  delete process.env.AMAP_JS_KEY;
  delete process.env.AMAP_SECURITY_CODE;
  assert.deepEqual(await (await get('/maps/config')).json(), {amapEnabled:false,amapJsKey:''});
  process.env.AMAP_JS_KEY = 'browser-test';
  process.env.AMAP_SECURITY_CODE = 'server-test';
  const config = await get('/maps/config');
  assert.match(config.headers.get('cache-control'),/no-store/);
  assert.deepEqual(await config.json(),{amapEnabled:true,amapJsKey:'browser-test'});
  assert.equal((await get('/maps/config',{headers:{Origin:'https://other.test'}})).status,403);
  assert.equal((await get('/_AMapService/v3/unknown?key=browser-test')).status,403);
  assert.equal((await get('/maps/config',{method:'POST'})).status,404);
  assert.equal((await get('/hall/list')).status,404);
  assert.equal((await get('/maps/site-check')).status,404);
} finally {
  for (const name of ['AMAP_JS_KEY','AMAP_SECURITY_CODE']) {
    if (before[name] === undefined) delete process.env[name];
    else process.env[name] = before[name];
  }
}
console.log('Passed: Qianyu static entry, standard entry, Netlify map configuration and restricted paths.');
