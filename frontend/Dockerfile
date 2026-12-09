# ---- build ----
FROM node:20-alpine AS build
WORKDIR /app

# Não defina NODE_ENV=production no build (precisamos de devDependencies)
ARG VITE_API_BASE_URL
ARG VITE_APP_VERSION
ARG VITE_APP_BUILD_VERSION
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
ENV VITE_APP_VERSION=${VITE_APP_VERSION}
ENV VITE_APP_BUILD_VERSION=${VITE_APP_BUILD_VERSION}

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# Pré-compressão (brotli + gzip)
RUN apk add --no-cache brotli findutils gzip \
 && find dist -type f -regextype posix-extended -regex '.*\.(js|css|html|svg)$' \
      -exec gzip -k -9 {} \; \
      -exec brotli -k -q 11 {} \;

# ---- serve ----
FROM fholzer/nginx-brotli:latest AS serve
ENV NODE_ENV=production

# artefatos estáticos
COPY --from=build /app/dist /usr/share/nginx/html

# config do nginx (SPA + estáticos pré-comprimidos)
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
# ✅ não repita "nginx"; o ENTRYPOINT já é "nginx"
CMD ["-g", "daemon off;"]
