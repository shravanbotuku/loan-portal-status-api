'use strict';

const VALID_STATUSES = ['submitted', 'approved', 'rejected'];

// Raised when loan-review has no application with this id.
class NotFoundError extends Error {}
// Raised for everything else that goes wrong with loan-review (down, slow, bad answer).
class UpstreamError extends Error {}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// One attempt. Returns the status object, or throws NotFoundError / UpstreamError.
async function fetchOnce(url, requestId, timeoutMs) {
  let res;
  try {
    res = await fetch(url, {
      headers: { accept: 'application/json', 'x-request-id': requestId },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw new UpstreamError(`request failed: ${err.name}`);
  }
  if (res.status === 404) throw new NotFoundError('not found');
  if (!res.ok) throw new UpstreamError(`upstream answered ${res.status}`);

  let body;
  try {
    body = await res.json();
  } catch {
    throw new UpstreamError('upstream sent invalid JSON');
  }
  if (!body || !VALID_STATUSES.includes(body.status)) {
    throw new UpstreamError('upstream sent an unexpected body');
  }
  // Copy only the four fields of the contract; anything extra is dropped.
  return {
    applicationId: body.applicationId,
    status: body.status,
    decidedAt: body.decidedAt ?? null,
    reason: body.reason ?? null,
  };
}

// Asks loan-review for the status of one application, retrying a few times.
// "Not found" is a real answer, so it is never retried.
async function getApplicationStatus(config, id, requestId, onRetry = () => {}) {
  const url = `${config.loanReviewBaseUrl}/internal/v1/applications/${id}/status`;
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetchOnce(url, requestId, config.upstreamTimeoutMs);
    } catch (err) {
      if (err instanceof NotFoundError || attempt >= config.upstreamRetries) throw err;
      onRetry();
      await sleep(100 * (attempt + 1)); // short, growing pause between tries
    }
  }
}

module.exports = { getApplicationStatus, NotFoundError, UpstreamError };
