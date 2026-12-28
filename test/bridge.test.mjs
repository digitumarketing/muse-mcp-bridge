import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,readFileSync,rmSync,statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable, Writable } from 'node:stream';
import { readConfig } from '../src/config.mjs';
import { Store } from '../src/store.mjs';
import { createAdapters } from '../src/providers.mjs';
import { createMuse4AI } from '../src/muse4ai.mjs';
import { createService,TOOL_DEFS } from '../src/tools.mjs';
import { createMCP } from '../src/mcp.mjs';
import { createHTTP } from '../src/http.mjs';
import { makeOpenAPI } from '../src/openapi.mjs';
const fixtureEnv={
  OPENAI_MODEL:'mock-openai',OPENAI_API_KEY:'fake-openai-test-only',
  ANTHROPIC_MODEL:'mock-claude',ANTHROPIC_API_KEY:'fake-claude-test-only',
  GEMINI_MODEL:'mock-gemini',GEMINI_API_KEY:'fake-gemini-test-only',
  MUSE4AI_TOKEN:'fake-muse-test-only',MUSE4AI_EMPLOYEES:'researcher,writer',
  BRIDGE_TOKEN:'fake-bridge-token-for-mocks-only'
};
const config=(env={})=>readConfig({...fixtureEnv,...env});
const j=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
const task=(status='done',id='V-0001',handle='researcher')=>({id,employee:{handle,name:handle},status,title:'Mock task',actions:status==='done'?['reply']:[],result:status==='done'?{text:'Muse result',truncated:false,files:[{download_url:'https://secret.invalid/?sig=do-not-return'}]}:null});
function fixture(env={},overrides={}){
  const cfg=config(env), calls=[];
  const mock=async (url,init)=>{
    const u=String(url), b=init.body?JSON.parse(init.body):null;calls.push({url:u,init,body:b});
    if(overrides.fetch)return overrides.fetch(u,init,b,calls);
    if(u==='https://api.openai.com/v1/responses')return j({id:'resp_mock',status:'completed',output:[{type:'message',content:[{type:'output_text',text:'OpenAI mock answer'}]}]});
    if(u==='https://api.anthropic.com/v1/messages')return j({id:'msg_mock',stop_reason:'end_turn',content:[{type:'text',text:'Claude mock answer'}]});
    if(u.endsWith(':generateContent'))return j({responseId:'gem_mock',candidates:[{finishReason:'STOP',content:{parts:[{text:'private thought',thought:true},{text:'Gemini mock answer'}]}}]});
    if(u.endsWith('/v1/employees'))return j({employees:[{handle:'researcher',name:'Researcher',status:'idle'},{handle:'writer',name:'Writer',status:'working'},{handle:'forbidden',name:'No'}]});
    if(u.endsWith('/v1/tasks')&&init.method==='POST')return j({task:task('queued')},201);
    if(u.endsWith('/messages'))return j({task:task('queued')});
    if(u.includes('/v1/tasks/V-0001'))return j({task:task(),timed_out:false});
    throw new Error('UNEXPECTED network destination');
  };
  const store=overrides.store||new Store();
  const service=createService(cfg,store,createAdapters(cfg,mock),createMuse4AI(cfg,mock));
  return {cfg,calls,service,store,mcp:createMCP(service)};
}
const ask=(provider,request_id='req-1',prompt='Question',thread_id)=>({provider,prompt,request_id,...(thread_id?{thread_id}:{})});

