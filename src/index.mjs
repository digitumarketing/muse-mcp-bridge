import { createInterface } from 'node:readline';
import { readConfig } from './config.mjs';
import { Store, acquireLock } from './store.mjs';
import { createAdapters } from './providers.mjs';
import { createMuse4AI } from './muse4ai.mjs';
import { createService } from './tools.mjs';
import { createMCP } from './mcp.mjs';
import { createHTTP } from './http.mjs';
import { makeOpenAPI } from './openapi.mjs';
import { publicError } from './errors.mjs';
const mode=process.argv[2]||'stdio';
try {
  if(mode==='openapi') {process.stdout.write(JSON.stringify(makeOpenAPI(),null,2)+'\n');}
  else {
    const cfg=readConfig();
    const release=acquireLock(cfg.dataFile);process.once('exit',release);
    const store=new Store(cfg.dataFile);
    const service=createService(cfg,store,createAdapters(cfg),createMuse4AI(cfg));
    const mcp=createMCP(service);
    if(mode==='http'){
      const server=createHTTP(cfg,service,mcp);
      server.on('error',()=>{console.error('Bridge listener failed. Check local port and configuration.');process.exitCode=1;});
      server.listen(cfg.port,cfg.host,()=>console.error('Local bridge listening at '+cfg.host+':'+cfg.port+' (not public).'));
      for(const s of ['SIGINT','SIGTERM'])process.once(s,()=>server.close());
    } else if(mode==='stdio'){
      const lines=createInterface({input:process.stdin,crlfDelay:Infinity});
      for await(const line of lines){
        if(!line.trim())continue;
        let response;
        if(Buffer.byteLength(line)>1024*1024)response={jsonrpc:'2.0',id:null,error:{code:-32600,message:'Message too large'}};
        else {let msg;try{msg=JSON.parse(line);}catch{response={jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}};}if(!response)response=await mcp(msg);}
        if(response!==null)process.stdout.write(JSON.stringify(response)+'\n');
      }
    } else {console.error('Usage: node src/index.mjs stdio|http|openapi');process.exitCode=1;}
  }
} catch(e) {console.error(JSON.stringify(publicError(e)));process.exitCode=1;}
