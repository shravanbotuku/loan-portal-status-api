# loan-portal-status-api

> Work in progress. Phase 1 only (runs offline against a stub). Nothing here is a measured result.

Status API of the synthetic loan-portal application (Node.js): application status for customers, read from loan-review.

Part of a synthetic lending example on a multi-team EKS platform. Related repos:
`eks-platform-infra` (cloud and cluster) and `eks-platform-gitops` (platform services, policies, tenancy).
All data is synthetic.

## What it does

`web` (same namespace) calls this service; this service asks `loan-review/api` for the latest decision.

| Endpoint | Meaning |
|---|---|
| `GET /v1/applications/{id}/status` | 200 `{"applicationId","status","decidedAt","reason"}`; 400 id is not a UUID; 404 unknown id; 502 loan-review failed |
| `GET /healthz` | liveness |
| `GET /readyz` | readiness; does not depend on loan-review |
| `GET /metrics` | Prometheus text format |

Full contract: [openapi.yaml](openapi.yaml). Upstream call: `GET http://api.loan-review.svc.cluster.local/internal/v1/applications/{id}/status`, 2 s timeout, up to 2 retries (a GET is safe to repeat; 404 is never retried). Errors from loan-review are logged but never shown to the caller.

There is no ingress: only pods in the cluster reach this service.

## Run locally

Needs Node.js 24 or newer. No `npm install` (no dependencies). In Git Bash, two terminals:

```sh
npm run stub
```

```sh
LOAN_REVIEW_BASE_URL=http://127.0.0.1:9090 PORT=8081 npm start
```

```sh
curl -i localhost:8081/v1/applications/123e4567-e89b-42d3-a456-426614174007/status
```

The stub picks its answer from the last character of the id: `0-5` submitted, `6-9` approved, `a-d` rejected, `e` returns a 500, `f` returns 404.

## Test

```sh
npm test
```

## Settings (environment variables)

| Name | Default |
|---|---|
| `PORT` | `8080` |
| `LOAN_REVIEW_BASE_URL` | `http://api.loan-review.svc.cluster.local` |
| `UPSTREAM_TIMEOUT_MS` | `2000` |
| `UPSTREAM_RETRIES` | `2` |

Logs are one JSON line per request on stdout (with a request id, also returned as `x-request-id`); no request bodies.

## Container

`Dockerfile` is multi-stage with digest-pinned bases (a distroless Node image), runs as user 10001 and writes no files, so a read-only root filesystem works. Deploy values for the `charts/app` chart in `eks-platform-gitops` live in the separate `loan-portal-deploy` repo (folder `status-api/`), not here.

## Build and release

The workflow is [.github/workflows/ci.yml](.github/workflows/ci.yml); the shared checks are in [scripts/check.sh](scripts/check.sh) (needs Docker with buildx: `bash scripts/check.sh`).

- **Pull request** (job `ci`): unit tests (in the Node image the Dockerfile pins), then the image is built for `linux/amd64` and `linux/arm64` and each is scanned with Trivy; any HIGH or CRITICAL finding that has a fix available fails the job (findings with no fix yet are ignored). Nothing is pushed and the job never logs in to AWS.
- **Main** (job `release`, on push or a manual run): the same checks, then a login to AWS with GitHub OIDC (no stored keys), and a push of one multi-platform image to the ECR repository `loan-portal-status-api` in us-east-1. If the tag already exists in ECR the job stops without pushing. The job summary shows the digest of the pushed image index.
- **Tag**: `git-<full commit sha>`, one per commit and nothing else (no `latest`). Tags are immutable in ECR.
- **Not done yet**: image signing, an SBOM, and writing the digest into the deploy repository. The workflow has not run yet.

## Known limits

- Service-to-service authentication relies on network policy only (no mTLS or signed tokens yet).
- The Docker image has not been built here yet (Docker is not installed on the author's machine).
- No chart policy check in CI yet. The image build, scan and push workflow is new and has not run yet.
