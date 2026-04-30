# ---- build stage --------------------------------------------------------
FROM node:20-alpine AS build

WORKDIR /app

# REACT_APP_BACKEND_URL is baked into the JS bundle at build time, so it
# must be passed as a build argument.
ARG REACT_APP_BACKEND_URL
ENV REACT_APP_BACKEND_URL=${REACT_APP_BACKEND_URL}

COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile

COPY . .
RUN yarn build

# ---- runtime stage ------------------------------------------------------
FROM nginx:1.27-alpine

# Nginx config: serve /build, SPA-style fallback to index.html, gzip
RUN printf 'server {\n\
    listen 80;\n\
    root /usr/share/nginx/html;\n\
    index index.html;\n\
    gzip on;\n\
    gzip_types text/css text/javascript application/javascript application/json image/svg+xml;\n\
    location / {\n\
        try_files $uri /index.html;\n\
    }\n\
    location /static/ {\n\
        expires 30d;\n\
        add_header Cache-Control "public, immutable";\n\
    }\n\
}\n' > /etc/nginx/conf.d/default.conf

COPY --from=build /app/build /usr/share/nginx/html

EXPOSE 80
