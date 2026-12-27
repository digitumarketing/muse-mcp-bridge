import { BridgeError, insist } from './errors.mjs';
import { upstream, jsonInit } from './net.mjs';
const limit = 256_000;
function result(text, id=null, finish=null) {
  insist(typeof text==='string' && text.trim().length>0,'Provider returned no usable text.','no_model_text',502);
  insist(text.length<=limit,'Provider output exceeds bridge limit.','output_too_large',502);
  return {text,provider_response_id:typeof id==='string'?id:null,finish_reason:typeof finish==='string'?finish:null};
}
function openaiResult(data) {
  const text=(data.output||[]).filter(v=>v.type==='message').flatMap(v=>v.content||[]).filter(v=>v.type==='output_text').map(v=>v.text).join('');
  return result(text,data.id,data.status);
}
// SIWC supported inference is streaming only. Consume the completed Responses event.
// No OAuth token obtaining, exchanging, refreshing, or private consumer endpoints.
async function parseOpenAIStream(res) {
  if (!res.body) throw new BridgeError('stream_missing','Expected a Responses event stream.',502);
  const reader=res.body.getReader(); const decoder=new TextDecoder();
  let buffer='', total=0, completed=null;
  function event(raw) {
    const data=raw.split(/\r?\n/).filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trimStart()).join('\n');
    if(!data || data==='[DONE]') return;
    let d; try {d=JSON.parse(data);} catch {throw new BridgeError('stream_invalid','Invalid Responses stream event.',502);}
    if(d.type==='response.completed') completed=d.response;
    if(['error','response.failed','response.incomplete'].includes(d.type)) throw new BridgeError('stream_failed','Responses stream did not complete.',502);
  }
  try {
    while(true) {
      const {done,value}=await reader.read(); if(done) break;
      total+=value.byteLength;
      if(total>4_000_000) throw new BridgeError('stream_too_large','Responses stream exceeds bridge limit.',502);
      buffer+=decoder.decode(value,{stream:true});
      const events=buffer.split(/\r?\n\r?\n/); buffer=events.pop(); for(const e of events) event(e);
    }
    buffer+=decoder.decode(); if(buffer.trim()) event(buffer);
  } finally { await reader.cancel().catch(()=>{}); }
  insist(completed,'No completed Responses event received.','stream_incomplete',502);
  return completed;
}
export function createAdapters(config, fetcher=globalThis.fetch) {
  const {providers:p,maxOutputTokens:max,timeoutMs:t}=config;
  const check = name => {
    const v=p[name]; insist(v?.model && v?.token,'Provider is not configured with a model and authorized credential.','provider_unconfigured',503);
    return v;
  };
  return {
    async openai(messages) {
      const a=check('openai'), siwc=a.mode==='siwc_token';
      const body={model:a.model,input:messages.map(m=>({role:m.role,content:m.content})),store:false,
        ...(siwc?{stream:true}:{max_output_tokens:max})};
      const data=await upstream(fetcher,'https://api.openai.com/v1/responses',jsonInit({authorization:'Bearer '+a.token,
        ...(siwc?{accept:'text/event-stream'}:{})},body),t,siwc?parseOpenAIStream:undefined);
      return openaiResult(data);
    },
    async claude(messages) {
      const a=check('claude');
      const data=await upstream(fetcher,'https://api.anthropic.com/v1/messages',jsonInit({'x-api-key':a.token,'anthropic-version':'2023-06-01'},
        {model:a.model,max_tokens:max,messages:messages.map(m=>({role:m.role,content:m.content}))}),t);
      return result((data.content||[]).filter(b=>b.type==='text').map(b=>b.text).join(''),data.id,data.stop_reason);
    },
    async gemini(messages) {
      const a=check('gemini');
      const headers=a.mode==='oauth_token'?{authorization:'Bearer '+a.token,...(a.quotaProject?{'x-goog-user-project':a.quotaProject}:{})}:{'x-goog-api-key':a.token};
      const data=await upstream(fetcher,'https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(a.model)+':generateContent',
        jsonInit(headers,{contents:messages.map(m=>({role:m.role==='assistant'?'model':'user',parts:[{text:m.content}]})),generationConfig:{maxOutputTokens:max}}),t);
      const c=data.candidates?.[0];
      return result((c?.content?.parts||[]).filter(part=>!part.thought && typeof part.text==='string').map(part=>part.text).join(''),data.responseId,c?.finishReason);
    }
  };
}
