import { resolve } from 'node:path';
import { insist } from './errors.mjs';
const secret = v => typeof v === 'string' && v.trim() && !/^(REPLACE|YOUR_|PLACEHOLDER|<)/i.test(v.trim()) ? v.trim() : null;
const model = v => typeof v === 'string' && /^[A-Za-z0-9._:-]{1,160}$/.test(v) ? v : null;
const integer = (v, fallback, min, max) => {
  const n = v === undefined || v === '' ? fallback : Number(v);
  insist(Number.isInteger(n) && n >= min && n <= max, 'Invalid numeric environment setting.');
  return n;
};
export function readConfig(env=process.env) {
  const oa = env.OPENAI_AUTH_MODE || 'api_key';
  const ga = env.GEMINI_AUTH_MODE || 'api_key';
  insist(['api_key','siwc_token'].includes(oa), 'Unsupported OPENAI_AUTH_MODE.');
  insist(['api_key','oauth_token'].includes(ga), 'Unsupported GEMINI_AUTH_MODE.');
  const host=env.BRIDGE_HOST || '127.0.0.1';
  insist(['127.0.0.1','::1'].includes(host), 'Bridge binds only to loopback.');
  const url=new URL(env.MUSE4AI_BASE_URL || 'http://127.0.0.1:47821');
  insist(['http:','https:'].includes(url.protocol) && ['127.0.0.1','localhost','[::1]'].includes(url.hostname) && !url.username && !url.password && url.pathname==='/' && !url.search && !url.hash,
    'MUSE4AI_BASE_URL must be a loopback origin (no path, credentials, query or fragment).');
  const employees=(env.MUSE4AI_EMPLOYEES || '').split(',').map(s=>s.trim().replace(/^@/,'')).filter(Boolean);
  insist(employees.every(e=>/^[a-zA-Z0-9_-]{1,64}$/.test(e)), 'Invalid Muse4AI employee handle.');
  const providers={
    openai:{model:model(env.OPENAI_MODEL),mode:oa,token:secret(oa==='siwc_token'?env.OPENAI_SIWC_ACCESS_TOKEN:env.OPENAI_API_KEY)},
    claude:{model:model(env.ANTHROPIC_MODEL),mode:'api_key',token:secret(env.ANTHROPIC_API_KEY)},
    gemini:{model:model(env.GEMINI_MODEL),mode:ga,token:secret(ga==='oauth_token'?env.GEMINI_OAUTH_ACCESS_TOKEN:env.GEMINI_API_KEY),quotaProject:env.GEMINI_QUOTA_PROJECT || undefined},
  };
  return {
    host,port:integer(env.BRIDGE_PORT,47822,1,65535),token:secret(env.BRIDGE_TOKEN),
    allowedOrigins:(env.BRIDGE_ALLOWED_ORIGINS||'').split(',').map(s=>s.trim()).filter(Boolean),
    dataFile:resolve(env.BRIDGE_DATA_FILE || './data/state.json'),
    maxOutputTokens:integer(env.MAX_OUTPUT_TOKENS,2048,128,16384),
    timeoutMs:integer(env.UPSTREAM_TIMEOUT_MS,60000,1000,180000),
    providers, muse:{baseUrl:url.origin,token:secret(env.MUSE4AI_TOKEN),employees:[...new Set(employees)]}
  };
}
