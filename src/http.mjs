import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { BridgeError, publicError, insist } from './errors.mjs';
import { TOOL_DEFS } from './tools.mjs';
import { makeOpenAPI } from './openapi.mjs';
import { VERSIONS } from './mcp.mjs';
const MAX_BODY=1024*1024;
const json=(res,status,data,headers={})=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',...headers});res.end(JSON.stringify(data));};
function authorized(req,token) {
  if(!token || typeof req.headers.authorization!=='string')return false;
  const a=Buffer.from(req.headers.authorization),b=Buffer.from('Bearer '+token);
  return a.length===b.length && timingSafeEqual(a,b);
}
async function readJSON(req) {
  insist(String(req.headers['content-type']||'').toLowerCase().startsWith('application/json'),'Content-Type must be application/json.','unsupported_media_type',415);
  let size=0, chunks=[];
  for await(const c of req) {size+=c.length;if(size>MAX_BODY){throw new BridgeError('body_too_large','Request body too large.',413);}chunks.push(c);}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw new BridgeError('invalid_json','Malformed JSON.',400);}
}
function getQuery(url,def) {
  const o=Object.create(null);
  for(const [k,v] of url.searchParams){insist(!Object.hasOwn(o,k),'Duplicate query parameter.');const p=def.inputSchema.properties[k];o[k]=p?.type==='integer'&&/^\d+$/.test(v)?Number(v):v;}
  return o;
}
export function createHTTP(config,service,mcp) {
  insist(config.token && config.token.length>=24,'HTTP requires a non-placeholder BRIDGE_TOKEN of at least 24 characters.','http_token_required',503);
  return createServer(async(req,res)=>{
    try{
      // Bind loopback, reject non-loopback Host and unapproved browser Origin; reverse-proxy must rewrite Host.
      const host=String(req.headers.host||'');
      insist(/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(host),'Invalid Host.','host_forbidden',403);
      const origin=req.headers.origin;
      if(origin && !config.allowedOrigins.includes(origin))throw new BridgeError('origin_forbidden','Origin not allowed.',403);
      const url=new URL(req.url,'http://localhost');
      if(req.method==='GET'&&url.pathname==='/openapi.json')return json(res,200,makeOpenAPI());
      if(!authorized(req,config.token))return json(res,401,{code:'unauthorized',message:'Valid bridge bearer credential required.'},{'www-authenticate':'Bearer'});
      if(url.pathname==='/mcp'){
        if(req.method!=='POST'){res.writeHead(405,{'allow':'POST','cache-control':'no-store'});return res.end();}
        // Stateless Streamable HTTP, JSON replies, no server-initiated SSE or sessions.
        const ver=req.headers['mcp-protocol-version'];
        if(ver && !VERSIONS.includes(ver))throw new BridgeError('unsupported_mcp_version','Unsupported MCP protocol version.',400);
        let msg;
        try {msg=await readJSON(req);} catch(e) {
          if(e.code==='invalid_json')return json(res,400,{jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}});
          throw e;
        }
        const response=await mcp(msg);
        if(response===null){res.writeHead(202,{'cache-control':'no-store'});return res.end();}
        return json(res,200,response);
      }
      if(url.pathname.startsWith('/v1/tools/')){
        const name=url.pathname.slice('/v1/tools/'.length), def=TOOL_DEFS.find(t=>t.name===name);
        insist(def,'Unknown tool.','unknown_tool',404);
        const method=def.annotations.readOnlyHint?'GET':'POST';
        if(req.method!==method){res.writeHead(405,{'allow':method});return res.end();}
        const args=method==='GET'?getQuery(url,def):await readJSON(req);
        return json(res,200,await service.call(name,args));
      }
      return json(res,404,{code:'not_found',message:'Route not found.'});
    }catch(e){if(!res.headersSent)json(res,e instanceof BridgeError?e.status:500,publicError(e));else res.end();}
  });
}
