import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

export function evaluateRelease({sha, release, production, archive, dependencies, bundle}) {
  assert.match(sha, /^[0-9a-f]{40}$/);
  assert.equal(release.version, sha, 'Build release metadata does not match checked-out commit');
  assert.equal(production.passed, true, 'Production validation did not pass');
  assert(Array.isArray(production.errors) && !production.errors.length, 'Production validation contains errors');
  assert(Number.isInteger(production.sitemap_pages) && production.sitemap_pages >= 40, 'Incomplete sitemap evidence');
  assert(Number.isInteger(archive.publishedCases) && archive.publishedCases >= 46, 'Incomplete published archive');
  assert.equal(archive.uniqueIds, archive.publishedCases, 'Duplicate IDs');
  assert.equal(archive.uniqueCaseNumbers, archive.publishedCases, 'Duplicate case numbers');
  assert(Array.isArray(archive.warnings), 'Archive warning evidence missing');
  const counts = dependencies?.metadata?.vulnerabilities;
  assert(counts && ['low','moderate','high','critical','total'].every(key => Number.isInteger(counts[key]) && counts[key] >= 0), 'Dependency audit evidence unavailable');
  assert.equal(counts.high + counts.critical, 0, 'High or critical production dependency vulnerabilities require review');
  assert(Number.isFinite(bundle.startupGzipBytes) && bundle.startupGzipBytes > 0, 'Startup bundle measurement unavailable');
  return {
    commit: sha,
    status: 'automated-build-gates-passed',
    publishedCases: archive.publishedCases,
    sitemapPages: production.sitemap_pages,
    archiveWarnings: archive.warnings.length,
    dependencyVulnerabilities: {low:counts.low,moderate:counts.moderate,high:counts.high,critical:counts.critical,total:counts.total},
    startupGzipBytes: bundle.startupGzipBytes,
    startupGzipBudget: 350000,
    startupBudgetExceeded: bundle.startupGzipBytes > 350000,
    remainingVerification: ['Exact release public health checks following deployment', 'Browser smoke tests', 'Authenticated admin and ordinary-user verification', 'Physical-device installation, update and offline testing', 'Live Firebase rules and Cloudflare configuration verification'],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
  const sha = execFileSync('git', ['rev-parse','HEAD'], {encoding:'utf8'}).trim();
  let report;
  try {
    report = evaluateRelease({
      sha,
      release:read('dist/app-release.json'),
      production:read('production-validation.json'),
      archive:read('archive-integrity.json'),
      dependencies:read('dependency-audit.json'),
      bundle:read('bundle-performance.json'),
    });
  } catch (error) {
    report = {commit:sha,status:'automated-build-gates-failed',error:error.message};
    process.exitCode=1;
  }
  fs.writeFileSync('release-certification.json', JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
}
