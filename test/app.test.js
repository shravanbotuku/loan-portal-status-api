'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createApp } = require('../src/app');
const { createStub } = require('../stub/loan-review-stub');

// Starts a server on a free port and returns it with its base URL.
function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`));
  });
}

const baseConfig = { upstreamTimeoutMs: 300, upstreamRetries: 2 };
// Ids end in the character that tells the stub what to answer (see stub/loan-review-stub.js).
const id = (last) => `123e4567-e89b-42d3-a456-42661417400${last}`;

let stub, stubUrl, app, appUrl;

before(async () => {
  // Silence the request log during tests.
  console.log = () => {};
  stub = createStub();
  stubUrl = await listen(stub);
  app = createApp({ ...baseConfig, loanReviewBaseUrl: stubUrl });
  appUrl = await listen(app);
});

after(() => {
  stub.close();
  app.close();
});

test('healthz answers ok', async () => {
  const res = await fetch(`${appUrl}/healthz`);
  assert.equal(res.status, 200);
});

test('returns the status of an approved application', async () => {
  const res = await fetch(`${appUrl}/v1/applications/${id(7)}/status`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {
    applicationId: id(7), status: 'approved', decidedAt: '2026-01-15T10:30:00Z', reason: null,
  });
});

test('rejects an id that is not a UUID with 400', async () => {
  const res = await fetch(`${appUrl}/v1/applications/not-a-uuid/status`);
  assert.equal(res.status, 400);
});

test('maps loan-review 404 to 404', async () => {
  const res = await fetch(`${appUrl}/v1/applications/${id('f')}/status`);
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: 'application not found' });
});

test('maps a loan-review error to 502 without leaking details', async () => {
  const res = await fetch(`${appUrl}/v1/applications/${id('e')}/status`);
  assert.equal(res.status, 502);
  const text = await res.text();
  assert.ok(!text.includes('stub failure'));
});

test('readyz stays ready when loan-review is down', async () => {
  // Port 1 refuses connections, so loan-review is "down".
  const lonely = createApp({ ...baseConfig, loanReviewBaseUrl: 'http://127.0.0.1:1' });
  const url = await listen(lonely);
  const res = await fetch(`${url}/readyz`);
  lonely.close();
  assert.equal(res.status, 200);
});

test('retries a failing call and succeeds when loan-review recovers', async () => {
  let calls = 0;
  const flaky = http.createServer((req, res) => {
    calls += 1;
    if (calls < 3) { res.writeHead(503); return res.end(); }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ applicationId: id(1), status: 'submitted', decidedAt: null, reason: null }));
  });
  const flakyUrl = await listen(flaky);
  const retrying = createApp({ ...baseConfig, loanReviewBaseUrl: flakyUrl });
  const url = await listen(retrying);
  const res = await fetch(`${url}/v1/applications/${id(1)}/status`);
  flaky.close(); retrying.close();
  assert.equal(res.status, 200);
  assert.equal(calls, 3);
});

test('gives up with 502 when loan-review is too slow', async () => {
  const slow = http.createServer(() => {}); // never answers
  const slowUrl = await listen(slow);
  const impatient = createApp({ ...baseConfig, upstreamTimeoutMs: 50, upstreamRetries: 1, loanReviewBaseUrl: slowUrl });
  const url = await listen(impatient);
  const res = await fetch(`${url}/v1/applications/${id(1)}/status`);
  slow.closeAllConnections(); slow.close(); impatient.close();
  assert.equal(res.status, 502);
});

test('metrics lists request counters', async () => {
  const res = await fetch(`${appUrl}/metrics`);
  const text = await res.text();
  assert.equal(res.status, 200);
  assert.match(text, /http_requests_total\{method="GET",route="\/healthz",status="200"\} \d+/);
});
