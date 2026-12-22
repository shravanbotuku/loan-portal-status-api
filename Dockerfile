# Build stage: the service has no npm dependencies, so there is nothing to install.
# This stage only copies the code in and checks that it parses.
# It runs on the builder's own CPU (BUILDPLATFORM): the only RUN is a syntax check and the files
# copied out are plain text, so amd64 and arm64 get the same result and no emulation (QEMU) is needed.
FROM --platform=$BUILDPLATFORM node:26-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS build
WORKDIR /app
COPY package.json ./
COPY src ./src
RUN node --check src/index.js

# Run stage: distroless has no shell and no package manager.
# The digest names the multi-arch index, so amd64 and arm64 both resolve.
FROM gcr.io/distroless/nodejs26-debian13@sha256:1999add58ac3e8267655ac284abb7a518edd4bc39c2d41fa77beb50844421661
WORKDIR /app
COPY --from=build /app /app
# Numeric user, so Kubernetes can check it is not root. The app writes no files,
# so the root filesystem can be read-only (the chart mounts an emptyDir on /tmp).
USER 10001:10001
ENV NODE_ENV=production PORT=8080
EXPOSE 8080
# The distroless node image's entrypoint is already "node".
CMD ["src/index.js"]
