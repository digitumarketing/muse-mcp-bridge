import { BridgeError, insist } from './errors.mjs';
import { upstream, jsonInit } from './net.mjs';
// Muse4AI v2.1.1-beta.4 verified REST routes. Never accesses Muse private APIs directly.
export function createMuse4AI(config, fetcher=globalThis.fetch) {
  const m=config.muse;
  function enabled() { insist(m.token && m.employees.length,'Muse4AI return adapter is not configured.','muse_unconfigured',503); }
  function headers(){return {authorization:'Bearer '+m.token};}
  function allow(handle){const h=String(handle||'').replace(/^@/,'');insist(m.employees.includes(h),'Employee not allowlisted.','employee_forbidden',403);return h;}
  const get=(path, timeout=config.timeoutMs)=>{enabled();return upstream(fetcher,m.baseUrl+'/v1'+path,{method:'GET',headers:headers()},timeout);};
  const post=(path,body,extra={})=>{enabled();return upstream(fetcher,m.baseUrl+'/v1'+path,jsonInit({...headers(),...extra},body),config.timeoutMs);};
  function verifyTask(data, expected=null) {
    const task=data?.task;
    insist(task && /^V-\d{4,}$/.test(task.id),'Unexpected Muse4AI task response.','muse_invalid_response',502);
    if(expected) insist(task.id===expected,'Muse4AI task ID mismatch.','muse_invalid_response',502);
    allow(task.employee?.handle);
    // Do not return signed download URLs, arbitrary logs or internal account metadata.
    return {id:task.id,employee:task.employee.handle,status:task.status,title:task.title??null,
      text:typeof task.result?.text==='string'?task.result.text:null,truncated:!!task.result?.truncated,
      actions:Array.isArray(task.actions)?task.actions:[],timed_out:!!data.timed_out};
  }
  return {
    async list() { const r=await get('/employees');return {employees:(r.employees||[]).filter(e=>m.employees.includes(e.handle)).map(e=>({handle:e.handle,name:e.name,status:e.status,description:e.description,open_tasks:e.open_tasks,running_tasks:e.running_tasks}))}; },
    async assign({employee,prompt,request_id}) {
      const h=allow(employee);
      return verifyTask(await post('/tasks',{employee:h,prompt,autonomous:false},{'Idempotency-Key':request_id}));
    },
    async task(code,wait=0) {
      insist(/^V-\d{4,}$/.test(code),'Invalid Muse4AI task code.');
      return verifyTask(await get('/tasks/'+encodeURIComponent(code)+(wait?'/wait?timeout='+wait:''),Math.max(config.timeoutMs,(wait+5)*1000)),code);
    },
    async reply(code,message) {
      const task=await this.task(code);
      insist(task.status==='done','Muse4AI task must be done before a follow-up.','muse_task_not_done',409);
      return verifyTask(await post('/tasks/'+encodeURIComponent(code)+'/messages',{message}),code);
    }
  };
}
