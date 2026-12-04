#!/bin/sh
set -eu

# Cargo puts the native desktop test harness in deps. Run other targets directly.
case "$1" in
    */deps/gitfleet_desktop-*) ;;
    *) exec "$@" ;;
esac

# The credential worker authenticates its live parent. Sign a private copy of
# the entire test harness just as we sign the installed app, so the parent and
# every re-executed worker use the same image throughout the suite.
harness=$1
shift
fixture=$(mktemp -d "${TMPDIR:-/tmp}/commit-command-native-tests.XXXXXXXX")
trap 'rm -rf "$fixture"' EXIT
signed="$fixture/gitfleet-desktop-tests"
cp "$harness" "$signed"
/usr/bin/codesign --force --sign - --identifier dev.gitfleet.desktop.native-tests "$signed"
"$signed" "$@"
