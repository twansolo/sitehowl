FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
COPY monitor/package*.json ./monitor/
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
 && npm ci --prefix monitor --omit=dev --ignore-scripts --no-audit --no-fund \
 && mkdir /data && chown node:node /data
COPY src/check.mjs src/domain.mjs src/diagnose.mjs ./src/
COPY plugins/sitehowl/diagnostic.mjs plugins/sitehowl/
COPY monitor/*.mjs monitor/style.css ./monitor/
ENV DATA_DIR=/data BIND=0.0.0.0
USER node
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=5s --start-period=5s --retries=3 \
 CMD ["node","-e","fetch('http://127.0.0.1:8080/healthz').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","monitor/server.mjs"]
