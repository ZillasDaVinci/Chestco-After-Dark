// Exercise the production client methods with test identities and an emulator-only
// database adapter. Nothing here initializes the live app or reads its config.
import {build} from 'esbuild';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {doc,getDoc,serverTimestamp,Timestamp,writeBatch} from 'firebase/firestore';

export async function reviewClient(env,admin){
  assert(process.env.FIRESTORE_EMULATOR_HOST,'The client review requires the local emulator');
  const result=await build({stdin:{resolveDir:process.cwd(),contents:[
    "export { createAmbienceReader } from './src/lib/ambienceReport';",
    "export * from './src/lib/directMessages';",
    "export * from './src/lib/referrals';",
    "export * from './src/lib/community';",
    "export { captureFirstCampaign } from './src/lib/campaignAttribution';",
    "export { loadGrowth } from './src/components/GrowthIntelligence';",
    "export * from './src/lib/firebase';"
  ].join('\n')},bundle:true,write:false,format:'esm',platform:'node',packages:'external',plugins:[{
    name:'emulator-only',
    setup(builder){
      builder.onResolve({filter:/^\.{1,2}\/(src\/)?(lib\/)?firebase$/},()=>({path:'emulator',namespace:'mock'}));
      builder.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:
        "export let db; export const auth={currentUser:null}; export function select(client,user){db=client;auth.currentUser=user;} export function isVerifiedAdminEmail(email,verified){return verified&&email==='admin@example.invalid';}"
      }));
    }
  }]});
  const source=result.outputFiles[0].text;
  assert(!source.includes('initializeApp('));
  const dir=await mkdtemp(join(process.cwd(),'.review-'));
  try{
    const module=join(dir,'client.mjs');
    await writeFile(module,source);
    const api=await import(pathToFileURL(module).href);
    const store=new Map();
    globalThis.localStorage=globalThis.sessionStorage={getItem:k=>store.get(k),removeItem:k=>store.delete(k),setItem:(k,v)=>store.set(k,v)};
    globalThis.document={referrer:''};globalThis.window=new EventTarget();
    const user=name=>({uid:'dm-'+name,email:'dm-'+name+'@example.invalid',emailVerified:true,isAnonymous:false});
    const db=u=>env.authenticatedContext(u.uid,{email:u.email,email_verified:true,firebase:{sign_in_provider:'google.com',identities:{}}}).firestore();
    const one=user('north'),two=user('south'),a=db(one),b=db(two);
    const register=async(client,u,name,search)=>{
      api.select(client,u);
      globalThis.location={search};api.captureFirstCampaign();
      await api.registerProfile(u,{uid:u.uid,email:u.email,username:name,displayName:name,avatarUrl:'',createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
      await api.enableDirectory(u);
    };
    const code='i_'+'a'.repeat(32);
    await register(a,one,'Northern','?ref='+code+'&utm_campaign=archive_invite');
    await register(b,two,'Southern','?utm_source=tiktok&utm_medium=social');
    assert.equal((await getDoc(doc(admin,'growthSignups',one.uid))).data().code,code);
    assert.equal((await getDoc(doc(admin,'growthSignups',two.uid))).data().source,'tiktok');
    await api.subscribeNewsletter(two.uid);
    await api.subscribeNewsletter(two.uid);
    assert.equal((await getDoc(doc(b,'newsletterSubscribers',two.uid))).data().consent,true);
    await api.unsubscribeNewsletter(two.uid);
    api.select(a,one);
    assert.equal((await api.findInvestigators('Sout',one.uid))[0].uid,two.uid);
    const draft=await api.saveDraft(one.uid,{toUid:two.uid,toName:'Southern',subject:'Synthetic',body:'Client test'});
    const id=await api.sendMessage(one,two.uid,'Synthetic','Client test',draft);
    assert.equal((await getDoc(doc(a,'dmAccounts',one.uid,'drafts',draft))).exists(),false);
    const first=(watch,uid)=>new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{stop();reject(Error('Server snapshot timeout'));},12000);
      const stop=watch(uid,value=>{clearTimeout(timer);stop();resolve(value);},error=>{clearTimeout(timer);stop();reject(error);});
    });
    assert.equal((await first(api.watchMail,one.uid)).rows[0].direction,'sent');
    api.select(b,two);
    assert.equal((await first(api.watchDirectory,two.uid)).username,'Southern');
    const mail=(await first(api.watchMail,two.uid)).rows[0];
    assert.equal(mail.id,id);assert.equal(mail.direction,'inbox');
    assert.equal((await api.getMessage(id)).body,'Client test');
    await api.updateMail(two.uid,id,{read:true,folder:'archived'});
    assert.equal((await first(api.watchMail,two.uid)).rows[0].folder,'archived');
    await assert.rejects(api.loadGrowth(two,7));
    await assert.rejects(api.createAmbienceReader()('7d'),e=>e.code==='permission-denied');
    const lead={uid:'test-owner',emailVerified:true,isAnonymous:false,email:'admin@example.invalid'};
    api.select(admin,lead);
    const growth=await api.loadGrowth(lead,7);
    assert.deepEqual(growth.warnings,[]);
    assert.equal(growth.stats.referrals,11);
    assert.equal(growth.stats.source.counts.get('tiktok'),1);
    assert.equal(growth.subscribers,0);
    // Emulator only. More than two pages share one timestamp so a timestamp
    // cursor alone would drop real sessions. Also cover a prior-day session.
    const now=Date.now();
    await env.withSecurityRulesDisabled(async context=>{
      const local=context.firestore();
      for(let start=0;start<1002;start+=400){
        const batch=writeBatch(local);
        for(let i=start;i<Math.min(1002,start+400);i++){
          const createdAt=Timestamp.fromMillis(now-(i===1001?26:1)*3600000);
          batch.set(doc(local,'ambienceSessions','amb_'+String(i).padStart(24,'0')),{
            createdAt,updatedAt:createdAt,day:createdAt.toDate().toISOString().slice(0,10),
            hourEt:14,topPage:'archive',device:'desktop',audioStarted:true,listenSec:180,asmrDetected:true
          });
        }
        await batch.commit();
      }
    });
    const read=api.createAmbienceReader(), pages=[];
    const day=await read('24h',{progress:n=>pages.push(n)});
    assert.deepEqual(pages,[500,1000,1001]);
    assert.equal(day.totalSessions,1001);
    assert.equal(day.totalListenMinutes,3003);
    assert.equal((await read('7d')).asmrSessions,1002);
    assert.equal((await read('24h')).totalSessions,1001);
    console.log('PASS actual Firestore client paged 1,002 emulator sessions, ties, time filters and member denial');
    console.log('PASS actual client registration, newsletter opt-in/out, discovery, draft, send, inbox delivery, read/archive, member denial and admin growth queries');
  }finally{await rm(dir,{recursive:true,force:true});}
}
