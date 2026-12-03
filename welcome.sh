#!/data/data/com.termux/files/usr/bin/bash
# Run from the project root after unzipping. Builds on the working apk-test2 branch.
set -e
node --check welcome.js
git checkout apk-test2
git checkout -B welcome-test
if ! grep -q 'welcome.js' index.html; then
  sed -i 's#<script src="attendance-upgrade.js?v=[0-9]*"></script>#&\n<script src="welcome.js?v=1"></script>#' index.html
  grep -q 'welcome.js' index.html || sed -i 's#</body>#<script src="welcome.js?v=1"></script>\n</body>#' index.html
fi
grep -n "welcome.js" index.html
sed -i "s/const C = 'summit-v[0-9a-z]*'/const C = 'summit-v$(date +%y%m%d%H%M)'/" sw.js
git add welcome.js index.html sw.js
git commit -m "welcome: gate + Help sheet; no parent hiding"
git push -u origin welcome-test
git diff --stat apk-test2 welcome-test
