#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
owner=${1:?Usage: bash fetch-services.sh GITHUB_OWNER}
mkdir -p services
for service in auth catalog inventory orders payments shipping analytics; do
  if [ ! -d "services/$service" ]; then
    git clone "https://github.com/$owner/msoa-final-$service.git" "services/$service"
  fi
done
