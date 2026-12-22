import type {CaseFile} from '../types';

const base='https://zillasdavinci.github.io/Chestco-After-Dark/';
export function caseLink(record:Pick<CaseFile,'id'|'workflowStage'>){
  return record.workflowStage==='Published'&&/^cada-\d{4}$/.test(record.id)
    ? base+'cases/'+record.id+'/?utm_medium=social&utm_campaign=case_share':'';
}
export function badgeLink(id:string){
  return /^[a-z-]+$/.test(id)?base+'achievements/?utm_medium=social&utm_campaign=achievement#'+id:'';
}
export async function sharePublic(title:string,url:string){
  if(!url||!url.startsWith(base))return 'Unavailable';
  if(navigator.share){
    try{await navigator.share({title,text:title,url});return 'Shared';}
    catch(e){if((e as Error)?.name==='AbortError')return '';}
  }
  try{await navigator.clipboard.writeText(title+'\n'+url);return 'Copied';}
  catch{return 'Copy link manually';}
}
