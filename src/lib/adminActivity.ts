import type { User } from 'firebase/auth';
import { workerApiUrl } from './assets';

export type AdminAction = 'archive_seed' | 'research_draft_create' | 'submission_status' | 'correction_status' | 'tiktok_link';
export type AdminTarget = 'case' | 'draft' | 'submission' | 'correction' | 'tiktok';
export type ActivityInput = {action:AdminAction;targetType:AdminTarget;targetId:string;previousStatus?:string;nextStatus?:string};
export type ActivityRow = {id:string;at:number;actor:string;action:AdminAction;targetType:AdminTarget;targetId:string;previousStatus:string;nextStatus:string};
export const ACTIVITY_URL='/api/visitor-intelligence?activity=1';
export const ACTIVITY_READ_URL='/api/visitor-intelligence/summary?activity=1';
export async function recordAdminActivity(user:User,entry:ActivityInput):Promise<void> {
  const token=await user.getIdToken();
  const response=await fetch(workerApiUrl(ACTIVITY_URL),{
    method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify(entry),cache:'no-store'
  });
  if(!response.ok)throw new Error(response.status===403?'Journal administrator authorization failed':
    response.status===429?'Journal rate limit reached':'Journal service unavailable (HTTP '+response.status+')');
}
export async function fetchAdminActivity(user:User,signal:AbortSignal):Promise<ActivityRow[]> {
  const token=await user.getIdToken();
  const response=await fetch(workerApiUrl(ACTIVITY_READ_URL+'&limit=100'),{
    headers:{Authorization:'Bearer '+token},signal,cache:'no-store'
  });
  if(!response.ok)throw new Error(response.status===403?'Journal administrator authorization failed':
    response.status===429?'Journal rate limit reached':'Journal service unavailable (HTTP '+response.status+')');
  const result=await response.json();
  if(!Array.isArray(result.rows))throw new Error('Unexpected journal response');
  return result.rows;
}
