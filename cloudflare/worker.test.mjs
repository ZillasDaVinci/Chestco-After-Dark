import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';

const PROJECT_ID = 'gen-lang-client-0735057000';
const SECRET_TOKEN = 'cf_secret_test_value_do_not_leak_999';
const ORIGIN = 'https://chestcoafterdark.com';

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const { privateKey: wrongPrivateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const pubJwk = { ...publicKey.export({ format: 'jwk' }), kid: 'kid-1', alg: 'RS256', use: 'sig' };

const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
function signJwt(payload, headerOverrides = {}, key = privateKey) {
  const header = { alg: 'RS256', typ: 'JWT', kid: 'kid-1', ...headerOverrides };
  const input = `${b64url(header)}.${b64url(payload)}`;
  const sig = crypto.sign('RSA-SHA256', Buffer.from(input), key).toString('base64url');
  return `${input}.${sig}`;
}

function makeClaims(overrides = {}) {
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    iss: `https://securetoken.google.com/${PROJECT_ID}`,
    aud: PROJECT_ID,
    sub: 'uid-admin-1',
    iat: nowSec - 30,
    auth_time: nowSec - 30,
    exp: nowSec + 3600,
    email: 'thewhisperafterdark@gmail.com',
    email_verified: true,
    ...overrides,
  };
}

function fullIntrospectionData(overrides = {}) {
  return {
    pageloadType: { fields: [{ name: 'count' }, { name: 'sum' }, { name: 'avg' }, { name: 'dimensions' }] },
    pageloadDims: {
      fields: [
        { name: 'date' },
        { name: 'datetimeHour' },
        { name: 'countryName' },
        { name: 'deviceType' },
        { name: 'userAgentBrowser' },
        { name: 'refererHost' },
        { name: 'requestPath' },
      ],
    },
    pageloadFilter: {
      inputFields: [
        { name: 'siteTag', type: { name: 'String', kind: 'SCALAR', ofType: null } },
        { name: 'datetime_geq', type: { name: 'Time', kind: 'SCALAR', ofType: null } },
        { name: 'datetime_leq', type: { name: 'Time', kind: 'SCALAR', ofType: null } },
        { name: 'bot', type: { name: 'Int', kind: 'SCALAR', ofType: null } },
      ],
    },
    pageloadSum: { fields: [{ name: 'visits' }] },
    pageloadAvg: { fields: [{ name: 'sampleInterval' }] },
    pageloadOrderBy: {
      enumValues: [{ name: 'datetimeHour_ASC' }, { name: 'date_ASC' }, { name: 'count_DESC' }, { name: 'sum_visits_DESC' }],
    },
    webVitalsType: { fields: [{ name: 'count' }, { name: 'quantiles' }] },
    webVitalsFilter: {
      inputFields: [
        { name: 'siteTag', type: { name: 'String', kind: 'SCALAR', ofType: null } },
        { name: 'datetime_geq', type: { name: 'Time', kind: 'SCALAR', ofType: null } },
        { name: 'datetime_leq', type: { name: 'Time', kind: 'SCALAR', ofType: null } },
        { name: 'bot', type: { name: 'Int', kind: 'SCALAR', ofType: null } },
      ],
    },
    webVitalsQuantiles: {
      fields: [
        { name: 'largestContentfulPaintP75' },
        { name: 'interactionToNextPaintP75' },
        { name: 'cumulativeLayoutShiftP75' },
        { name: 'timeToFirstByteP75' },
        { name: 'firstContentfulPaintP75' },
      ],
    },
    perfType: { fields: [] },
    perfFilter: { inputFields: [] },
    perfQuantiles: { fields: [] },
    ...overrides,
  };
}

let moduleCounter = 0;
async function loadFreshWorker() {
  moduleCounter += 1;
  const mod = await import(`./worker.js?test=${moduleCounter}`);
  return mod.default;
}

