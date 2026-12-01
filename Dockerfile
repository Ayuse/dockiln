FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN --mount=type=secret,id=build_ca,mode=0444 \
    if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi && npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
RUN mkdir -p /var/lib/dockiln /run/dockiln && chown node:node /var/lib/dockiln /run/dockiln
ENV DATA_DIR=/var/lib/dockiln RENDER_SOCKET=/run/dockiln/render.sock

FROM runtime AS tools
ARG CHROMIUM_DEB_VERSION=156.0.8078.114-1~deb12u1
# The slim base lacks a system CA bundle. Bootstrap HTTPS with Node's bundled
# Mozilla roots, then install the distribution's maintained CA package.
RUN node -e "const fs=require('node:fs');fs.mkdirSync('/etc/ssl/certs',{recursive:true});fs.writeFileSync('/etc/ssl/certs/ca-certificates.crt',require('node:tls').rootCertificates.join('\\n'))"
RUN --mount=type=secret,id=build_ca,mode=0444 \
    sed -i "s|http://deb.debian.org|https://deb.debian.org|g" /etc/apt/sources.list.d/debian.sources && \
    if [ -f /run/secrets/build_ca ]; then echo 'Acquire::https::CaInfo "/run/secrets/build_ca";' > /etc/apt/apt.conf.d/99session-ca; fi && \
    apt-get update && apt-get install -y --no-install-recommends qpdf chromium="${CHROMIUM_DEB_VERSION}" chromium-common="${CHROMIUM_DEB_VERSION}" fonts-liberation ca-certificates && \
    rm -rf /var/lib/apt/lists/* /etc/apt/apt.conf.d/99session-ca

FROM runtime AS base
COPY --from=build --chown=node:node /app /app
USER node
CMD ["node","server.mjs"]

FROM tools AS worker
COPY --from=build --chown=node:node /app /app
USER node
CMD ["node","worker.mjs"]


# Only the Cloud Run renderer requires the inherited network syscall filter.
FROM alpine:3.22 AS guard-build
RUN --mount=type=secret,id=build_ca,mode=0444 \
    if [ -f /run/secrets/build_ca ]; then export SSL_CERT_FILE=/run/secrets/build_ca; fi && \
    apk add --no-cache gcc musl-dev linux-headers
COPY cloud/no-network.c /src/no-network.c
RUN cc -O2 -Wall -Werror -static /src/no-network.c -o /dockiln-no-network

FROM worker AS renderer
COPY --from=guard-build /dockiln-no-network /usr/local/bin/dockiln-no-network
CMD ["node","renderer.mjs"]

FROM tools AS cloud-renderer
COPY --from=guard-build /dockiln-no-network /usr/local/bin/dockiln-no-network
COPY --from=build --chown=node:node /app /app
USER node
CMD ["node","renderer.mjs"]
