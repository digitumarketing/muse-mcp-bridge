import { existsSync, readFileSync, writeFileSync, renameSync, mkdirSync, chmodSync, openSync, closeSync, unlinkSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { BridgeError } from './errors.mjs';
// One process per state file. A crash leaves a lock intentionally; inspect the PID before manual removal.
export function acquireLock(file) {
  mkdirSync(dirname(file),{recursive:true,mode:0o700});
  const lock=file+'.lock';
  let fd;
  try {fd=openSync(lock,'wx',0o600);}
  catch(e){throw new BridgeError('state_locked','State is locked by another process or a prior crash. Check the owner before removing the lock.',409);}
  try {writeFileSync(fd,String(process.pid)+'\n');} finally {closeSync(fd);}
  let released=false;
  return ()=>{if(!released){released=true;try{unlinkSync(lock);}catch{}}};
}
export class Store {
  constructor(file=null) {
    this.file=file;
    this.data={version:1,threads:{},operations:{},museTasks:{}};
    if(file && existsSync(file)) {
      const d=JSON.parse(readFileSync(file,'utf8'));
      if(d.version!==1 || !d.threads || !d.operations || !d.museTasks) throw new Error('Unsupported state file.');
      this.data=d;
    }
  }
  save() {
    if(!this.file) return;
    mkdirSync(dirname(this.file),{recursive:true,mode:0o700});
    const tmp=this.file+'.'+randomUUID()+'.tmp';
    writeFileSync(tmp,JSON.stringify(this.data,null,2),{mode:0o600,flag:'wx'});
    renameSync(tmp,this.file); chmodSync(this.file,0o600);
  }
  key(id) { return 'op:'+id; }
  start(id,signature) {
    const k=this.key(id), prior=this.data.operations[k];
    if(prior) {
      if(prior.signature!==signature) throw new BridgeError('idempotency_conflict','Request ID already used for different arguments.',409);
      if(prior.status==='done') return {replay:true,result:prior.result};
      throw new BridgeError('needs_review','Previous attempt was not confirmed. Do not resend blindly; inspect provider or Muse4AI status.',409);
    }
    this.data.operations[k]={signature,status:'pending'};this.save();
    return {replay:false};
  }
  // Drops the thread and every saved answer from it. Request IDs stay reserved so a replay cannot resend.
  deleteThread(id) {
    const existed=Object.hasOwn(this.data.threads,id);
    delete this.data.threads[id];
    for(const op of Object.values(this.data.operations)) if(op.result?.thread_id===id){delete op.result;op.status='deleted';}
    this.save();return existed;
  }
  complete(id,result) { const op=this.data.operations[this.key(id)];op.status='done';op.result=result;this.save(); }
  fail(id) { const op=this.data.operations[this.key(id)]; if(op) {op.status='needs_review';this.save();} }
}
