export class BridgeError extends Error {
  constructor(code, message, status = 400, extra = {}) {
    super(message); this.name = 'BridgeError'; this.code = code; this.status = status; this.extra = extra;
  }
}
export function publicError(error) {
  if (error instanceof BridgeError) return {code:error.code,message:error.message,...error.extra};
  return {code:'internal_error',message:'Internal bridge error. Inspect local configuration; secrets are not returned.'};
}
export function insist(ok, message, code='invalid_input', status=400) {
  if (!ok) throw new BridgeError(code,message,status);
}
