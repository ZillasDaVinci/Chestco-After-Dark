import {chromium,devices} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {spawn} from 'node:child_process';
const html='dashboard-ci-fixture.html',tsx='dashboard-ci-fixture.tsx';
const fixture=[
 "import React,{useState} from 'react';",
 "import {createRoot} from 'react-dom/client';",
 "import type {User} from 'firebase/auth';",
 "import type {CaseFile} from './src/types';",
 "import {InvestigatorDashboard} from './src/components/InvestigatorDashboard';",
 "import {keyFor,makeInvestigation} from './src/lib/investigatorWorkspace';",
 "import './src/index.css';",
 "const a={id:'a',caseNumber:'CADA-A',title:'Historic case A',municipality:'Test Borough',category:'Ghost',sources:[],dateLastReviewed:'2026-12-01',relatedCaseIds:['b']} as unknown as CaseFile;",
 "const b={...a,id:'b',caseNumber:'CADA-B',title:'Related historic case',relatedCaseIds:[]} as CaseFile;",
 "const now='2026-12-21T12:00:00Z';",
 "localStorage.setItem(keyFor('synthetic-a'),JSON.stringify({version:1,revision:'seed',records:[{...makeInvestigation(a,now),notes:'SECRET NOTE ONLY IN WORKSPACE',checks:['dossier']}]}));",
 "const account={uid:'synthetic-a',saved:[],history:[{caseId:a.id,caseNumber:a.caseNumber,title:a.title,collectionName:'History',userId:'synthetic-a',createdAt:now}],cached:false};",
 "const community={uid:'synthetic-a',checkedAt:now,loading:false,community:{approved:1,evidence:0,limited:false},submissions:{rows:[{id:'sub-a',title:'Private A submission',kind:'investigation',status:'Approved'}],limited:false,pending:0,approved:1,rejected:0,payment:0,other:0},events:[{id:'e',title:'Synthetic event',date:'2026-12-22'}],eventsLimited:false};",
 "function Fixture(){const [uid,setUid]=useState('');const [action,setAction]=useState('');const user=uid?({uid,emailVerified:true,isAnonymous:false} as unknown as User):null;return <main className='mx-auto max-w-4xl p-3'><div className='flex flex-wrap gap-2'><button onClick={()=>setUid('synthetic-a')}>Account A</button><button onClick={()=>setUid('synthetic-b')}>Account B</button><button onClick={()=>setUid('')}>Guest</button></div><p data-testid='action'>{action}</p><InvestigatorDashboard user={user} cases={[a,b]} accountCollections={account} community={community} onOpenCase={c=>setAction(c.id)} onSection={setAction} onNotifications={()=>setAction('notifications')} onCommunity={()=>setAction('community')} onArchive={()=>setAction('archive')} onRefreshCommunity={()=>setAction('refresh')}/></main>};",
 "createRoot(document.getElementById('root')!).render(<Fixture/>);"
].join('\n');
let server,browser;
try{
 await fs.writeFile(html,'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/'+tsx+'"></script></body></html>');await fs.writeFile(tsx,fixture);
 server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4176','--strictPort'],{stdio:'inherit',env:{...process.env,VITE_BASE_PATH:'/'}});
 const url='http://127.0.0.1:4176/'+html;let ready=false;for(let i=0;i<40;i++){try{ready=(await fetch(url)).ok;if(ready)break;}catch{}await new Promise(r=>setTimeout(r,500));}assert(ready,'Dashboard fixture server unavailable');
 browser=await chromium.launch();
 for(const options of [{viewport:{width:1280,height:900}},devices['Pixel 7']]){
  const context=await browser.newContext(options);const page=await context.newPage();page.setDefaultTimeout(15000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(url);
  await page.getByText('Sign in with a verified account to see your personalized research command center.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Account A'}).click();
  await page.getByText('Private A submission',{exact:true}).waitFor();await page.getByText('Next: Review historical sources',{exact:true}).waitFor();
  assert.equal(await page.getByText('SECRET NOTE ONLY IN WORKSPACE',{exact:false}).count(),0);
  await page.getByRole('button',{name:'Inbox & messaging',exact:true}).click();assert.equal(await page.getByTestId('action').textContent(),'messaging');
  await page.getByRole('button',{name:'Notifications',exact:true}).click();assert.equal(await page.getByTestId('action').textContent(),'notifications');
  await page.getByRole('button',{name:/Related historic case/}).click();assert.equal(await page.getByTestId('action').textContent(),'b');
  await page.getByRole('button',{name:'Check activity',exact:true}).click();assert.equal(await page.getByTestId('action').textContent(),'refresh');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,'Dashboard overflows viewport');
  await page.getByRole('button',{name:'Account B'}).click();await page.getByText('Submission statuses not available yet.',{exact:true}).waitFor();
  assert.equal(await page.getByText('Private A submission',{exact:true}).count(),0);assert.equal(await page.getByText('Next: Review historical sources',{exact:true}).count(),0);assert.equal(await page.getByText('Synthetic event',{exact:true}).count(),0);
  await page.getByRole('button',{name:'Guest'}).click();await page.getByText('Sign in with a verified account to see your personalized research command center.',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Inbox & messaging'}).count(),0);
  assert.deepEqual(errors,[]);await context.close();console.log('PASS dashboard synthetic guest, account switching, planner, shortcuts, responsive layout: '+JSON.stringify(options.viewport));
 }
}finally{await browser?.close();server?.kill('SIGTERM');await fs.rm(html,{force:true});await fs.rm(tsx,{force:true});}
