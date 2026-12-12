FROM node:22-alpine
WORKDIR /app
# ffmpeg builds the premium promo clip from the customer's photos (src/video.js).
RUN apk add --no-cache ffmpeg
COPY package*.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY assets ./assets
ENV NODE_ENV=production DATA_DIR=/data
VOLUME /data
EXPOSE 3000
CMD ["node", "--no-warnings=ExperimentalWarning", "src/server.js"]
