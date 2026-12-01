#Etapa 1: Construir dependencias
FROM node:24-alpine AS dependencias
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

#Etapa 2: imagen final
FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app

#Se copia como dueno "app" ANTES de cambiar de usuario
RUN addgroup -S app && adduser -S app -G app


COPY --from=dependencias --chown=app: /app/node_modules ./node_modules
COPY --chown=app:app package.json ./
COPY --chown=app:app src ./src

USER app
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "src/index.js"]
