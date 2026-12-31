#!/bin/bash
# Looks inside the signed .ipa before it goes anywhere. Writes yes/no facts to
# out/ipa-check.txt and fails on any "NO". Prints no team ID or other account data.
#   bash scripts/check-ipa.sh <ipa> <version> <build>
set -u
IPA=$1
work=$(mktemp -d)
mkdir -p out
unzip -q "$IPA" -d "$work" || { echo "NO  the .ipa could not be opened" > out/ipa-check.txt; exit 1; }
APP=$(ls -d "$work"/Payload/*.app | head -1)
codesign -d --entitlements - --xml "$APP" > "$work/entitlements.plist" 2>/dev/null
security cms -D -i "$APP/embedded.mobileprovision" > "$work/profile.plist" 2>/dev/null
SIGNED=no; codesign --verify --strict --deep "$APP" >/dev/null 2>&1 && SIGNED=yes
python3 -I scripts/check-ipa.py "$APP" "$work" "$2" "$3" "$SIGNED" "$(stat -f %z "$IPA")" | tee out/ipa-check.txt
exit ${PIPESTATUS[0]}
