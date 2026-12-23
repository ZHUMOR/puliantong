// 高德 JS 插件通过 script 加载 JSONP，部分服务会把它标为 JSON 或二进制。
// 仅识别指定服务、匹配请求回调名、且参数为单个 JSON 对象的响应。
export function mapContentType(url,type,text){
 if(!['/_AMapService/v3/geocode/regeo','/_AMapService/v3/geocode/geo','/_AMapService/v3/log/init'].includes(url.pathname))return type;
 const callback=url.searchParams.get('callback');
 if(!callback||callback.length>128||!/^[a-zA-Z_$][\w$]*(?:\.[a-zA-Z_$][\w$]*)*$/.test(callback))return type;
 const match=/^\s*([\w$.]+)\s*\(([\s\S]*)\)\s*;?\s*$/.exec(text);
 if(!match||match[1]!==callback)return type;
 try{
  const data=JSON.parse(match[2]);
  if(data&&typeof data==='object'&&!Array.isArray(data))return 'application/javascript; charset=utf-8'
 }catch{}
 return type
}
