import { BridgeError } from '../errors.mjs';
// Same contract as ../store.mjs, backed by one SQLite Durable Object per connector credential.
// `sql` is ctx.storage.sql: exec(query,...bindings) returns an iterable of row objects.
export class SqlStore {
  constructor(sql, now=Date.now) {
    this.sql=sql; this.now=now;
    sql.exec('CREATE TABLE IF NOT EXISTS threads (id TEXT PRIMARY KEY, body TEXT NOT NULL, updated INTEGER NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS operations (id TEXT PRIMARY KEY, signature TEXT NOT NULL, status TEXT NOT NULL, thread_id TEXT, result TEXT, updated INTEGER NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS usage (day TEXT PRIMARY KEY, calls INTEGER NOT NULL)');
    // tools.mjs reads and assigns store.data.threads[id] and reads store.data.operations[key].
    this.data={
      threads:new Proxy({}, {
        get:(_,id)=>{const r=this.one('SELECT body FROM threads WHERE id=?',id);return r&&JSON.parse(r.body);},
        set:(_,id,t)=>{this.sql.exec('INSERT INTO threads VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body, updated=excluded.updated',id,JSON.stringify(t),this.now());return true;}
      }),
      operations:new Proxy({}, {get:(_,id)=>this.one('SELECT signature,status FROM operations WHERE id=?',id)})
    };
  }
  one(query,...args) { return [...this.sql.exec(query,...args)][0]; }
  key(id) { return id; }
  start(id,signature) {
    const prior=this.one('SELECT signature,status,result FROM operations WHERE id=?',id);
    if(prior) {
      if(prior.signature!==signature) throw new BridgeError('idempotency_conflict','Request ID already used for different arguments.',409);
      if(prior.status==='done') return {replay:true,result:JSON.parse(prior.result)};
      throw new BridgeError('needs_review','Previous attempt was not confirmed, or its thread was deleted. Do not resend blindly; use a new request ID after checking provider usage.',409);
    }
    this.sql.exec('INSERT INTO operations (id,signature,status,updated) VALUES (?,?,?,?)',id,signature,'pending',this.now());
    return {replay:false};
  }
  complete(id,result) { this.sql.exec('UPDATE operations SET status=?, thread_id=?, result=?, updated=? WHERE id=?','done',result.thread_id??null,JSON.stringify(result),this.now(),id); }
  fail(id) { this.sql.exec('UPDATE operations SET status=?, updated=? WHERE id=?','needs_review',this.now(),id); }
  deleteThread(id) {
    const existed=!!this.one('SELECT id FROM threads WHERE id=?',id);
    this.sql.exec('DELETE FROM threads WHERE id=?',id);
    this.sql.exec("UPDATE operations SET status='deleted', result=NULL WHERE thread_id=?",id);
    return existed;
  }
  countCall(limit) {
    const day=new Date(this.now()).toISOString().slice(0,10);
    const used=this.one('SELECT calls FROM usage WHERE day=?',day)?.calls??0;
    if(used>=limit) throw new BridgeError('daily_limit','Daily model request limit reached for this credential. It resets at 00:00 UTC.',429);
    this.sql.exec('INSERT INTO usage VALUES (?,1) ON CONFLICT(day) DO UPDATE SET calls=calls+1',day);
  }
  purge(retentionMs) {
    const cutoff=this.now()-retentionMs;
    this.sql.exec('DELETE FROM threads WHERE updated<?',cutoff);
    this.sql.exec('DELETE FROM operations WHERE updated<?',cutoff);
    this.sql.exec('DELETE FROM usage WHERE day<?',new Date(cutoff).toISOString().slice(0,10));
  }
}
