#!/bin/sh
# Run from the project root (where index.html and sw.js are). Safe to run twice.
set -e
sed -i 's#attendance-upgrade\.js?v=[0-9]*#attendance-upgrade.js?v=2710#; s#ble\.js?v=[0-9]*#ble.js?v=6#; s#lect2\.js?v=[0-9]*#lect2.js?v=2710#; s#lecturer\.js?v=[0-9]*#lecturer.js?v=2710#; s#studyhub3\.js?v=[0-9]*#studyhub3.js?v=2#' index.html
grep -q 'attempt-log.js' index.html || sed -i 's#\(<script src="lecconsole\.js?v=[0-9]*"></script>\)#\1\n<script src="attempt-log.js?v=1"></script>\n<script src="lecturer-ui.js?v=1"></script>#' index.html
grep -q 'lecturer-ui.js' index.html || { echo "Could not find the lecconsole.js line in index.html: add the two script tags by hand"; exit 1; }
n=$(grep -o "const C = 'summit-v[0-9]*'" sw.js | grep -o '[0-9]*' | head -1); [ -n "$n" ] && sed -i "s#const C = 'summit-v$n'#const C = 'summit-v$((n+1))'#" sw.js
echo "index.html and sw.js updated."; grep -n "attempt-log\|lecturer-ui" index.html
