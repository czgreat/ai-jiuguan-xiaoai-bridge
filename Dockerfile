FROM m.daocloud.io/docker.io/library/node:20-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY public ./public
COPY src ./src
COPY docs ./docs
COPY README.md ./
COPY .env.example ./

EXPOSE 29121

CMD ["node", "src/server.js"]
