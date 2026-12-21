'use strict';

// Minimal Prometheus text output: plain counters, no library.
const requests = new Map(); // "method|route|status" -> count
let upstreamRetries = 0;
let durationSumSeconds = 0;
let durationCount = 0;

function recordRequest(method, route, status, seconds) {
  const key = `${method}|${route}|${status}`;
  requests.set(key, (requests.get(key) || 0) + 1);
  durationSumSeconds += seconds;
  durationCount += 1;
}

function recordUpstreamRetry() {
  upstreamRetries += 1;
}

function render() {
  const lines = ['# TYPE http_requests_total counter'];
  for (const [key, count] of requests) {
    const [method, route, status] = key.split('|');
    lines.push(`http_requests_total{method="${method}",route="${route}",status="${status}"} ${count}`);
  }
  lines.push('# TYPE http_request_duration_seconds summary');
  lines.push(`http_request_duration_seconds_sum ${durationSumSeconds}`);
  lines.push(`http_request_duration_seconds_count ${durationCount}`);
  lines.push('# TYPE upstream_retries_total counter');
  lines.push(`upstream_retries_total ${upstreamRetries}`);
  return lines.join('\n') + '\n';
}

module.exports = { recordRequest, recordUpstreamRetry, render };
