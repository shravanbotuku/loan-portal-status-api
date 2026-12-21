'use strict';

const http = require('node:http');
const { randomUUID } = require('node:crypto');
const metrics = require('./metrics');
const { getApplicationStatus, NotFoundError } = require('./upstream');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUS_PATH = /^\/v1\/applications\/([^/]+)\/status$/;
// Only reuse a caller's request id if it looks harmless (it ends up in our logs).
const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{1,64}$/;

function sendJson(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) });
  res.end(text);
}

function createApp(config) {
  let shuttingDown = false;

  // Returns the route name used for logs and metrics (never the raw path, which holds the id).
  async function route(req, res, requestId, log) {
    const { pathname } = new URL(req.url, 'http://localhost');

    if (pathname === '/healthz' && req.method === 'GET') {
      sendJson(res, 200, { status: 'ok' });
      return '/healthz';
    }
    if (pathname === '/readyz' && req.method === 'GET') {
      // Ready means "this process can serve". It does not call loan-review.
      if (shuttingDown) sendJson(res, 503, { status: 'shutting down' });
      else sendJson(res, 200, { status: 'ready' });
      return '/readyz';
    }
    if (pathname === '/metrics' && req.method === 'GET') {
      const text = metrics.render();
      res.writeHead(200, { 'content-type': 'text/plain; version=0.0.4' });
      res.end(text);
      return '/metrics';
    }

    const match = STATUS_PATH.exec(pathname);
    if (match && req.method === 'GET') {
      const id = match[1].toLowerCase();
      if (!UUID.test(id)) {
        sendJson(res, 400, { error: 'application id must be a UUID' });
        return '/v1/applications/{id}/status';
      }
      log.applicationId = id; // safe to log: it is a validated UUID
      try {
        const status = await getApplicationStatus(config, id, requestId, metrics.recordUpstreamRetry);
        sendJson(res, 200, status);
      } catch (err) {
        if (err instanceof NotFoundError) {
          sendJson(res, 404, { error: 'application not found' });
        } else {
          // The real reason goes to the log only, never to the caller.
          log.upstreamError = err.message;
          sendJson(res, 502, { error: 'status is temporarily unavailable' });
        }
      }
      return '/v1/applications/{id}/status';
    }

    sendJson(res, 404, { error: 'not found' });
    return 'unmatched';
  }

  const server = http.createServer(async (req, res) => {
    const start = process.hrtime.bigint();
    const incoming = req.headers['x-request-id'];
    const requestId = SAFE_REQUEST_ID.test(incoming || '') ? incoming : randomUUID();
    res.setHeader('x-request-id', requestId);
    const log = {};
    let routeName = 'error';
    try {
      routeName = await route(req, res, requestId, log);
    } catch {
      sendJson(res, 500, { error: 'internal error' });
    }
    const seconds = Number(process.hrtime.bigint() - start) / 1e9;
    metrics.recordRequest(req.method, routeName, res.statusCode, seconds);
    // One JSON line per request on stdout. No bodies, no query strings.
    console.log(JSON.stringify({
      time: new Date().toISOString(),
      level: res.statusCode >= 500 ? 'error' : 'info',
      msg: 'request',
      requestId,
      method: req.method,
      route: routeName,
      status: res.statusCode,
      durationMs: Math.round(seconds * 1000),
      ...log,
    }));
  });

  // Called on SIGTERM: /readyz starts failing so Kubernetes stops sending traffic.
  server.markShuttingDown = () => { shuttingDown = true; };
  return server;
}

module.exports = { createApp };
