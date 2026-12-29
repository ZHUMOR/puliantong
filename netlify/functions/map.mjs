// Share the existing JS map allowlist. Never route hall requests or paid Web Service calls here.
import worker from '../../pulian-public/dist/server/index.js';

export const config = {path: ['/maps/config', '/_AMapService/*']};

export default function map(request) {
  const {pathname} = new URL(request.url);
  if (request.method !== 'GET' ||
      (pathname !== '/maps/config' && !pathname.startsWith('/_AMapService/'))) {
    return new Response('Not found', {status: 404});
  }
  return worker.fetch(request, {
    AMAP_JS_KEY: process.env.AMAP_JS_KEY,
    AMAP_SECURITY_CODE: process.env.AMAP_SECURITY_CODE
  });
}
