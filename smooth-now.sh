#!/data/data/com.termux/files/usr/bin/bash
# Run from the project root after unzipping (the unzip replaces welcome.js and installfix.js).
set -e
git checkout master
git pull --rebase origin master -q || true
sed -i 's#welcome.js?v=[0-9]*#welcome.js?v=4#; s#installfix.js?v=[0-9]*#installfix.js?v=2#' index.html
grep -n "welcome.js\|installfix.js" index.html
sed -i "s/const C = 'summit-v[0-9a-z]*'/const C = 'summit-v$(date +%y%m%d%H%M)'/" sw.js
git diff --stat
bash ship.sh "lighter background scripts: smoother app" welcome.js installfix.js index.html sw.js
