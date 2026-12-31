#!/bin/bash
# Makes the iOS project from nothing, the same way every time: add the platform,
# copy the web app in, then set what Capacitor's template leaves out.
# Runs on a Mac (the GitHub workflows do it). Needs: npm install done.
#
#   APP_VERSION, BUILD_NUMBER  version shown and build number
#   APP_ICON                   1024 px PNG for the icon (default assets/icon-only.png)
#   HOME_NAME                  name under the icon (default: see scripts/app-name.mjs)
#   NNC_TEST=1                 cloud tests only: adds the stub page, the test
#                              pictures, the UI test target and local networking
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION=${APP_VERSION:-$(node -p "require('./package.json').version")}
BUILD=${BUILD_NUMBER:-1}
ICON=${APP_ICON:-assets/icon-only.png}
APP_NAME=$(node scripts/app-name.mjs)
HOME_NAME=${HOME_NAME:-$(node scripts/app-name.mjs short)}
TEST=${NNC_TEST:-0}

# the web app: the real one when its build is there, else the stub page
if node -e "process.exit(require('./package.json').scripts?.build ? 0 : 1)"; then
  npm run build || echo "npm run build failed"
fi
if [ ! -f dist/app/index.html ]; then
  if [ "$TEST" != 1 ]; then echo "dist/app is missing: there is no app to package" >&2; exit 1; fi
  mkdir -p dist/app
  cp ios-extra/stub/index.html ios-extra/stub/stub.js dist/app/
  echo "stub" > dist/app/.nnc-stub-only
fi

rm -rf ios
# the one visible name also goes into capacitor.config.json
node -e 'const fs=require("fs"),f="capacitor.config.json",c=JSON.parse(fs.readFileSync(f));c.appName=process.argv[1];fs.writeFileSync(f,JSON.stringify(c,null,2)+"\n")' "$APP_NAME"
npx cap add ios --packagemanager SPM

ruby scripts/xcode-project.rb "$VERSION" "$BUILD" "$TEST"
# again, now that the deployment target is set (Package.swift follows it)
npx cap sync ios

PL=ios/App/App/Info.plist
PB=/usr/libexec/PlistBuddy
put() { # key type value
  $PB -c "Delete :$1" "$PL" >/dev/null 2>&1 || true
  if [ "$2" = array ] || [ "$2" = dict ]; then $PB -c "Add :$1 $2" "$PL"; else $PB -c "Add :$1 $2 $3" "$PL"; fi
}
put CFBundleDisplayName string "$HOME_NAME"
put NNCAppName string "$APP_NAME"
put ITSAppUsesNonExemptEncryption bool false
put NSCameraUsageDescription string "Used to scan barcodes and nutrition labels, and to suggest foods from a picture."
put NSHealthShareUsageDescription string "$APP_NAME reads calories burned, workouts and body weight so you do not have to type them. They stay on this iPhone."
put NSHealthUpdateUsageDescription string "$APP_NAME does not add or change anything in Apple Health."
put UIStatusBarStyle string UIStatusBarStyleLightContent
put UISupportedInterfaceOrientations array ''
$PB -c "Add :UISupportedInterfaceOrientations:0 string UIInterfaceOrientationPortrait" "$PL"
$PB -c "Delete :UISupportedInterfaceOrientations~ipad" "$PL" >/dev/null 2>&1 || true
put UIRequiredDeviceCapabilities array ''
$PB -c "Add :UIRequiredDeviceCapabilities:0 string arm64" "$PL"
put UIRequiresFullScreen bool true
if [ "$TEST" = 1 ]; then
  put NSAppTransportSecurity dict ''
  $PB -c "Add :NSAppTransportSecurity:NSAllowsLocalNetworking bool true" "$PL"
  cp ios-extra/stub/index.html ios/App/App/public/stub.html
  cp ios-extra/stub/stub.js ios/App/App/public/stub.js
  mkdir -p ios/App/App/public/fixtures
  cp -R fixtures/vision fixtures/fitness fixtures/labels fixtures/barcodes ios/App/App/public/fixtures/
  cp ios-extra/test-media/food.jpg ios/App/App/public/fixtures/
fi

# icon and launch screen (one plain blue)
ASSETS=ios/App/App/Assets.xcassets
# the icon as it is, plus the dark and tinted versions iOS 18 and later ask for
SET="$ASSETS/AppIcon.appiconset"
rm -f "$SET"/*.png
cp "$ICON" "$SET/icon.png"
cp assets/icon-dark.png "$SET/icon-dark.png"
cp assets/icon-tinted.png "$SET/icon-tinted.png"
cat > "$SET/Contents.json" <<'JSON'
{
  "images": [
    { "filename": "icon.png", "idiom": "universal", "platform": "ios", "size": "1024x1024" },
    { "appearances": [{ "appearance": "luminosity", "value": "dark" }],
      "filename": "icon-dark.png", "idiom": "universal", "platform": "ios", "size": "1024x1024" },
    { "appearances": [{ "appearance": "luminosity", "value": "tinted" }],
      "filename": "icon-tinted.png", "idiom": "universal", "platform": "ios", "size": "1024x1024" }
  ],
  "info": { "author": "xcode", "version": 1 }
}
JSON
for f in "$ASSETS"/Splash.imageset/*.png; do cp assets/splash.png "$f"; done
sed -i '' 's/systemColor="systemBackgroundColor"/red="0.062745" green="0.160784" blue="0.788235" alpha="1" colorSpace="custom" customColorSpace="sRGB"/' \
  ios/App/App/Base.lproj/LaunchScreen.storyboard || true

echo "iOS project ready: version $VERSION ($BUILD), test=$TEST"
