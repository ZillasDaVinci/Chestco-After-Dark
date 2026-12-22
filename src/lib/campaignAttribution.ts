// Never retain an arbitrary query, referrer, query string parameter or account ID.
export const CAMPAIGN_KEY='chestco:first-touch:v2';
export const validCode=(s:unknown):s is string=>typeof s==='string'&&/^i_[a-f0-9]{32}$/.test(s);
const sources=['tiktok','facebook','instagram','google','bing','reddit','youtube'];
const campaigns=['archive','haunted-history','podcast','app','live-cameras','investigation','archive_invite','case_share','achievement'];
const media=['direct','referral','social','organic','email','paid'];
const bucket=(v:string,values:string[])=>values.includes(v)?v:'other';
const knownHost=(host:string,base:string)=>host===base||host.endsWith('.'+base);
export type Touch={source:string;medium:string;campaign:string;code:string;at:number};
export function measurementAllowed(){
  return (navigator as Navigator&{globalPrivacyControl?:boolean}).globalPrivacyControl!==true
    && navigator.doNotTrack!=='1' && (window as Window&{doNotTrack?:string}).doNotTrack!=='1';
}
const sourceAliases:Record<string,string>={tt:'tiktok',tiktok_bio:'tiktok','tiktok-bio':'tiktok',tiktok_video:'tiktok',ig:'instagram',insta:'instagram',fb:'facebook',yt:'youtube'};
export function parseCampaign(search:string,referrer='',now=Date.now(),allowed=true,userAgent=''):Touch {
  const q=new URLSearchParams(search),ref=q.get('ref');
  const code=validCode(ref)?ref:'';
  if(!allowed)return {source:'unknown',medium:'unknown',campaign:'unknown',code,at:now};
  const tag=(name:string)=>q.get('utm_'+name)?.trim().toLowerCase()||'';
  const rawSource=tag('source')||(q.get('src')||q.get('from')||'').trim().toLowerCase();
  const normSource=sourceAliases[rawSource]||rawSource;
  let source=normSource?bucket(normSource,sources):'direct';
  if(!normSource&&referrer){
    try{
      const host=new URL(referrer).hostname.toLowerCase();
      if(!['chestcoafterdark.com','www.chestcoafterdark.com','zillasdavinci.github.io'].includes(host)){
        source=sources.find(s=>knownHost(host,s+'.com'))
          ||(knownHost(host,'tiktokv.com')||knownHost(host,'bytedance.com')?'tiktok'
          :knownHost(host,'youtu.be')?'youtube'
          :knownHost(host,'fb.com')?'facebook':'other');
      }
    }catch{source='other';}
  }
  if(source==='direct'&&userAgent){
    if(/\b(tiktok|musical_ly|bytedancewebview|bytelocale|trill)\b/i.test(userAgent))source='tiktok';
    else if(/\binstagram\b/i.test(userAgent))source='instagram';
    else if(/\b(fban|fbav|fb_iab)\b/i.test(userAgent))source='facebook';
  }
  const medium=tag('medium')?bucket(['cpc','ppc','paid_social'].includes(tag('medium'))?'paid':tag('medium'),media):
    ['google','bing'].includes(source)?'organic':source==='direct'?'direct':source==='other'?'referral':'social';
  const rawCampaign=tag('campaign');
  const normCampaign=(rawCampaign==='tiktok_bio'||rawCampaign==='tiktok-bio'||rawCampaign==='bio')?'archive':rawCampaign;
  return {source:code?'investigator':source,medium:code?'referral':medium,
    campaign:normCampaign?bucket(normCampaign,campaigns):code?'archive_invite':'none',code,at:now};
}
let memory:Touch|null=null;
const maxAge=24*60*60*1000;
export function captureFirstCampaign(){
  const now=Date.now(),allowed=measurementAllowed();
  const ua=typeof navigator!=='undefined'?navigator.userAgent||'':'';
  const next=parseCampaign(location.search,document.referrer,now,allowed,ua);
  try{
    localStorage.removeItem('chestco-pending-referral-v1');
    localStorage.removeItem('chestco-campaign-first-touch-v1');
  }catch{/* Storage is optional during a popup sign-in. */}
  try{
    const raw=sessionStorage.getItem(CAMPAIGN_KEY);
    const saved:Touch|null=raw?JSON.parse(raw):null;
    if(allowed&&saved&&Number.isFinite(saved.at)&&now>=saved.at&&now-saved.at<maxAge
        &&[...sources,'direct','other','investigator'].includes(saved.source)
        &&[...campaigns,'other','none'].includes(saved.campaign)&&[...media,'other'].includes(saved.medium)
        &&(validCode(saved.code)||saved.code==='')&&(!next.code||saved.code)){
      memory={source:saved.source,medium:saved.medium,campaign:saved.campaign,code:saved.code,at:saved.at};
      return;
    }
  }catch{/* Ignore malformed or unavailable session storage. */}
  memory=next;
  try{
    if(allowed||next.code)sessionStorage.setItem(CAMPAIGN_KEY,JSON.stringify(next));
    else sessionStorage.removeItem(CAMPAIGN_KEY);
  }catch{/* Retain only in memory. */}
}
export function pendingTouch(){
  if(!memory||Date.now()-memory.at>=maxAge)return parseCampaign('','',Date.now(),false);
  return measurementAllowed()?memory:{...memory,campaign:'unknown',medium:'unknown',source:'unknown'};
}
export function clearTouch(){
  memory=null;
  try{sessionStorage.removeItem(CAMPAIGN_KEY);}catch{/* No pending storage. */}
}
