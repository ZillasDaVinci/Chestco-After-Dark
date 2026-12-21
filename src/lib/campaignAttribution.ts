/** Batch 28: first-touch campaign attribution, device-local only.
 * This module does not transmit identifiers or claim registration conversions.
 * No account IDs, emails, IP addresses or fingerprints are collected.
 */
export type CampaignTouch={source:string;medium:string;campaign:string;capturedAt:string};
export const CAMPAIGN_KEY='chestco-campaign-first-touch-v1';
const clean=(value:string|null)=>value?.trim().slice(0,80).replace(/[^a-zA-Z0-9_ .-]/g,'')??'';
export function parseCampaign(search:string):CampaignTouch|null{
 const params=new URLSearchParams(search);
 const source=clean(params.get('utm_source'));
 const medium=clean(params.get('utm_medium'));
 const campaign=clean(params.get('utm_campaign'));
 if(!source&&!medium&&!campaign)return null;
 return {source,medium,campaign,capturedAt:new Date().toISOString()};
}
export function captureFirstCampaign(storage:Pick<Storage,'getItem'|'setItem'>,search:string):CampaignTouch|null{
 try{
  const existing=storage.getItem(CAMPAIGN_KEY);
  if(existing){const parsed=JSON.parse(existing) as CampaignTouch;if(parsed&&typeof parsed.source==='string'&&typeof parsed.capturedAt==='string')return parsed;}
  const touch=parseCampaign(search);
  if(touch)storage.setItem(CAMPAIGN_KEY,JSON.stringify(touch));
  return touch;
 }catch{return null;}
}
