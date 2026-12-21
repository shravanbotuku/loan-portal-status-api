'use strict';

const http = require('node:http');

// Stand-in for loan-review/api, used only for local runs and tests.
// The last character of the application id picks the answer, so every case is easy to try:
//   0-5 submitted   6-9 approved   a-d rejected   e -> 500 error   f -> 404 not found
function answerFor(id) {
  const last = id.slice(-1).toLowerCase();
  if (last === 'f') return { code: 404, body: { error: 'not found' } };
  if (last === 'e') return { code: 500, body: { error: 'stub failure' } };
  if ('abcd'.includes(last)) {
    return { code: 200, body: { applicationId: id, status: 'rejected', decidedAt: '2026-01-15T10:30:00Z', reason: 'synthetic: score below threshold' } };
  }
  if ('6789'.includes(last)) {
    return { code: 200, body: { applicationId: id, status: 'approved', decidedAt: '2026-01-15T10:30:00Z', reason: null } };
  }
  return { code: 200, body: { applicationId: id, status: 'submitted', decidedAt: null, reason: null } };
}

function createStub() {
  return http.createServer((req, res) => {
    const m = /^\/internal\/v1\/applications\/([^/]+)\/status$/.exec(req.url);
    const { code, body } = req.method === 'GET' && m ? answerFor(m[1]) : { code: 404, body: { error: 'not found' } };
    res.writeHead(code, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  });
}

module.exports = { createStub };
