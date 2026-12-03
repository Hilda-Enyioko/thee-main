#!/bin/bash

set -euo pipefail

echo "Installing dependencies..."
corepack enable || true
pnpm install --frozen-lockfile --prod=false
pnpm prisma:generate
pnpm prisma:deploy

echo "Building NestJS application..."
pnpm run build

echo "Build completed successfully!"
