#!/bin/bash

set -euo pipefail

echo "Installing dependencies..."
npx --yes pnpm@11.9.0 install --frozen-lockfile --prod=false
npx --yes pnpm@11.9.0 prisma:generate
npx --yes pnpm@11.9.0 prisma:deploy

echo "Building NestJS application..."
npx --yes pnpm@11.9.0 run build

echo "Build completed successfully!"
