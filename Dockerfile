# syntax=docker/dockerfile:1
# Sesión 29 · Imagen multietapa de CourseHub API.
# La etapa "build" compila TypeScript con todas las dependencias; la etapa "runtime"
# recibe solo dist/ y las dependencias de producción. Ningún valor de configuración
# vive aquí: la conexión, el puerto y los secretos llegan como variables al ejecutar.

# Misma versión mayor que .nvmrc (24). Revisar la etiqueta base cuando salgan parches.
ARG NODE_IMAGE=node:24-bookworm-slim

FROM ${NODE_IMAGE} AS build
WORKDIR /app
# Primero solo los manifiestos: si no cambian, Docker reutiliza la capa de npm ci.
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN npm run build

FROM ${NODE_IMAGE} AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
# Sin dependencias de desarrollo (Nest CLI, Jest, TypeScript...). bcrypt usa su binario precompilado.
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
# Usuario sin privilegios que ya trae la imagen oficial de Node.
USER node
# Documenta el puerto por defecto; el real lo decide la variable PORT.
EXPOSE 3000
# Docker marca el contenedor como healthy/unhealthy consultando GET /health.
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
# node directamente (no npm): recibe SIGTERM de `docker stop` y cierra limpio.
CMD ["node", "dist/main.js"]
