#!/usr/bin/env bash
set -euo pipefail

target="${1:?Pass simulator or device}"
case "$target" in
  simulator) sdk=iphonesimulator ;;
  device) sdk=iphoneos ;;
  *) printf 'Unknown iOS build target %s\n' "$target" >&2; exit 2 ;;
esac
evidence="$RUNNER_TEMP/motionpulp-ios-evidence"
source="$RUNNER_TEMP/motionpulp-ios-source"
mkdir -p "$evidence"
git diff --name-only HEAD^ HEAD | while IFS= read -r path; do
  case "$path" in
    .github/workflows/native-packages.yml|.github/qa/ios-device-build.sh|.github/qa/verify-iphone-ipa.py) ;;
    *) printf 'The workflow commit changes app source: %s\n' "$path" >&2; exit 1 ;;
  esac
done
test "$(uname -m)" = arm64
export DEVELOPER_DIR=/Applications/Xcode_27.1.app/Contents/Developer
test -d "$DEVELOPER_DIR"
xcodebuild -version | tee "$evidence/xcode-version.txt"
xcodebuild -version -sdk "$sdk" | tee "$evidence/$sdk-version.txt"
git rev-parse HEAD^ | tee "$evidence/app-commit.txt"
git worktree add --detach "$source" HEAD^

if [ "$target" = device ]; then
  destination='generic/platform=iOS'
else
xcrun simctl list devices available --json > "$evidence/available-simulators.json"
udid="$(python3 - "$evidence/available-simulators.json" <<'PY'
import json, sys
with open(sys.argv[1]) as file:
    devices = json.load(file)["devices"]
phones = [item for key, values in devices.items() if key.endswith("iOS-27-1")
          for item in values if item.get("isAvailable") and item["name"].startswith("iPhone")]
if not phones:
    raise SystemExit("No available iPhone with iOS 27.1")
phones.sort(key=lambda phone: (phone["name"] != "iPhone 17 Pro", "Pro" not in phone["name"], "Max" in phone["name"]))
print(phones[0]["udid"])
PY
)"
printf '%s\n' "$udid" > "$evidence/simulator-udid.txt"
  destination="id=$udid"
fi

(
  cd "$source"
  npm ci --no-audit --no-fund
  node - <<'JS'
const fs = require('node:fs');
const app = JSON.parse(fs.readFileSync('app.json'));
app.expo.ios.bundleIdentifier ||= 'com.anonymous.motionpulp';
fs.writeFileSync('app.json', JSON.stringify(app, null, 2));
JS
  CI=1 npx expo prebuild --platform ios --no-install
  pod install --project-directory=ios
  build=(xcodebuild -workspace ios/MotionPulp.xcworkspace -scheme MotionPulp
    -configuration Release -sdk "$sdk" -destination "$destination"
    -derivedDataPath "$RUNNER_TEMP/MotionPulpDerivedData" -jobs 2 \
    CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY= DEVELOPMENT_TEAM= \
    RCT_NO_LAUNCH_PACKAGER=1 ARCHS=arm64)
  "${build[@]}" -showBuildSettings -json > "$evidence/xcode-build-settings.json"
  "${build[@]}" build | tee "$evidence/xcode-build.log"
)
app="$RUNNER_TEMP/MotionPulpDerivedData/Build/Products/Release-$sdk/MotionPulp.app"
if [ "$target" = device ]; then
  package="$RUNNER_TEMP/motionpulp-ipa-staging"
  output="$RUNNER_TEMP/motionpulp-unsigned-ipa"
  mkdir -p "$package/Payload" "$output"
  ditto "$app" "$package/Payload/MotionPulp.app"
  commit=$(cat "$evidence/app-commit.txt")
  ipa="$output/MotionPulp-${commit:0:7}-unsigned-arm64.ipa"
  ditto -c -k --keepParent "$package/Payload" "$ipa"
  python3 .github/qa/verify-iphone-ipa.py "$ipa" "$app" "$source" \
    "$evidence/xcode-build-settings.json" "$commit" | tee "$evidence/ipa-verification.json"
  cp "$evidence/ipa-verification.json" "$output/ipa-verification.json"
  (cd "$output" && shasum -a 256 "$(basename "$ipa")" > SHA256SUMS.txt)
  cat "$output/SHA256SUMS.txt"
  exit 0
fi

