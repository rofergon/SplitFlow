FROM node:24-bookworm-slim
WORKDIR /srv
COPY package*.json ./
RUN npm ci
COPY . .
ENV API_URL=http://api:3401 NEXT_TELEMETRY_DISABLED=1
RUN npm run build
USER node
CMD ["npm","start"]
