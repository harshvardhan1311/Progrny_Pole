FROM node:22-alpine AS build

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1.27-alpine

# The entrypoint substitutes these at container start.
# Filtering keeps nginx variables such as $uri intact.
ENV NGINX_ENVSUBST_FILTER='^(PORT|BACKEND_SCHEME|BACKEND_UPSTREAM)$'
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 10000