function createEnv(overrides = {}) {
  return {
    AI: {
      async run() {
        return { response: 'Documented in CADA-0001.' };
      },
    },
    CLOUDFLARE_ANALYTICS_TOKEN: SECRET_TOKEN,
    CLOUDFLARE_ACCOUNT_ID: 'acc_test_123',
    CLOUDFLARE_WEB_ANALYTICS_SITE_TAG: 'site_test_456',
    FIREBASE_PROJECT_ID: PROJECT_ID,
    ADMIN_EMAILS: 'thewhisperafterdark@gmail.com',
    ...overrides,
  };
}

function createCacheMock() {
  const store = new Map();
  globalThis.caches = {
    default: {
      async match(req) {
        return store.get(req.url)?.clone();
      },
      async put(req, res) {
        store.set(req.url, res.clone());
      },
    },
  };
  return store;
}

function installFetchMock(handler) {
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes('securetoken@system.gserviceaccount.com')) {
      return new Response(JSON.stringify({ keys: [pubJwk] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' },
      });
    }
    return handler(u, init);
  };
  return () => {
    globalThis.fetch = prevFetch;
  };
}

const ctx = { waitUntil(p) { return p; } };

test('CORS preflight, disallowed origins, and /api/health', async () => {
  const worker = await loadFreshWorker();
  const env = createEnv();

  const optRes = await worker.fetch(
    new Request('https://worker.test/api/analytics', { method: 'OPTIONS', headers: { Origin: ORIGIN } }),
    env,
    ctx
  );
  assert.equal(optRes.status, 204);
  assert.equal(optRes.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  assert.ok(optRes.headers.get('Access-Control-Allow-Headers').includes('Authorization'));
  assert.notEqual(optRes.headers.get('Access-Control-Allow-Origin'), '*');

  const badOriginHealth = await worker.fetch(
    new Request('https://worker.test/api/health', { headers: { Origin: 'https://evil.example' } }),
    env,
    ctx
  );
  assert.equal(badOriginHealth.status, 200);
  assert.equal(badOriginHealth.headers.get('Access-Control-Allow-Origin'), null);

  const healthRes = await worker.fetch(
    new Request('https://worker.test/api/health', { headers: { Origin: ORIGIN } }),
    env,
    ctx
  );
  const raw = await healthRes.text();
  assert.ok(!raw.includes(SECRET_TOKEN));
  assert.ok(!raw.includes('acc_test_123'));
  assert.ok(!raw.includes('site_test_456'));
  assert.deepEqual(JSON.parse(raw), {
    aiConfigured: true,
    provider: 'Cloudflare Workers AI',
    analyticsConfigured: true,
    firebaseAuthConfigured: true,
  });
});

test('AI Archivist regression checks (model, prompt, history, errors)', async () => {
  const worker = await loadFreshWorker();
  let capturedModel = '';
  let capturedPayload = null;
  const env = createEnv({
    AI: {
      async run(model, payload) {
        capturedModel = model;
        capturedPayload = payload;
        return { response: 'Verified CADA-0001 archival summary.' };
      },
    },
  });

  // Origin blocked
  let res = await worker.fetch(
    new Request('https://worker.test/api/archivist', {
      method: 'POST',
      headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Hello' }),
    }),
    env,
    ctx
  );
  assert.equal(res.status, 403);

  // Missing AI binding
  res = await worker.fetch(
    new Request('https://worker.test/api/archivist', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Hello' }),
    }),
    createEnv({ AI: undefined }),
    ctx
  );
  assert.equal(res.status, 503);

  // Oversized body
  res = await worker.fetch(
    new Request('https://worker.test/api/archivist', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'Content-Length': '50000' },
      body: JSON.stringify({ question: 'Hello' }),
    }),
    env,
    ctx
  );
  assert.equal(res.status, 413);

  // Invalid JSON / missing question
  res = await worker.fetch(
    new Request('https://worker.test/api/archivist', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: '{bad',
    }),
    env,
    ctx
  );
  assert.equal(res.status, 400);

  res = await worker.fetch(
    new Request('https://worker.test/api/archivist', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: '   ' }),
    }),
    env,
    ctx
  );
  assert.equal(res.status, 400);

  // Valid request with 8 history turns (keeps last 6 valid ones)
  const history = Array.from({ length: 8 }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'assistant',
    text: `Turn ${i}`,
  }));
  res = await worker.fetch(
    new Request('https://worker.test/api/archivist', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Summarize CADA-0001', archiveContext: 'Archive text', history }),
    }),
    env,
    ctx
  );
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { answer: 'Verified CADA-0001 archival summary.', citations: [] });
  assert.equal(capturedModel, '@cf/meta/llama-3.3-70b-instruct-fp8-fast');
  assert.equal(capturedPayload.messages[0].role, 'system');
  assert.ok(capturedPayload.messages[0].content.includes('You are The Archivist for ChestCo. After Dark'));
  assert.equal(capturedPayload.messages.length, 1 + 1 + 6 + 1);
  assert.equal(capturedPayload.messages[2].content, 'Turn 2');

  // Empty AI response -> 502
  res = await worker.fetch(
    new Request('https://worker.test/api/archivist', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Hi' }),
    }),
    createEnv({ AI: { async run() { return { response: '   ' }; } } }),
    ctx
  );
  assert.equal(res.status, 502);

  // Unknown route -> 404
  res = await worker.fetch(new Request('https://worker.test/api/nope', { headers: { Origin: ORIGIN } }), env, ctx);
  assert.equal(res.status, 404);
});

