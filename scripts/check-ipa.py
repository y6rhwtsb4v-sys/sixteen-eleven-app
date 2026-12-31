# The checks behind scripts/check-ipa.sh.
import os, plistlib, sys

app, work, version, build, signed, size = sys.argv[1:7]
failed = []

def check(what, ok):
    print(('yes ' if ok else 'NO  ') + what)
    if not ok:
        failed.append(what)

def plist(path):
    try:
        with open(path, 'rb') as f:
            return plistlib.load(f)
    except Exception:
        return {}

info = plist(os.path.join(app, 'Info.plist'))
ent = plist(os.path.join(work, 'entitlements.plist'))
profile = plist(os.path.join(work, 'profile.plist'))

check('signature verifies', signed == 'yes')
check('bundle ID is com.tyrellpowe.nononsensecal', info.get('CFBundleIdentifier') == 'com.tyrellpowe.nononsensecal')
check(f'version is {version}', info.get('CFBundleShortVersionString') == version)
check(f'build is {build}', info.get('CFBundleVersion') == build)
check('iPhone only', info.get('UIDeviceFamily') == [1])
check('minimum iOS 16.0', info.get('MinimumOSVersion') == '16.0')
check('portrait only', info.get('UISupportedInterfaceOrientations') == ['UIInterfaceOrientationPortrait'])
check('no non-exempt encryption declared', info.get('ITSAppUsesNonExemptEncryption') is False)
for key in ('NSCameraUsageDescription', 'NSHealthShareUsageDescription', 'NSHealthUpdateUsageDescription'):
    check(f'{key} present', bool(info.get(key)))
check('no photo library permission asked', not any(k.startswith('NSPhotoLibrary') for k in info))
check('no App Transport Security exceptions', 'NSAppTransportSecurity' not in info)
check('HealthKit entitlement', ent.get('com.apple.developer.healthkit') is True)
check('not debuggable (get-task-allow off)', not ent.get('get-task-allow', False))
check('profile includes HealthKit', profile.get('Entitlements', {}).get('com.apple.developer.healthkit') is True)
check('App Store profile (no device list)', bool(profile) and 'ProvisionedDevices' not in profile
      and not profile.get('ProvisionsAllDevices', False))
privacy = plist(os.path.join(app, 'PrivacyInfo.xcprivacy'))
# Open Food Facts keeps logs of what is searched for, so that one thing is declared, and nothing else
search_history = {'NSPrivacyCollectedDataType': 'NSPrivacyCollectedDataTypeSearchHistory',
                  'NSPrivacyCollectedDataTypeLinked': False, 'NSPrivacyCollectedDataTypeTracking': False,
                  'NSPrivacyCollectedDataTypePurposes': ['NSPrivacyCollectedDataTypePurposeAppFunctionality']}
check('privacy manifest: no tracking, only search history (not linked, app functionality)',
      privacy.get('NSPrivacyTracking') is False and privacy.get('NSPrivacyCollectedDataTypes') == [search_history])
check('no StoreKit test file in the app',
      not any(f.endswith('.storekit') for _, _, files in os.walk(app) for f in files))
check('web app present', os.path.exists(os.path.join(app, 'public/index.html')))

markers = [b'debugDump', b'debugStateInfo', b'debugCorruptState', b'-nncLocalJson', b'-nncStub', b'-nncReset']
found, leftovers = set(), []
for folder, _, files in os.walk(app):
    for name in files:
        path = os.path.join(folder, name)
        rel = os.path.relpath(path, app)
        if name in ('stub.html', 'stub.js', '.nnc-stub-only') or rel.startswith(os.path.join('public', 'fixtures')):
            leftovers.append(rel)
        with open(path, 'rb') as f:
            data = f.read()
        found.update(m.decode() for m in markers if m in data)
check('no debug code', not found)
check('no test files', not leftovers)

total = sum(os.path.getsize(os.path.join(d, n)) for d, _, fs in os.walk(app) for n in fs)
print(f'size: .ipa {int(size) / 1e6:.1f} MB, app unpacked {total / 1e6:.1f} MB')
check('.ipa under 60 MB', int(size) < 60e6)
sys.exit(1 if failed else 0)
