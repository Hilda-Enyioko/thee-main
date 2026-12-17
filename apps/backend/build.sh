#!/bin/bash

set -euo pipefail

PNPM_VERSION="12.28.0"

echo "Installing dependencies..."
npx --yes "pnpm@${PNPM_VERSION}" install --frozen-lockfile --prod=false
npx --yes "pnpm@${PNPM_VERSION}" run prisma:generate
npx --yes "pnpm@${PNPM_VERSION}" run prisma:deploy

echo "Building NestJS application..."
npx --yes "pnpm@${PNPM_VERSION}" run build

echo "Build completed successfully!"
