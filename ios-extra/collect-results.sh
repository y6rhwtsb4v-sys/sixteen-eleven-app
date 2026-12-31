#!/bin/bash
# Gathers what a test run left behind into out/: summary, the last log lines,
# screenshots and the files the app wrote. Never fails the run by itself.
#   bash ios-extra/collect-results.sh <udid>
set -u
UDID=$1
mkdir -p out/shots out/data
for name in deny result store storedark; do
  R=build/$name.xcresult
  [ -d "$R" ] || continue
  xcrun xcresulttool get test-results summary --path "$R" > "out/summary-$name.json" 2>/dev/null || true
  xcrun xcresulttool get test-results tests --path "$R" > "out/tests-$name.json" 2>/dev/null || true
  xcrun xcresulttool export attachments --path "$R" --output-path "build/attachments-$name" >/dev/null 2>&1 || true
  python3 ios-extra/sort-attachments.py "build/attachments-$name" out || true
done
DATA=$(xcrun simctl get_app_container "$UDID" com.tyrellpowe.nononsensecal data 2>/dev/null || true)
if [ -n "$DATA" ] && [ -d "$DATA/Documents/nnc-test" ]; then cp "$DATA"/Documents/nnc-test/* out/data/ 2>/dev/null || true; fi
# the App Store takes no pictures with transparency
if ls out/store*/*.png >/dev/null 2>&1; then
  python3 -m venv build/venv && build/venv/bin/pip install -q pillow && build/venv/bin/python -c "
import glob
from PIL import Image
for f in glob.glob('out/store*/*.png'):
    Image.open(f).convert('RGB').save(f)
" || echo "store pictures still have an alpha channel" > out/notes/store-alpha.txt
fi
for f in out/shots/*.png; do [ -f "$f" ] && sips -Z 1400 "$f" >/dev/null 2>&1; done
if [ -f build/test.log ]; then
  grep -E "error:|XCTAssert|XCTFail|warning: .*NoNonsense|Test Case .*(passed|failed)|\*\* |Executed " build/test.log | grep -v "^ *$" | tail -120 > out/log-useful.txt
  tail -80 build/test.log | cut -c1-400 > out/log-tail.txt
fi
[ -f build/prepare.log ] && tail -80 build/prepare.log | cut -c1-400 > out/log-prepare.txt
true
