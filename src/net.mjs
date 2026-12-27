import { BridgeError } from './errors.mjs';
// Deliberately never expose upstream bodies, URLs, headers, exceptions or tokens.
async function boundedJSON(res) {
  const reader=res.body?.getReader();
  if(!reader) throw new BridgeError('upstream_invalid_response','No response body.',502);
  let total=0;const chunks=[];
  try {
    while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;
      if(total>4_000_000)throw new BridgeError('upstream_too_large','Upstream response exceeds bridge limit.',502);
      chunks.push(Buffer.from(value));}
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally {await reader.cancel().catch(()=>{});}
}
export async function upstream(fetcher, url, init, timeoutMs, parser=boundedJSON) {
  try {
    const res=await fetcher(url,{...init,redirect:'error',signal:AbortSignal.timeout(timeoutMs)});
    if (!res.ok) {
      throw new BridgeError('upstream_http_error','Upstream rejected the request. Check provider configuration and quota.',502,{upstream_status:res.status});
    }
    try { return await parser(res); }
    catch (e) {
      if (e instanceof BridgeError) throw e;
      throw new BridgeError('upstream_invalid_response','Upstream response could not be parsed.',502);
    }
  } catch(e) {
    if(e instanceof BridgeError) throw e;
    throw new BridgeError('upstream_unavailable','Request could not be confirmed. Review status before retrying.',502);
  }
}
export const jsonInit = (headers,body) => ({method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)});
