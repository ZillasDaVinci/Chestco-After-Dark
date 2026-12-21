// Local send backoff only; backend quota enforcement/rate checks remain authoritative.
export const MESSAGE_QUOTA_PAUSE_MS=60000;
let pausedUntil=0;
export function resourceExhausted(error:unknown) {
  return typeof error==='object'&&error!==null&&'code' in error&&String(error.code).includes('resource-exhausted');
}
export function assertMessageQuota(now=Date.now()){
  if(now<pausedUntil)throw Error('Messaging capacity is temporarily limited. Please wait '+Math.ceil((pausedUntil-now)/1000)+' seconds before retrying.');
}
export async function withMessageQuotaGuard<T>(send:()=>Promise<T>):Promise<T>{
  assertMessageQuota();
  try{return await send();}
  catch(error){
    if(resourceExhausted(error)){
      pausedUntil=Date.now()+MESSAGE_QUOTA_PAUSE_MS;
      throw Error('Messaging capacity is temporarily limited. Sending is paused for 60 seconds in this tab. Your message was not confirmed; check your inbox or room before retrying.');
    }
    throw error;
  }
}
