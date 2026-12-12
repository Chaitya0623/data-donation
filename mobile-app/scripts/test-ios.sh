#!/bin/sh
# Runs the iOS classifier tests and typechecks the broadcast extension against
# the macOS SDK (ReplayKit and Vision exist there too). No Xcode needed: the
# Command Line Tools' swiftc is enough. A full iOS build still needs Xcode or EAS.
set -e
cd "$(dirname "$0")/.."
OUT="${TMPDIR:-/tmp}/arbiter-ios-tests"
swiftc -O -o "$OUT" targets/broadcast/ScreenClassifier.swift ios-tests/main.swift
"$OUT"
swiftc -typecheck -target arm64-apple-macos13.0 targets/broadcast/*.swift
echo "broadcast extension typechecks"
