#!/bin/sh
# The number face: Anybody (OFL), cut down to the figures and signs the app sets in it.
# Both axes (width 50-150, weight 100-900) are kept. The result is committed, so builds need no Python.
set -e
cd "$(dirname "$0")/.."
pyftsubset node_modules/@fontsource-variable/anybody/files/anybody-latin-standard-normal.woff2 \
  --unicodes=U+0030-0039,U+002C,U+002E,U+002B,U+2212,U+003D \
  --layout-features='tnum,kern' --flavor=woff2 --output-file=vendor/fonts/nnc-number.woff2
cp node_modules/@fontsource-variable/anybody/LICENSE vendor/licenses/anybody-LICENSE
