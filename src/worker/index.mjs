import { DurableObject } from 'cloudflare:workers';
import { createTenant, handle, RETENTION_MS } from './app.mjs';
import { BridgeError, publicError } from '../errors.mjs';
const DAY=24*60*60*1000;
export class BridgeTenant extends DurableObject {
  constructor(ctx,env) {
    super(ctx,env);
    this.tenant=createTenant(env,ctx.storage.sql);
    ctx.blockConcurrencyWhile(async()=>{if(await ctx.storage.getAlarm()===null)await ctx.storage.setAlarm(Date.now()+DAY);});
  }
  mcp(message) {return this.tenant.mcp(message);}
  async tool(name,args) {
    try {return {status:200,body:await this.tenant.service.call(name,args)};}
    catch(e) {return {status:e instanceof BridgeError?e.status:500,body:publicError(e)};}
  }
  async alarm() {this.tenant.store.purge(RETENTION_MS);await this.ctx.storage.setAlarm(Date.now()+DAY);}
}
export default {
  fetch(req,env) {return handle(req,env,name=>env.TENANTS.get(env.TENANTS.idFromName(name)));}
};
