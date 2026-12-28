import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createTenant, handle, RETENTION_MS } from '../src/worker/app.mjs';
import { publicError } from '../src/errors.mjs';
const hash=v=>createHash('sha256').update(v).digest('hex');
const env={TOKEN_HASHES:JSON.stringify({owner:hash('owner-key'),reviewer:hash('reviewer-key')}),OPENAI_MODEL:'test-model',OPENAI_API_KEY:'provider-secret',DAILY_CALL_LIMIT:'3'};
function setup(fetcher) {
  const calls=[],tenants={};
  const upstream=fetcher??(async(url,init)=>{calls.push({url,init});return Response.json({id:'r1',status:'completed',output:[{type:'message',content:[{type:'output_text',text:'answer '+calls.length}]}]});});
  const tenantFor=name=>{
    if(!tenants[name]) {
      const db=new DatabaseSync(':memory:');
      const t=createTenant(env,{exec:(q,...a)=>/^SELECT/.test(q)?db.prepare(q).all(...a):(db.prepare(q).run(...a),[])},upstream);
      tenants[name]={...t,tool:async(n,a)=>{try{return {status:200,body:await t.service.call(n,a)};}catch(e){return {status:e.status??500,body:publicError(e)};}}};
    }
    return tenants[name];
  };
  const send=(path,{key='owner-key',body,method,headers={}}={})=>handle(new Request('https://bridge.test'+path,{method:method??(body?'POST':'GET'),headers:{...(key?{authorization:'Bearer '+key}:{}),...(body?{'content-type':'application/json'}:{}),...headers},body:body&&JSON.stringify(body)}),env,tenantFor);
  return {send,calls,tenantFor};
}
const ask=(request_id,extra={})=>({body:{provider:'openai',prompt:'hi',request_id,...extra}});
test('Hosted auth: missing and wrong keys rejected, bearer and x-api-key accepted, browser origin refused', async()=>{
  const {send}=setup();
  assert.equal((await send('/v1/tools/bridge_status',{key:null})).status,401);
  assert.equal((await send('/v1/tools/bridge_status',{key:'nope'})).status,401);
  assert.equal((await send('/v1/tools/bridge_status',{key:null,headers:{'x-api-key':'owner-key'}})).status,200);
  assert.equal((await send('/v1/tools/bridge_status',{headers:{origin:'https://evil.test'}})).status,403);
  const text=await (await send('/v1/tools/bridge_status')).text();
  assert.ok(!text.includes('provider-secret')&&!text.includes('muse4ai'));
});
test('Hosted MCP lists only hosted tools and refuses Muse4AI tools', async()=>{
  const {send}=setup(),rpc=(method,params)=>send('/mcp',{body:{jsonrpc:'2.0',id:1,method,params}}).then(r=>r.json());
  assert.equal((await rpc('initialize',{protocolVersion:'2025-06-18'})).result.protocolVersion,'2025-06-18');
  assert.deepEqual((await rpc('tools/list')).result.tools.map(t=>t.name),['bridge_status','ask_model','get_thread','delete_thread']);
  assert.equal((await rpc('tools/call',{name:'assign_muse_task',arguments:{}})).error.code,-32602);
  assert.equal((await send('/mcp',{body:{jsonrpc:'2.0',method:'notifications/initialized'}})).status,202);
  assert.equal((await send('/mcp')).status,405);
});
test('Hosted threads persist, continue, replay without resending and stay isolated per key', async()=>{
  const {send,calls}=setup();
  const first=await (await send('/v1/tools/ask_model',ask('a'))).json();
  assert.equal(calls[0].init.redirect,'manual');
  assert.equal((await (await send('/v1/tools/ask_model',ask('a'))).json()).replayed,true);
  assert.equal(calls.length,1);
  await send('/v1/tools/ask_model',ask('b',{thread_id:first.thread_id}));
  assert.equal(JSON.parse(calls[1].init.body).input.length,3);
  const path='/v1/tools/get_thread?thread_id='+first.thread_id;
  assert.equal((await (await send(path)).json()).thread.messages.length,4);
  assert.equal((await send(path,{key:'reviewer-key'})).status,404);
});
test('Hosted delete removes thread and saved answers, and the request ID is not resent', async()=>{
  const {send,calls,tenantFor}=setup();
  const {thread_id}=await (await send('/v1/tools/ask_model',ask('a'))).json();
  assert.equal((await (await send('/v1/tools/delete_thread',{body:{thread_id}})).json()).deleted,true);
  assert.equal((await send('/v1/tools/get_thread?thread_id='+thread_id)).status,404);
  assert.equal(tenantFor('owner').store.one('SELECT result FROM operations').result,null);
  assert.equal((await send('/v1/tools/ask_model',ask('a'))).status,409);
  assert.equal(calls.length,1);
});
test('Hosted daily limit and retention purge', async()=>{
  const {send,tenantFor}=setup();
  for(const id of ['a','b','c'])assert.equal((await send('/v1/tools/ask_model',ask(id))).status,200);
  assert.equal((await send('/v1/tools/ask_model',ask('d'))).status,429);
  assert.equal((await send('/v1/tools/ask_model',{key:'reviewer-key',...ask('d')})).status,200);
  const {store}=tenantFor('owner');
  store.purge(RETENTION_MS);assert.equal(store.one('SELECT count(*) n FROM threads').n,3);
  store.now=()=>Date.now()+RETENTION_MS+1000;store.purge(RETENTION_MS);
  assert.equal(store.one('SELECT count(*) n FROM threads').n,0);
  assert.equal(store.one('SELECT count(*) n FROM operations').n,0);
});
test('Hosted upstream redirect is an error and is not followed', async()=>{
  const {send}=setup(async()=>new Response(null,{status:302,headers:{location:'https://evil.test'}}));
  assert.equal((await send('/v1/tools/ask_model',ask('a'))).status,502);
});
test('Hosted public pages and schema need no key', async()=>{
  const {send}=setup();
  for(const p of ['/','/privacy','/terms','/health'])assert.equal((await send(p,{key:null})).status,200);
  const doc=await (await send('/openapi.json',{key:null})).json();
  assert.equal(doc.servers[0].url,'https://bridge.test');assert.equal(Object.keys(doc.paths).length,4);
});
test('Local store deletes a thread with its saved answers', async()=>{
  const {Store}=await import('../src/store.mjs');const s=new Store();
  s.data.threads.t={};s.start('a','sig');s.complete('a',{thread_id:'t',text:'x'});
  assert.equal(s.deleteThread('t'),true);assert.ok(!JSON.stringify(s.data).includes('"x"'));
  assert.throws(()=>s.start('a','sig'),{code:'needs_review'});
});