test('Authentication failures (401) and admin authorization (403)', async () => {
  const worker = await loadFreshWorker();
  createCacheMock();
  let jwksFetches = 0;
  const restoreFetch = installFetchMock(async () => new Response('{}', { status: 200 }));
  const origMockedFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('securetoken@system.gserviceaccount.com')) jwksFetches += 1;
    return origMockedFetch(url, init);
  };

  try {
    const env = createEnv({ ADMIN_UIDS: 'uid-allowlisted' });
    const nowSec = Math.floor(Date.now() / 1000);
    const badHeaders = [
      ['missing header', null],
      ['basic scheme', 'Basic abc'],
      ['malformed jwt', 'Bearer not.a.valid.jwt'],
      ['wrong alg', `Bearer ${signJwt(makeClaims(), { alg: 'HS256' })}`],
      ['missing kid', `Bearer ${signJwt(makeClaims(), { kid: '' })}`],
      ['unknown kid', `Bearer ${signJwt(makeClaims(), { kid: 'rotated-unknown' })}`],
      ['bad signature', `Bearer ${signJwt(makeClaims(), {}, wrongPrivateKey)}`],
      ['expired exp', `Bearer ${signJwt(makeClaims({ exp: nowSec - 120 }))}`],
      ['future iat', `Bearer ${signJwt(makeClaims({ iat: nowSec + 300 }))}`],
      ['future auth_time', `Bearer ${signJwt(makeClaims({ auth_time: nowSec + 300 }))}`],
      ['wrong issuer', `Bearer ${signJwt(makeClaims({ iss: 'https://evil.example' }))}`],
      ['wrong audience', `Bearer ${signJwt(makeClaims({ aud: 'wrong-project' }))}`],
      ['empty sub', `Bearer ${signJwt(makeClaims({ sub: '' }))}`],
      ['padded sub', `Bearer ${signJwt(makeClaims({ sub: ' uid-1 ' }))}`],
      ['oversized sub', `Bearer ${signJwt(makeClaims({ sub: 'a'.repeat(129) }))}`],
    ];

    for (const [label, auth] of badHeaders) {
      const headers = { Origin: ORIGIN };
      if (auth) headers.Authorization = auth;
      const res = await worker.fetch(new Request('https://worker.test/api/analytics?range=24h', { headers }), env, ctx);
      assert.equal(res.status, 401, `Expected 401 for ${label}`);
    }
    assert.ok(jwksFetches >= 2, 'Expected unknown kid to trigger a single JWKS rotation refresh');

    // Non-admin with forged query params -> 403
    const nonAdmin = signJwt(makeClaims({ sub: 'uid-visitor', email: 'visitor@example.com' }));
    let res = await worker.fetch(
      new Request('https://worker.test/api/analytics?range=24h&admin=true&email=thewhisperafterdark@gmail.com', {
        headers: { Origin: ORIGIN, Authorization: `Bearer ${nonAdmin}` },
      }),
      env,
      ctx
    );
    assert.equal(res.status, 403);

    // Allowlisted email that is unverified -> 403
    const unverified = signJwt(makeClaims({ sub: 'uid-unverified', email_verified: false }));
    res = await worker.fetch(
      new Request('https://worker.test/api/analytics?range=24h', {
        headers: { Origin: ORIGIN, Authorization: `Bearer ${unverified}` },
      }),
      env,
      ctx
    );
    assert.equal(res.status, 403);
  } finally {
    restoreFetch();
  }
});

