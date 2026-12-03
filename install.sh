#!/data/data/com.termux/files/usr/bin/bash
# Run from the project root, on master, after unzipping.
set -e
grep -q installfix.js index.html || sed -i 's#<script src="welcome.js?v=[0-9]*"></script>#&\n<script src="installfix.js?v=1"></script>#' index.html
sed -i 's#welcome.js?v=[0-9]*#welcome.js?v=3#' index.html
grep -q installfix.js index.html || { echo "COULD NOT ADD THE installfix.js TAG - stop and screenshot this"; exit 1; }
grep -n "welcome.js\|installfix.js" index.html
sed -i "s/const C = 'summit-v[0-9a-z]*'/const C = 'summit-v$(date +%y%m%d%H%M)'/" sw.js
bash ship.sh "install buttons download the APK on the web and hide in the app; welcome test switch" welcome.js installfix.js index.html sw.js