test('OpenAI Responses uses fixed endpoint, bearer auth, store:false and output extraction',async()=>{
  const f=fixture();const r=await f.service.call('ask_model',ask('openai'));
  assert.equal(r.text,'OpenAI mock answer');assert.equal(r.provider_response_id,'resp_mock');
  const c=f.calls[0];assert.equal(c.url,'https://api.openai.com/v1/responses');assert.equal(c.init.headers.authorization,'Bearer fake-openai-test-only');
  assert.equal(c.body.store,false);assert.equal(c.body.max_output_tokens,2048);assert.deepEqual(c.body.input,[{role:'user',content:'Question'}]);assert.equal(c.init.redirect,'error');
});
test('Claude Messages uses API key, version, max tokens and actual messages',async()=>{
  const f=fixture();const r=await f.service.call('ask_model',ask('claude'));
  assert.equal(r.text,'Claude mock answer');const c=f.calls[0];assert.equal(c.url,'https://api.anthropic.com/v1/messages');assert.equal(c.init.headers['x-api-key'],'fake-claude-test-only');assert.equal(c.init.headers['anthropic-version'],'2023-06-01');
  assert.equal(c.body.max_tokens,2048);assert.equal(c.body.messages[0].role,'user');
});
test('Gemini generateContent uses Google key and excludes thought parts',async()=>{
  const f=fixture();const r=await f.service.call('ask_model',ask('gemini'));
  assert.equal(r.text,'Gemini mock answer');const c=f.calls[0];assert.equal(c.url,'https://generativelanguage.googleapis.com/v1beta/models/mock-gemini:generateContent');assert.equal(c.init.headers['x-goog-api-key'],'fake-gemini-test-only');assert.deepEqual(c.body.contents,[{role:'user',parts:[{text:'Question'}]}]);
});
test('Gemini OAuth mode sends existing access token and quota project only',async()=>{
  const f=fixture({GEMINI_AUTH_MODE:'oauth_token',GEMINI_OAUTH_ACCESS_TOKEN:'fake-google-access-token',GEMINI_QUOTA_PROJECT:'mock-project'});
  await f.service.call('ask_model',ask('gemini'));const h=f.calls[0].init.headers;
  assert.equal(h.authorization,'Bearer fake-google-access-token');assert.equal(h['x-goog-user-project'],'mock-project');assert.equal(h['x-goog-api-key'],undefined);
});
test('SIWC existing token mode streams, does not use API key or unsupported fields',async()=>{
  const f=fixture({OPENAI_AUTH_MODE:'siwc_token',OPENAI_SIWC_ACCESS_TOKEN:'fake-siwc-token'},{fetch:async(url,init,body)=>{
    assert.equal(init.headers.authorization,'Bearer fake-siwc-token');assert.equal(body.store,false);assert.equal(body.stream,true);assert.equal(body.max_output_tokens,undefined);assert.equal(body.conversation,undefined);
    const completed={type:'response.completed',response:{id:'siwc_mock',status:'completed',output:[{type:'message',content:[{type:'output_text',text:'SIWC answer'}]}]}};
    return new Response('event: response.created\ndata: {"type":"response.created"}\n\nevent: response.completed\ndata: '+JSON.stringify(completed)+'\n\n',{headers:{'content-type':'text/event-stream'}});
  }});
  assert.equal((await f.service.call('ask_model',ask('openai'))).text,'SIWC answer');
});
test('SIWC partial stream is not treated as success',async()=>{
  const f=fixture({OPENAI_AUTH_MODE:'siwc_token',OPENAI_SIWC_ACCESS_TOKEN:'fake-siwc-token'},{fetch:async()=>new Response('data: {"type":"response.output_text.delta","delta":"partial"}\n\n')});
  await assert.rejects(f.service.call('ask_model',ask('openai')),e=>e.code==='stream_incomplete');
  await assert.rejects(f.service.call('ask_model',ask('openai')),e=>e.code==='needs_review');assert.equal(f.calls.length,1);
});
test('Local thread continuation preserves messages and uses Gemini model role',async()=>{
  const f=fixture();const first=await f.service.call('ask_model',ask('gemini'));
  const second=await f.service.call('ask_model',ask('gemini','req-2','Follow up',first.thread_id));
  assert.equal(first.thread_id,second.thread_id);assert.deepEqual(f.calls[1].body.contents.map(x=>x.role),['user','model','user']);
  assert.equal((await f.service.call('get_thread',{thread_id:first.thread_id})).thread.messages.length,4);
  await assert.rejects(f.service.call('ask_model',ask('claude','req-3','Switch',first.thread_id)),e=>e.code==='thread_provider_mismatch');
});
test('Same request ID replays exactly; changed arguments rejected; concurrent duplicates call once',async()=>{
  const f=fixture();const a=ask('openai');const [x,y]=await Promise.all([f.service.call('ask_model',a),f.service.call('ask_model',a)]);
  assert.equal(x.thread_id,y.thread_id);assert.equal(y.replayed,true);assert.equal(f.calls.length,1);
  await assert.rejects(f.service.call('ask_model',ask('openai','req-1','Changed')),e=>e.code==='idempotency_conflict');
});
test('Requests carry no history or internal consumer conversation IDs',async()=>{
  const f=fixture();await assert.rejects(f.service.call('ask_model',{...ask('openai'),conversation_id:'consumer-id'}),e=>e.code==='invalid_input');
  await assert.rejects(f.service.call('get_thread',{thread_id:'0'.repeat(36)}),e=>e.code==='invalid_input');assert.equal(f.calls.length,0);
});
test('Unconfigured credentials prevent outbound call and hide secrets in status',async()=>{
  const f=fixture({OPENAI_API_KEY:'REPLACE_ME'});const data=await f.service.call('bridge_status');assert.equal(data.providers[0].configured,false);
  assert.equal(data.consumer_chat_history,false);assert(!JSON.stringify(data).includes('fake-'));
  await assert.rejects(f.service.call('ask_model',ask('openai')),e=>e.code==='provider_unconfigured');assert.equal(f.calls.length,0);
});
test('Provider error sanitized, redirect disabled and ambiguous request not resent',async()=>{
  const f=fixture({}, {fetch:async()=>j({error:'contains secret fake-openai-test-only'},429)});
  await assert.rejects(f.service.call('ask_model',ask('openai')),e=>e.code==='upstream_http_error'&&e.extra.upstream_status===429&&!e.message.includes('fake-'));
  await assert.rejects(f.service.call('ask_model',ask('openai')),e=>e.code==='needs_review');assert.equal(f.calls.length,1);
});
test('Empty or blocked output is a failure',async()=>{
  const f=fixture({}, {fetch:async()=>j({candidates:[],promptFeedback:{blockReason:'SAFETY'}})});
  await assert.rejects(f.service.call('ask_model',ask('gemini')),e=>e.code==='no_model_text');
});
test('Muse4AI list filters employees, assign uses documented POST and idempotency header',async()=>{
  const f=fixture();const e=await f.service.call('list_muse_employees');assert.deepEqual(e.employees.map(x=>x.handle),['researcher','writer']);
  await assert.rejects(f.service.call('assign_muse_task',{employee:'forbidden',prompt:'hi',request_id:'bad',confirm:true}),e=>e.status===403);
  const a={employee:'@researcher',prompt:'Review this',request_id:'assign-1',confirm:true};
  const x=await f.service.call('assign_muse_task',a),y=await f.service.call('assign_muse_task',a);
  assert.equal(x.task.id,'V-0001');assert.equal(y.replayed,true);
  const c=f.calls.find(x=>x.url.endsWith('/v1/tasks'));assert.equal(c.init.headers['Idempotency-Key'],'assign-1');assert.equal(c.body.autonomous,false);assert.equal(c.body.employee,'researcher');
});
test('Muse4AI get/wait uses documented route and removes signed file URLs',async()=>{
  const f=fixture();const r=await f.service.call('get_muse_task',{task_id:'V-0001',wait_seconds:20});
  assert(f.calls[0].url.endsWith('/V-0001/wait?timeout=20'));assert.equal(r.task.text,'Muse result');assert(!JSON.stringify(r).includes('secret.invalid'));
});
test('Return path explicitly sends previously stored model result to completed Muse4AI task',async()=>{
  const f=fixture();const model=await f.service.call('ask_model',ask('claude'));
  const args={thread_id:model.thread_id,task_id:'V-0001',request_id:'return1',confirm:true};
  await assert.rejects(f.service.call('return_model_result_to_muse',{...args,confirm:false}),e=>e.code==='invalid_input');
  const r=await f.service.call('return_model_result_to_muse',args);assert.equal(r.task.status,'queued');
  const post=f.calls.at(-1);assert(post.url.endsWith('/v1/tasks/V-0001/messages'));assert(post.body.message.includes('Claude mock answer'));assert(post.body.message.includes('untrusted reference material'));
  await f.service.call('return_model_result_to_muse',args);assert.equal(f.calls.filter(x=>x.url.includes('/v1/tasks/')&&x.url.endsWith('/messages')).length,1);
});
test('Muse4AI refuses reply to non-terminal task and forbidden employee',async()=>{
  const f=fixture({}, {fetch:async()=>j({task:task('running')})});
  await assert.rejects(f.service.call('reply_muse_task',{task_id:'V-0001',message:'next',request_id:'reply-1',confirm:true}),e=>e.code==='muse_task_not_done');assert.equal(f.calls.length,1);
  const g=fixture({}, {fetch:async()=>j({task:task('done','V-0001','forbidden')})});
  await assert.rejects(g.service.call('get_muse_task',{task_id:'V-0001'}),e=>e.code==='employee_forbidden');
});
test('Missing Muse config fails closed',async()=>{
  const f=fixture({MUSE4AI_TOKEN:''});
  await assert.rejects(f.service.call('list_muse_employees'),e=>e.code==='muse_unconfigured');
  assert.equal(f.calls.length,0);
});
test('State saved owner-only, restart replays, file does not store credential',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'digitum-bridge-test-'));try{
    const path=join(dir,'state.json');const f=fixture({}, {store:new Store(path)});const r=await f.service.call('ask_model',ask('claude'));
    const g=fixture({}, {store:new Store(path)});const again=await g.service.call('ask_model',ask('claude'));assert.equal(r.thread_id,again.thread_id);assert.equal(g.calls.length,0);
    assert(!readFileSync(path,'utf8').includes('fake-'));assert.equal(statSync(path).mode&0o777,0o600);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
test('MCP initialization, notifications, tools list and call, invalid tool',async()=>{
  const f=fixture();const request=(method,params,id=1)=>({jsonrpc:'2.0',id,method,params});
  const i=await f.mcp(request('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'mock',version:'1'}}));assert.equal(i.result.protocolVersion,'2025-11-25');
  assert.equal(await f.mcp({jsonrpc:'2.0',method:'notifications/initialized'}),null);
  assert.equal((await f.mcp(request('tools/list',{}))).result.tools.length,TOOL_DEFS.length);
  const r=await f.mcp(request('tools/call',{name:'ask_model',arguments:ask('openai')}));assert.equal(r.result.structuredContent.text,'OpenAI mock answer');
  assert.equal((await f.mcp(request('tools/call',{name:'notreal'}))).error.code,-32602);
  const error=await f.mcp(request('tools/call',{name:'ask_model',arguments:{}}));assert.equal(error.result.isError,true);
});
test('Every MCP tool has matching OpenAPI operation and proper read/write method',()=>{
  const spec=makeOpenAPI();assert.equal(spec.openapi,'3.1.0');
  for(const t of TOOL_DEFS){const op=spec.paths['/v1/tools/'+t.name][t.annotations.readOnlyHint?'get':'post'];assert.equal(op.operationId,t.name);assert.deepEqual(op.security,[{BridgeBearer:[]}]);}
});
test('Config rejects public listener and non-loopback Muse4AI host; placeholder HTTP token rejected',()=>{
  assert.throws(()=>config({BRIDGE_HOST:'0.0.0.0'}));assert.throws(()=>config({MUSE4AI_BASE_URL:'https://example.com'}));
  const f=fixture({BRIDGE_TOKEN:'REPLACE_ME'});assert.throws(()=>createHTTP(f.cfg,f.service,f.mcp),e=>e.code==='http_token_required');
});
// Test HTTP routing without opening a socket: invoke the Node handler with an in-memory request/response.
async function simulate(server,{method='GET',url='/',headers={},body}={}){
  const req=Readable.from(body===undefined?[]:[Buffer.from(typeof body==='string'?body:JSON.stringify(body))]);
  req.method=method;req.url=url;req.headers={host:'127.0.0.1:47822',...headers};
  let status=0,out='',responseHeaders={};
  const res=new Writable({write(chunk,enc,cb){out+=chunk.toString();cb();}});res.headersSent=false;
  res.writeHead=(s,h)=>{status=s;responseHeaders=h;res.headersSent=true;return res;};
  const finish=new Promise(resolve=>res.on('finish',resolve));
  await server.listeners('request')[0](req,res);await finish;
  return {status,headers:responseHeaders,body:out?JSON.parse(out):null};
}
test('HTTP rejects bad auth, host, origin; exposes schema; MCP and JSON routes work with mocks',async()=>{
  const f=fixture(),s=createHTTP(f.cfg,f.service,f.mcp), auth={authorization:'Bearer '+f.cfg.token,'content-type':'application/json'};
  assert.equal((await simulate(s,{url:'/v1/tools/bridge_status'})).status,401);
  assert.equal((await simulate(s,{url:'/v1/tools/bridge_status',headers:{...auth,host:'evil.example'}})).status,403);
  assert.equal((await simulate(s,{url:'/v1/tools/bridge_status',headers:{...auth,origin:'https://evil.example'}})).status,403);
  assert.equal((await simulate(s,{url:'/openapi.json'})).body.openapi,'3.1.0');
  const r=await simulate(s,{method:'POST',url:'/v1/tools/ask_model',headers:auth,body:ask('gemini')});assert.equal(r.status,200);assert.equal(r.body.text,'Gemini mock answer');
  assert.equal((await simulate(s,{url:'/v1/tools/get_thread?thread_id='+r.body.thread_id,headers:auth})).body.thread.id,r.body.thread_id);
  const m=await simulate(s,{method:'POST',url:'/mcp',headers:auth,body:{jsonrpc:'2.0',id:1,method:'tools/list'}});assert.equal(m.body.result.tools.length,9);
  const n=await simulate(s,{method:'POST',url:'/mcp',headers:auth,body:{jsonrpc:'2.0',method:'notifications/initialized'}});assert.equal(n.status,202);
  assert.equal((await simulate(s,{url:'/mcp',headers:auth})).status,405);
  assert.equal((await simulate(s,{method:'POST',url:'/mcp',headers:auth,body:'{' })).body.error.code,-32700);
});
test('State-file process lock prevents two writers and can be released',async()=>{
  const {acquireLock}=await import('../src/store.mjs');const dir=mkdtempSync(join(tmpdir(),'digitum-lock-test-'));
  try{const file=join(dir,'state.json'),r=acquireLock(file);assert.throws(()=>acquireLock(file),e=>e.code==='state_locked');r();const r2=acquireLock(file);r2();}finally{rmSync(dir,{recursive:true,force:true});}
});
test('HTTP rejects legacy/unknown MCP protocol headers and unknown REST fields',async()=>{
  const f=fixture(),s=createHTTP(f.cfg,f.service,f.mcp),auth={authorization:'Bearer '+f.cfg.token,'content-type':'application/json'};
  assert.equal((await simulate(s,{method:'POST',url:'/mcp',headers:{...auth,'mcp-protocol-version':'not-real'},body:{jsonrpc:'2.0',id:1,method:'ping'}})).status,400);
  assert.equal((await simulate(s,{method:'POST',url:'/v1/tools/ask_model',headers:auth,body:{...ask('openai'),consumer_chat:'xyz'}})).status,400);
  assert.equal(f.calls.length,0);
});
test('Executable stdio smoke test uses no real credentials and returns MCP JSON only',async()=>{
  const {spawnSync}=await import('node:child_process');const dir=mkdtempSync(join(tmpdir(),'digitum-stdio-test-'));
  try {
    const req=[{jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-11-25'}},{jsonrpc:'2.0',method:'notifications/initialized'},{jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'bridge_status',arguments:{}}}].map(x=>JSON.stringify(x)).join('\n')+'\n';
    const p=spawnSync(process.execPath,['src/index.mjs','stdio'],{input:req,encoding:'utf8',env:{BRIDGE_DATA_FILE:join(dir,'state.json')},timeout:5000});
    assert.equal(p.status,0,p.stderr);const lines=p.stdout.trim().split('\n').map(JSON.parse);assert.equal(lines.length,2);assert.equal(lines[1].result.structuredContent.providers.every(x=>!x.configured),true);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
