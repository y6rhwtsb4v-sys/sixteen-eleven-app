#!/bin/bash
# Gathers what a test run left behind into out/: summary, the last log lines,
# screenshots and the files the app wrote. Never fails the run by itself.
#   bash ios-extra/collect-results.sh <udid>
set -u
UDID=$1
mkdir -p out/shots out/data
if [ -d build/result.xcresult ]; then
  xcrun xcresulttool get test-results summary --path build/result.xcresult > out/summary.json 2>/dev/null || true
  xcrun xcresulttool get test-results tests --path build/result.xcresult > out/tests.json 2>/dev/null || true
  xcrun xcresulttool export attachments --path build/result.xcresult --output-path build/attachments >/dev/null 2>&1 || true
  python3 ios-extra/sort-attachments.py build/attachments out || true
fi
DATA=$(xcrun simctl get_app_container "$UDID" com.tyrellpowe.nononsensecal data 2>/dev/null || true)
if [ -n "$DATA" ] && [ -d "$DATA/Documents/nnc-test" ]; then cp "$DATA"/Documents/nnc-test/* out/data/ 2>/dev/null || true; fi
for f in out/shots/*.png; do [ -f "$f" ] && sips -Z 1400 "$f" >/dev/null 2>&1; done
if [ -f build/test.log ]; then
  grep -E "error:|warning: .*NoNonsense|Test Case .*(passed|failed)|\*\* |Executed " build/test.log | grep -v "^ *$" | tail -120 > out/log-useful.txt
  tail -80 build/test.log | cut -c1-400 > out/log-tail.txt
fi
[ -f build/prepare.log ] && tail -80 build/prepare.log | cut -c1-400 > out/log-prepare.txt
true
