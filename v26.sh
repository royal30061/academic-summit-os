#!/data/data/com.termux/files/usr/bin/bash
# Run from the project root, on master, after unzipping the v26 bundle.
set -e
grep -q 'userface.js' index.html || sed -i 's#<script src="native-brand.js?v=[0-9]*"></script>#&\n<script src="userface.js?v=1"></script>#' index.html
sed -i 's#userface.js?v=[0-9]*#userface.js?v=1#' index.html
grep -n "native-brand\|userface" index.html
sed -i "s/const C = 'summit-v[0-9a-z]*'/const C = 'summit-v$(date +%y%m%d%H%M)'/" sw.js
grep -n "const C =" sw.js
bash ship.sh "v26: welcome gate, sign-up guide, one account per phone, lecturer routing, plain language" userface.js index.html sw.js
