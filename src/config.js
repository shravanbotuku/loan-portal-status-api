'use strict';

// All settings come from environment variables, with defaults that fit the cluster.
function loadConfig(env = process.env) {
  return {
    port: Number(env.PORT || 8080),
    // Port 80 on the loan-review Service; the pod itself listens on 8080.
    loanReviewBaseUrl: env.LOAN_REVIEW_BASE_URL || 'http://api.loan-review.svc.cluster.local',
    // Short timeout so a slow loan-review cannot hold our requests for long.
    upstreamTimeoutMs: Number(env.UPSTREAM_TIMEOUT_MS || 2000),
    // Extra tries after the first one. The call is a GET, so repeating it is safe.
    upstreamRetries: Number(env.UPSTREAM_RETRIES || 2),
  };
}

module.exports = { loadConfig };
