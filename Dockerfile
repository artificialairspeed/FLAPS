# Railway builds this image. It installs only the server's runtime dependencies
# from the public npm registry and serves the client bundle committed in dist/.
# Building the client needs the @jetstream/* packages from Southwest's Nexus
# registry, which Railway cannot reach, so dist/ is built locally with
# `npm run build` and committed. See "Deployment" in README.md.
FROM node:24-alpine

ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY server.js ./
COPY public ./public
COPY dist ./dist

# Run as the image's unprivileged user. It owns /app only so the server can
# create its default room state file (.rooms-state.json) there.
RUN chown node:node /app
USER node

CMD ["node", "server.js"]
