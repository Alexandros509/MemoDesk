#!/usr/bin/env bash
set -euo pipefail

# Build with a disposable Apple ad-hoc signature. The updater private key stays
# on the release operator's machine; the downloaded archive is signed there.
export RUSTFLAGS="--remap-path-prefix=${GITHUB_WORKSPACE}=/build/memodesk --remap-path-prefix=${HOME}=/build/runner"
cargo test --manifest-path src-tauri/Cargo.toml --locked --release --lib
npm run tauri -- build --target universal-apple-darwin --bundles app,dmg

version="$(node -p "require('./package.json').version")"
bundle=src-tauri/target/universal-apple-darwin/release/bundle
app="$bundle/macos/MemoDesk.app"
executable="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$app/Contents/Info.plist")"
binary="$app/Contents/MacOS/$executable"
archs="$(lipo -archs "$binary")"
[[ " $archs " == *" arm64 "* && " $archs " == *" x86_64 "* ]]
codesign --verify --deep --strict --verbose=2 "$app"
codesign --display --verbose=2 "$app"

# The hosted runner is disposable and contains only the app's sample notes.
# This proves native startup, not interactive UI or hardware behavior.
"$binary" > "$RUNNER_TEMP/memodesk-smoke.log" 2>&1 &
native_pid=$!
trap 'kill "$native_pid" 2>/dev/null || true' EXIT
sleep 5
if ! kill -0 "$native_pid" 2>/dev/null; then
  cat "$RUNNER_TEMP/memodesk-smoke.log"
  echo 'Native app exited during startup smoke check' >&2
  exit 1
fi
kill "$native_pid"
wait "$native_pid" || true
trap - EXIT

mkdir -p macos-dist
dmgs=("$bundle"/dmg/*.dmg)
[[ ${#dmgs[@]} -eq 1 && -f "${dmgs[0]}" ]]
hdiutil verify "${dmgs[0]}"
cp "${dmgs[0]}" "macos-dist/MemoDesk_${version}_universal.dmg"
COPYFILE_DISABLE=1 tar -czf "macos-dist/MemoDesk_${version}_universal.app.tar.gz" -C "$bundle/macos" MemoDesk.app

python3 - "$app" "$version" "$archs" <<'PY'
import json, os, pathlib, plistlib, sys
app, version, archs = sys.argv[1:]
with open(pathlib.Path(app) / 'Contents/Info.plist', 'rb') as f:
    info = plistlib.load(f)
assert info['CFBundleShortVersionString'] == version
assert info['CFBundleIdentifier'] == 'com.memodesk.app'
report = {
    'version': version,
    'commit': os.environ['GITHUB_SHA'],
    'architectures': sorted(archs.split()),
    'appleSignature': 'ad-hoc',
    'codesignVerified': True,
    'appleNotarized': False,
    'dmgVerified': True,
    'nativeStartupSmokeSeconds': 5,
    'nativeInteractiveUIVerified': False,
    'minimumSystemVersion': info.get('LSMinimumSystemVersion'),
}
pathlib.Path('macos-dist/macos-verification.json').write_text(json.dumps(report, indent=2) + '\n')
PY
(cd macos-dist && shasum -a 256 ./*.dmg ./*.app.tar.gz > macos-sha256.txt)
