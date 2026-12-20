#!/usr/bin/env bash

set -e

cd "$(dirname "$0")/.."

npm run verify

firebase deploy --only hosting,firestore:rules
