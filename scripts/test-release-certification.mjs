import assert from 'node:assert/strict';
import { endpoints, validateEndpoint } from './check-public-health.mjs';

const endpoint = type => endpoints.find(e => e.type === type);
const sha = 'a'.repeat(40);
const metadata = JSON.stringify({version:sha,iconRevision:'5',label:'ChestCo. After Dark application update'});
assert.doesNotThrow(() => validateEndpoint(endpoint('release'), metadata, sha));
assert.throws(() => validateEndpoint(endpoint('release'), metadata, 'b'.repeat(40)), /not the checked-out commit/);
assert.throws(() => validateEndpoint(endpoint('release'), '<html><title>Fallback page</title></html>', sha));

const home = '<html><title>ChestCo. After Dark</title><link rel="canonical" href="https://chestcoafterdark.com/"></html>';
assert.doesNotThrow(() => validateEndpoint(endpoint('html'), home));
assert.throws(() => validateEndpoint(endpoint('case'), home), /Wrong canonical/);
const detail = '<html><title>Case</title><link rel="canonical" href="https://chestcoafterdark.com/cases/cada-0001/"><h1>Case</h1><h2>Sources</h2></html>';
assert.doesNotThrow(() => validateEndpoint(endpoint('case'), detail));
assert.throws(() => validateEndpoint(endpoint('case'), detail.replace('<h2>Sources</h2>', '')), /Case sources/);
const podcast = '<html><title>Podcast</title><link rel="canonical" href="https://chestcoafterdark.com/podcast/"><audio controls></audio></html>';
assert.doesNotThrow(() => validateEndpoint(endpoint('podcast-page'), podcast));
assert.throws(() => validateEndpoint(endpoint('podcast-page'), podcast.replace('<audio controls></audio>', '')), /Podcast player/);
const manifest = {name:'Archive',display:'standalone',start_url:'/',scope:'/',id:'/',icons:[{src:'/icon.png'}]};
assert.doesNotThrow(() => validateEndpoint(endpoint('manifest'), JSON.stringify(manifest)));
assert.throws(() => validateEndpoint(endpoint('manifest'), JSON.stringify({...manifest,id:'/other'})), /identity/);
const cases = Array.from({length:46}, (_,i) => ({id:'cada-'+i,title:'Sample',sources:[{title:'Source'}]}));
const index = {stats:{publishedCases:46},cases};
assert.doesNotThrow(() => validateEndpoint(endpoint('archive'), JSON.stringify(index)));
assert.throws(() => validateEndpoint(endpoint('archive'), JSON.stringify({...index,cases:cases.map(c=>({...c,id:'same'}))})), /Duplicate/);
assert.throws(() => validateEndpoint(endpoint('archive'), JSON.stringify({...index,cases:cases.map(c=>({...c,sources:[]}))})), /citation/);
assert.throws(() => validateEndpoint(endpoint('worker'), '<html>self workbox fake fallback body</html>'), /HTML served/);
console.log('Release identity, fallback, PWA, citation and public-content regression checks passed.');

import {evaluateRelease} from './certify-release.mjs';
const evidence={
  sha,
  release:JSON.parse(metadata),
  production:{passed:true,errors:[],sitemap_pages:90},
  archive:{publishedCases:46,uniqueIds:46,uniqueCaseNumbers:46,warnings:[]},
  dependencies:{metadata:{vulnerabilities:{low:0,moderate:0,high:0,critical:0,total:0}}},
  bundle:{startupGzipBytes:338733},
};
const certificate=evaluateRelease(evidence);
assert.equal(certificate.status,'automated-build-gates-passed');
assert.equal(certificate.startupBudgetExceeded,false);
assert.equal(evaluateRelease({...evidence,bundle:{startupGzipBytes:350001}}).startupBudgetExceeded,true);
assert.throws(()=>evaluateRelease({...evidence,release:{version:'b'.repeat(40)}}),/does not match/);
assert.throws(()=>evaluateRelease({...evidence,production:{...evidence.production,passed:false}}),/did not pass/);
assert.throws(()=>evaluateRelease({...evidence,archive:{...evidence.archive,uniqueIds:45}}),/Duplicate IDs/);
assert.throws(()=>evaluateRelease({...evidence,dependencies:{error:'registry failure'}}),/audit evidence unavailable/);
assert.throws(()=>evaluateRelease({...evidence,dependencies:{metadata:{vulnerabilities:{low:0,moderate:0,high:1,critical:0,total:1}}}}),/High or critical/);
console.log('Automated build certification regression checks passed.');
