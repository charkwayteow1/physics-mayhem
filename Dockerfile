# Build the game, then serve it with nginx.
#   docker build -t physics-mayhem .
#   docker run -d -p 8080:80 --name physics-mayhem physics-mayhem   ->  http://localhost:8080
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1.27-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
