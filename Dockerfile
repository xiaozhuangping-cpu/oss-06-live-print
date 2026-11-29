# 零依赖 Node 服务，镜像只需要源码
FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=5178
COPY package.json server.js ./
COPY lib ./lib
COPY douyin ./douyin
COPY public ./public
# config/ 和 data/ 走挂载卷：礼物映射可在服务器上直接改，未知礼物日志保留在宿主机
COPY config ./config
RUN mkdir -p data && chown -R node:node /app
USER node
EXPOSE 5178
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:5178/api/backdrop >/dev/null || exit 1
CMD ["node", "server.js"]
