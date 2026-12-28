import { TOOL_DEFS } from './tools.mjs';
import { publicError } from './errors.mjs';
export const VERSIONS=['2025-11-25','2025-06-18'];
const rpcError=(id,code,message)=>({jsonrpc:'2.0',id:id??null,error:{code,message}});
const ok=(id,result)=>({jsonrpc:'2.0',id,result});
const LOCAL_INSTRUCTIONS='Model calls create bridge-owned threads, not consumer chats. Review sharing and usage; only assign or reply to Muse tasks with user approval.';
export function createMCP(service,{tools=TOOL_DEFS,instructions=LOCAL_INSTRUCTIONS}={}) {
  return async function handle(msg) {
    if(!msg || Array.isArray(msg) || typeof msg!=='object' || msg.jsonrpc!=='2.0' || typeof msg.method!=='string')return rpcError(null,-32600,'Invalid Request');
    const hasId=Object.hasOwn(msg,'id'),id=msg.id;
    if(hasId && !(typeof id==='string'||(typeof id==='number'&&Number.isFinite(id))))return rpcError(null,-32600,'Invalid Request ID');
    if(!hasId) return null; // notifications, including notifications/initialized; no server notifications.
    const p=msg.params;
    if(p!==undefined && (p===null||typeof p!=='object'||Array.isArray(p))) return rpcError(id,-32602,'Invalid params');
    switch(msg.method) {
      case 'initialize':
        if(typeof p?.protocolVersion!=='string')return rpcError(id,-32602,'protocolVersion required');
        return ok(id,{protocolVersion:VERSIONS.includes(p.protocolVersion)?p.protocolVersion:VERSIONS[0],capabilities:{tools:{}},serverInfo:{name:'digitum-model-bridge',version:'0.1.0'},instructions});
      case 'ping': return ok(id,{});
      case 'tools/list':return ok(id,{tools});
      case 'tools/call':{
        if(typeof p?.name!=='string')return rpcError(id,-32602,'Tool name required');
        if(!tools.some(d=>d.name===p.name))return rpcError(id,-32602,'Unknown tool');
        try {const data=await service.call(p.name,p.arguments??{});return ok(id,{content:[{type:'text',text:JSON.stringify(data)}],structuredContent:data,isError:false});}
        catch(e){return ok(id,{content:[{type:'text',text:JSON.stringify(publicError(e))}],isError:true});}
      }
      default:return rpcError(id,-32601,'Method not found');
    }
  };
}
