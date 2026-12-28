import { TOOL_DEFS } from './tools.mjs';
const baseResponses={'400':{description:'Invalid arguments'},'401':{description:'Missing or invalid connector credential'},'403':{description:'Forbidden'},'404':{description:'Unknown resource'},'409':{description:'Conflict or uncertain attempt requiring review'},'502':{description:'Upstream failure'},'503':{description:'Integration not configured'}};
const LOCAL={tools:TOOL_DEFS,description:'Local-first cross-model inference and optional Muse4AI tasks, not consumer chat access. Connector submission is unverified.',
  server:{url:'http://127.0.0.1:47822',description:'Local default. Replace with approved HTTPS origin only after authorization.'}};
export function makeOpenAPI({tools,description,server}=LOCAL) {
  const paths={};
  for(const tool of tools) {
    const path='/v1/tools/'+tool.name;
    const common={operationId:tool.name,summary:tool.name.replaceAll('_',' '),description:tool.description,security:[{BridgeBearer:[]}],
      responses:{'200':{description:'Tool result',content:{'application/json':{schema:{type:'object',additionalProperties:true}}}},...baseResponses}};
    // Read-only operations use GET with explicit query fields; writes are POST.
    if(tool.annotations.readOnlyHint) {
      paths[path]={get:{...common,parameters:Object.entries(tool.inputSchema.properties).map(([name,schema])=>({name,in:'query',required:tool.inputSchema.required.includes(name),schema}))}};
    } else {
      paths[path]={post:{...common,requestBody:{required:true,content:{'application/json':{schema:tool.inputSchema}}}}};
    }
  }
  return {openapi:'3.1.0',info:{title:'Digitum Model Bridge',version:'0.1.0',description},servers:[server],paths,components:{securitySchemes:{BridgeBearer:{type:'http',scheme:'bearer'}}}};
}
