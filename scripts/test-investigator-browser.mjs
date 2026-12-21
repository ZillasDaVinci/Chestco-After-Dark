import {chromium,devices} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {spawn} from 'node:child_process';
const html='workspace-ci-fixture.html',tsx='workspace-ci-fixture.tsx';
const fixture = [
 "import React,{useState} from 'react';",
 "import {createRoot} from 'react-dom/client';",
 "import type {User} from 'firebase/auth';",
 "import type {CaseFile} from './src/types';",
 "import {InvestigatorWorkspace} from './src/components/InvestigatorWorkspace';",
 "import './src/index.css';",
 "const original={id:'cada-test',caseNumber:'CADA-TEST',title:'Synthetic historical case',municipality:'Test Township',dateLastReviewed:'2026-12-01',summary:'Test history',accessStatus:'Public',accessNote:'Test only',sources:[{id:'source-test',title:'Synthetic archive source',publisher:'Synthetic institution',url:'https://example.org/history'}]} as unknown as CaseFile;",
 "function Fixture(){const [uid,setUid]=useState('');const [changed,setChanged]=useState(false);const user=uid?({uid,emailVerified:true,isAnonymous:false} as unknown as User):null;const cases=[changed?{...original,summary:'Synthetic updated history'}:original];return <main className='mx-auto max-w-4xl p-3'><div className='flex flex-wrap gap-3'><button onClick={()=>setUid('synthetic-a')}>Account A</button><button onClick={()=>setUid('synthetic-b')}>Account B</button><button onClick={()=>setUid('')}>Guest</button><button onClick={()=>setChanged(true)}>Change archive</button></div><InvestigatorWorkspace key={'workspace:'+uid} user={user} cases={cases} onOpenCase={()=>{}}/></main>};",
 "createRoot(document.getElementById('root')!).render(<Fixture/>);",
].join('\n');
let server,browser;
try{
 await fs.writeFile(html,'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/'+tsx+'"></script></body></html>');
 await fs.writeFile(tsx,fixture);
 server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4175','--strictPort'],{stdio:'inherit',env:{...process.env,VITE_BASE_PATH:'/'}});
 const url='http://127.0.0.1:4175/'+html;
 let ready=false;for(let i=0;i<40;i++){try{ready=(await fetch(url)).ok;if(ready)break;}catch{}await new Promise(r=>setTimeout(r,500));}assert(ready,'Workspace fixture Vite server not ready');
 browser=await chromium.launch();
 for(const options of [{viewport:{width:1280,height:900}},devices['Pixel 7']]){
  const context=await browser.newContext({...options,acceptDownloads:true});
  const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>console.error('Synthetic fixture page error:',e.message));
  await page.goto(url);
  await page.getByText('Sign in with a verified ChestCo. profile to open your personal investigator workspace.',{exact:true}).waitFor({state:'visible'});
  assert.equal(await page.getByRole('button',{name:'Open workspace'}).count(),0);
  await page.getByRole('button',{name:'Account A'}).click();
  await page.getByRole('button',{name:'Open workspace'}).click();
  await page.getByLabel('Archive case',{exact:true}).selectOption('cada-test');
  await page.getByRole('button',{name:'Create investigation'}).click();
  await page.getByLabel('Your research notes',{exact:true}).fill('Synthetic A private notebook');
  await page.getByRole('button',{name:'Save notes',exact:true}).click();
  await page.getByRole('checkbox',{name:'Read case dossier'}).check();
  await page.getByLabel('Sources from this case').selectOption('source-test');
  await page.getByRole('button',{name:'Bookmark source'}).click();
  await page.getByLabel('Journal entry',{exact:true}).fill('Synthetic A journal observation');
  await page.getByRole('button',{name:'Add journal entry'}).click();
  await page.getByText('Synthetic A journal observation',{exact:true}).waitFor({state:'visible'});
  const d=page.waitForEvent('download');await page.getByRole('button',{name:'Export case report'}).click();
  const download=await d;const exportPath=await download.path();assert(exportPath);const report=await fs.readFile(exportPath,'utf8');assert.match(report,/Synthetic A private notebook/);assert.match(report,/Synthetic A journal observation/);assert.match(report,/Synthetic archive source/);
  assert.equal(await page.getByRole('progressbar',{name:'Research checklist completion'}).getAttribute('aria-valuenow'),'20');
  await page.getByRole('button',{name:'Change archive'}).click();await page.getByText('This dossier', {exact:false}).first().waitFor({state:'visible'});
  await page.getByRole('button',{name:'Mark reviewed'}).click();
  assert.equal(await page.getByText("This dossier's bundled historical or source content has changed",{exact:false}).count(),0);
  await page.getByRole('button',{name:'Account B'}).click();await page.getByRole('button',{name:'Open workspace'}).click();
  assert.equal(await page.getByText('Synthetic A journal observation',{exact:true}).count(),0);
  await page.getByLabel('Archive case',{exact:true}).selectOption('cada-test');await page.getByRole('button',{name:'Create investigation'}).click();
  assert.equal(await page.getByLabel('Your research notes',{exact:true}).inputValue(),'');
  await page.getByLabel('Your research notes',{exact:true}).fill('Synthetic B notes');await page.getByRole('button',{name:'Save notes',exact:true}).click();
  await page.getByRole('button',{name:'Guest'}).click();assert.equal(await page.getByLabel('Your research notes',{exact:true}).count(),0);
  await page.reload();await page.getByRole('button',{name:'Account A'}).click();await page.getByRole('button',{name:'Open workspace'}).click();
  assert.equal(await page.getByLabel('Your research notes',{exact:true}).inputValue(),'Synthetic A private notebook');
  assert.equal(await page.getByText('Synthetic A journal observation',{exact:true}).count(),1);
  assert.equal(await page.getByRole('checkbox',{name:'Read case dossier'}).isChecked(),true);
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+2);
  assert.equal(overflow,false,'Workspace has horizontal layout overflow');
  console.log('PASS synthetic account isolation, persistence, journal/checklist/bookmarks, archive update acknowledgement, export, responsive width: '+JSON.stringify(options.viewport));
  await context.close();
 }
}finally{await browser?.close();server?.kill('SIGTERM');await fs.rm(html,{force:true});await fs.rm(tsx,{force:true});}
