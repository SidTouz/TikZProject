# During the preparation of this work, Chase Lewis used Claude to create file.
# Chase Lewis reviewed and evaluated the AI-generated output and takes responsibility for the final submitted work.

# syntax=docker/dockerfile:1
#
# Multi-stage build for the TikZ Viewer (Vite + React + TypeScript).
# One file, two ways to run it (pick one with `target:` in docker-compose.yml):
#
#   dev        -> Vite dev server with hot reload        (http://localhost:5173)
#   production -> compiled static files served by nginx  (http://localhost:8080)

# ---------- Stage 1: install dependencies ----------
# Copying ONLY the package files first means Docker re-uses the cached
# `npm ci` layer until package.json / package-lock.json actually change.
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# ---------- Stage 2: development ----------
FROM node:22-alpine AS dev
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
EXPOSE 5173
# "--host 0.0.0.0" is required: by default Vite only listens on the container's
# own localhost, so your browser on the host machine could not reach it.
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]

# ---------- Stage 3: build the static site ----------
FROM deps AS build
COPY . .
# Runs your "build" script (usually `tsc -b && vite build`) -> output in /app/dist.
# A TypeScript error will fail the image build, same as it would locally.
RUN npm run build

# ---------- Stage 4: production ----------
# Only the compiled files are copied into a tiny nginx image; Node and
# node_modules are left behind. public/ (tikzjax.js, fonts, the .wasm and .gz
# files) is included in dist, so it is served from the same origin.
FROM nginx:alpine AS production
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
