#!/data/data/com.termux/files/usr/bin/bash
# Run from the project root, on master, after unzipping the v27 bundle.
set -e
grep -q 'userface.js' index.html || sed -i 's#<script src="native-brand.js?v=[0-9]*"></script>#&\n<script src="userface.js?v=2"></script>#' index.html
sed -i 's#native-brand.js?v=[0-9]*#native-brand.js?v=6#; s#userface.js?v=[0-9]*#userface.js?v=2#' index.html
grep -n "native-brand\|userface" index.html
sed -i "s/const C = 'summit-v[0-9a-z]*'/const C = 'summit-v$(date +%y%m%d%H%M)'/" sw.js
bash ship.sh "v27: install button on web only, sign-up guide replaces Zuma before login" native-brand.js userface.js index.html sw.js
