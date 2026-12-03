#!/data/data/com.termux/files/usr/bin/bash
# Run from the project root after unzipping. Updates the welcome-test branch only.
set -e
node --check welcome.js
git checkout welcome-test
sed -i 's#welcome.js?v=[0-9]*#welcome.js?v=2#' index.html
grep -n "welcome.js" index.html
sed -i "s/const C = 'summit-v[0-9a-z]*'/const C = 'summit-v$(date +%y%m%d%H%M)'/" sw.js
git add welcome.js index.html sw.js
git commit -m "welcome v2: no white flash, Help changes with the screen"
git push origin welcome-test
git log --oneline -2