test('Schema verification fails closed when introspection fails or siteTag/date filters are missing', async () => {
  // Case 1: Introspection fails -> 502 SCHEMA_VERIFICATION_FAILED, NO fallback traffic query executed
  {
    const worker = await loadFreshWorker();
    createCacheMock();
    let gqlCalls = 0;
    const restoreFetch = installFetchMock(async () => {
      gqlCalls += 1;
      return new Response(JSON.stringify({ errors: [{ message: 'Introspection disabled' }] }), { status: 200 });
    });
    try {
      const token = signJwt(makeClaims());
      const res = await worker.fetch(
        new Request('https://worker.test/api/analytics?range=24h', {
          headers: { Origin: ORIGIN, Authorization: `Bearer ${token}` },
        }),
        createEnv(),
        ctx
      );
      assert.equal(res.status, 502);
      const body = await res.json();
      assert.equal(body.code, 'SCHEMA_VERIFICATION_FAILED');
      assert.equal(gqlCalls, 1, 'Must not run unverified fallback query when introspection fails');
    } finally {
      restoreFetch();
    }
  }

  // Case 2: siteTag filter absent -> 502 SCHEMA_VERIFICATION_FAILED (never leak account-wide data)
  {
    const worker = await loadFreshWorker();
    createCacheMock();
    let gqlCalls = 0;
    const restoreFetch = installFetchMock(async () => {
      gqlCalls += 1;
      return new Response(
        JSON.stringify({
          data: fullIntrospectionData({
            pageloadFilter: {
              inputFields: [
                { name: 'datetime_geq', type: { name: 'Time', kind: 'SCALAR', ofType: null } },
                { name: 'datetime_leq', type: { name: 'Time', kind: 'SCALAR', ofType: null } },
              ],
            },
          }),
        }),
        { status: 200 }
      );
    });
    try {
      const token = signJwt(makeClaims());
      const res = await worker.fetch(
        new Request('https://worker.test/api/analytics?range=24h', {
          headers: { Origin: ORIGIN, Authorization: `Bearer ${token}` },
        }),
        createEnv(),
        ctx
      );
      assert.equal(res.status, 502);
      assert.equal((await res.json()).code, 'SCHEMA_VERIFICATION_FAILED');
      assert.equal(gqlCalls, 1);
    } finally {
      restoreFetch();
    }
  }

  // Case 3: date/datetime range filter absent -> 502 SCHEMA_VERIFICATION_FAILED
  {
    const worker = await loadFreshWorker();
    createCacheMock();
    const restoreFetch = installFetchMock(async () =>
      new Response(
        JSON.stringify({
          data: fullIntrospectionData({
            pageloadFilter: {
              inputFields: [{ name: 'siteTag', type: { name: 'String', kind: 'SCALAR', ofType: null } }],
            },
          }),
        }),
        { status: 200 }
      )
    );
    try {
      const token = signJwt(makeClaims());
      const res = await worker.fetch(
        new Request('https://worker.test/api/analytics?range=7d', {
          headers: { Origin: ORIGIN, Authorization: `Bearer ${token}` },
        }),
        createEnv(),
        ctx
      );
      assert.equal(res.status, 502);
      assert.equal((await res.json()).code, 'SCHEMA_VERIFICATION_FAILED');
    } finally {
      restoreFetch();
    }
  }
});

