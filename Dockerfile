FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN --mount=type=secret,id=build_ca,mode=0444 NODE_EXTRA_CA_CERTS=/run/secrets/build_ca npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim AS base
WORKDIR /app
COPY --from=build /app /app
RUN mkdir -p /var/lib/dockiln /run/dockiln && chown node:node /var/lib/dockiln /run/dockiln
USER node
ENV DATA_DIR=/var/lib/dockiln RENDER_SOCKET=/run/dockiln/render.sock
CMD ["node","server.mjs"]

FROM base AS worker
USER root
RUN --mount=type=secret,id=build_ca,mode=0444 sed -i "s|http://deb.debian.org|https://deb.debian.org|g" /etc/apt/sources.list.d/debian.sources && export SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt && if [ -f /run/secrets/build_ca ]; then echo 'Acquire::https::CaInfo "/run/secrets/build_ca";' > /etc/apt/apt.conf.d/99session-ca; fi && apt-get update && apt-get install -y --no-install-recommends qpdf ca-certificates && rm -rf /var/lib/apt/lists/* /etc/apt/apt.conf.d/99session-ca
USER node
CMD ["node","worker.mjs"]

FROM base AS renderer
USER root
RUN --mount=type=secret,id=build_ca,mode=0444 sed -i "s|http://deb.debian.org|https://deb.debian.org|g" /etc/apt/sources.list.d/debian.sources && export SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt && if [ -f /run/secrets/build_ca ]; then echo 'Acquire::https::CaInfo "/run/secrets/build_ca";' > /etc/apt/apt.conf.d/99session-ca; fi && apt-get update && apt-get install -y --no-install-recommends chromium qpdf fonts-liberation && rm -rf /var/lib/apt/lists/* /etc/apt/apt.conf.d/99session-ca
USER node
CMD ["node","renderer.mjs"]
