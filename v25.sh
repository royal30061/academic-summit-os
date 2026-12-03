#!/data/data/com.termux/files/usr/bin/bash
# Run from project root on master after unzipping the v25 bundle.
set -e
sed -i 's#native-brand.js?v=[0-9]*#native-brand.js?v=5#' index.html
node bump-sw.mjs
echo "--- sw.js behaviour:"; grep -n "skipWaiting\|clients.claim\|addEventListener" sw.js | head -8 || true
bash ship.sh "v25: hide in-page install card, keep small popup; bump service-worker cache" native-brand.js index.html sw.js