test('Restricted schema marks unsupported fields unavailable (null) instead of zero and honors Date/Boolean filters', async () => {
  const worker = await loadFreshWorker();
  createCacheMock();
  const capturedQueries = [];
  const restoreFetch = installFetchMock(async (url, init) => {
    const body = JSON.parse(init.body);
    capturedQueries.push(body);
    if (body.query.includes('IntrospectRumSchema')) {
      return new Response(
        JSON.stringify({
          data: {
            pageloadType: { fields: [{ name: 'count' }, { name: 'dimensions' }] }, // no sum, no avg
            pageloadDims: { fields: [{ name: 'date' }, { name: 'requestPath' }] }, // no country, device, browser, referer, datetimeHour
            pageloadFilter: {
              inputFields: [
                { name: 'siteTag', type: { name: 'String', kind: 'SCALAR', ofType: null } },
                { name: 'date_geq', type: { name: 'Date', kind: 'SCALAR', ofType: null } },
                { name: 'date_leq', type: { name: 'Date', kind: 'SCALAR', ofType: null } },
                { name: 'bot', type: { name: 'Boolean', kind: 'SCALAR', ofType: null } },
              ],
            },
            pageloadSum: { fields: [] },
            pageloadAvg: { fields: [] },
            pageloadOrderBy: { enumValues: [] }, // no orderBy enums
            webVitalsType: { fields: [{ name: 'count' }, { name: 'quantiles' }] },
            webVitalsFilter: { inputFields: [{ name: 'datetime_geq', type: { name: 'Time', kind: 'SCALAR', ofType: null } }] }, // lacks siteTag -> must NOT query!
            webVitalsQuantiles: { fields: [{ name: 'largestContentfulPaintP75' }] },
            perfType: { fields: [] },
            perfFilter: { inputFields: [] },
            perfQuantiles: { fields: [] },
          },
        }),
        { status: 200 }
      );
    }
    return new Response(
      JSON.stringify({
        data: {
          viewer: {
            accounts: [
              {
                totals: [{ count: 80 }],
                series: [
                  { count: 50, dimensions: { date: '2026-12-20' } },
                  { count: 30, dimensions: { date: '2026-12-19' } },
                ],
                pages: [
                  { count: 20, dimensions: { requestPath: '/cases/' } },
                  { count: 60, dimensions: { requestPath: '/' } },
                ],
              },
            ],
          },
        },
      }),
      { status: 200 }
    );
  });

  try {
    const token = signJwt(makeClaims());
    const res = await worker.fetch(
      new Request('https://worker.test/api/analytics?range=24h', {
        headers: { Origin: ORIGIN, Authorization: `Bearer ${token}` },
      }),
      createEnv(),
      ctx
    );
    assert.equal(res.status, 200);
    const data = await res.json();

    // Verify only safe, introspected queries were sent
    assert.equal(capturedQueries.length, 2, 'Must not query webVitals when siteTag filter is missing');
    const dataQuery = capturedQueries[1].query;
    assert.ok(dataQuery.includes('$start: Date!'), 'Should declare Date scalar from live schema');
    assert.ok(dataQuery.includes('date_geq: $start'), 'Should use date_geq when datetime_geq absent');
    assert.ok(dataQuery.includes('bot: false'), 'Should emit Boolean false when bot filter is Boolean');
    assert.ok(!dataQuery.includes('orderBy:'), 'Must omit orderBy when enum values absent');
    assert.match(capturedQueries[1].variables.start, /^\d{4}-\d{2}-\d{2}$/);

    // Verify client-side sorting worked
    assert.equal(data.timeSeries.items[0].timestamp, '2026-12-19');
    assert.equal(data.timeSeries.items[1].timestamp, '2026-12-20');
    assert.equal(data.popularPages.items[0].path, '/');

    // Verify unavailable fields are null / available:false, NEVER silently coerced to 0
    assert.equal(data.totals.pageViews, 80);
    assert.equal(data.totals.pageViewsAvailable, true);
    assert.equal(data.totals.visits, null);
    assert.equal(data.totals.visitsAvailable, false);
    assert.equal(data.source.sampling.available, false);
    assert.equal(data.source.sampling.sampled, null);
    assert.equal(data.geography.countries.available, false);
    assert.equal(data.geography.countries.items, null);
    assert.equal(data.geography.regions.available, false);
    assert.equal(data.geography.regions.items, null);
    assert.equal(data.devices.available, false);
    assert.equal(data.devices.items, null);
    assert.equal(data.browsers.available, false);
    assert.equal(data.browsers.items, null);
    assert.equal(data.referrers.available, false);
    assert.equal(data.referrers.items, null);
    assert.equal(data.performance.available, false);
    assert.equal(data.performance.metrics, null);
    assert.equal(data.source.rateLimitScope, 'per-isolate-best-effort');
  } finally {
    restoreFetch();
  }
});

test('Full schema happy path, empty period zero vs null, 90d retention warning, cache HIT, and rate limit', async () => {
  const worker = await loadFreshWorker();
  createCacheMock();
  let gqlCalls = 0;
  let emptyMode = false;

  const restoreFetch = installFetchMock(async (url, init) => {
    gqlCalls += 1;
    const body = JSON.parse(init.body);
    if (body.query.includes('IntrospectRumSchema')) {
      return new Response(JSON.stringify({ data: fullIntrospectionData() }), { status: 200 });
    }
    if (body.query.includes('RumWebVitals')) {
      return new Response(
        JSON.stringify({
          data: {
            viewer: {
              accounts: [
                {
                  rumWebVitalsEventsAdaptiveGroups: emptyMode
                    ? []
                    : [
                        {
                          count: 18,
                          quantiles: {
                            largestContentfulPaintP75: 1840000,
                            interactionToNextPaintP75: 88000,
                            cumulativeLayoutShiftP75: 0.035,
                            timeToFirstByteP75: 220000,
                            firstContentfulPaintP75: 1090000,
                          },
                        },
                      ],
                },
              ],
            },
          },
        }),
        { status: 200 }
      );
    }
    return new Response(
      JSON.stringify({
        data: {
          viewer: {
            accounts: [
              emptyMode
                ? { totals: [], series: [], countries: [], devices: [], browsers: [], referrers: [], pages: [] }
                : {
                    totals: [{ count: 320, sum: { visits: 145 }, avg: { sampleInterval: 1 } }],
                    series: [{ count: 320, sum: { visits: 145 }, dimensions: { datetimeHour: '2026-12-20T16:00:00Z' } }],
                    countries: [{ count: 300, sum: { visits: 135 }, dimensions: { countryName: 'US' } }],
                    devices: [{ count: 210, sum: { visits: 95 }, dimensions: { deviceType: 'mobile' } }],
                    browsers: [{ count: 180, sum: { visits: 80 }, dimensions: { userAgentBrowser: 'Chrome' } }],
                    referrers: [{ count: 120, sum: { visits: 60 }, dimensions: { refererHost: '' } }],
                    pages: [{ count: 140, sum: { visits: 75 }, dimensions: { requestPath: '/' } }],
                  },
            ],
          },
        },
      }),
      { status: 200 }
    );
  });

  try {
    const env = createEnv({ ADMIN_UIDS: 'uid-admin-1' });
    const adminJwt = signJwt(makeClaims());

    // Invalid range -> 400
    let res = await worker.fetch(
      new Request('https://worker.test/api/analytics?range=365d', {
        headers: { Origin: ORIGIN, Authorization: `Bearer ${adminJwt}` },
      }),
      env,
      ctx
    );
    assert.equal(res.status, 400);

    // Missing config -> 503
    res = await worker.fetch(
      new Request('https://worker.test/api/analytics?range=24h', {
        headers: { Origin: ORIGIN, Authorization: `Bearer ${adminJwt}` },
      }),
      createEnv({ CLOUDFLARE_WEB_ANALYTICS_SITE_TAG: '' }),
      ctx
    );
    assert.equal(res.status, 503);

    // 24h MISS
    res = await worker.fetch(
      new Request('https://worker.test/api/analytics?range=24h', {
        headers: { Origin: ORIGIN, Authorization: `Bearer ${adminJwt}` },
      }),
      env,
      ctx
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('X-Analytics-Cache'), 'MISS');
    const raw = await res.text();
    assert.ok(!raw.includes(SECRET_TOKEN));
    const data = JSON.parse(raw);
    assert.equal(data.totals.pageViews, 320);
    assert.equal(data.totals.visits, 145);
    assert.equal(data.totals.emptyPeriod, false);
    assert.equal(data.source.sampling.available, true);
    assert.equal(data.source.sampling.sampled, false);
    assert.equal(data.geography.countries.items[0].code, 'US');
    assert.equal(data.geography.regions.available, false);
    assert.equal(data.referrers.items[0].host, 'Direct / None');
    assert.equal(data.performance.available, true);
    assert.equal(data.performance.metrics.lcpMs, 1840);
    assert.equal(data.performance.metrics.cls, 0.035);

    // 24h HIT
    const callsBefore = gqlCalls;
    res = await worker.fetch(
      new Request('https://worker.test/api/analytics?range=24h', {
        headers: { Origin: ORIGIN, Authorization: `Bearer ${adminJwt}` },
      }),
      env,
      ctx
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('X-Analytics-Cache'), 'HIT');
    assert.equal(gqlCalls, callsBefore);
    assert.equal((await res.json()).cached, true);

    // 90d empty period -> verified zero counts, emptyPeriod=true, retention warning, sampling unavailable
    emptyMode = true;
    res = await worker.fetch(
      new Request('https://worker.test/api/analytics?range=90d', {
        headers: { Origin: ORIGIN, Authorization: `Bearer ${adminJwt}` },
      }),
      env,
      ctx
    );
    assert.equal(res.status, 200);
    const data90 = await res.json();
    assert.equal(data90.totals.emptyPeriod, true);
    assert.equal(data90.totals.pageViews, 0);
    assert.equal(data90.totals.visits, 0);
    assert.equal(data90.source.sampling.available, false);
    assert.equal(data90.source.sampling.sampled, null);
    assert.equal(data90.performance.available, false);
    assert.ok(data90.warnings.some((w) => w.includes('90 days')));

    // Per-isolate best-effort rate limit triggers 429 after 30 requests
    let got429 = false;
    for (let i = 0; i < 32; i++) {
      const rr = await worker.fetch(
        new Request('https://worker.test/api/analytics?range=24h', {
          headers: { Origin: ORIGIN, Authorization: `Bearer ${adminJwt}` },
        }),
        env,
        ctx
      );
      if (rr.status === 429) {
        got429 = true;
        assert.ok(Number(rr.headers.get('Retry-After')) >= 1);
        break;
      }
    }
    assert.equal(got429, true);
  } finally {
    restoreFetch();
  }
});
