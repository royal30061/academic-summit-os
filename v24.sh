#!/data/data/com.termux/files/usr/bin/bash
# Run from project root, on master, after unzipping the v24 bundle.
set -e
# make sure index.html loads the banner script (and bump its cache version)
if grep -q 'native-brand.js' index.html; then
  sed -i 's#native-brand.js?v=[0-9]*#native-brand.js?v=4#' index.html
else
  sed -i 's#<script src="attendance-upgrade.js?v=[0-9]*"></script>#&\n<script src="native-brand.js?v=4"></script>#' index.html
fi
grep -n "native-brand\|err-catch" index.html
git ls-files --error-unmatch academic-summit.apk >/dev/null 2>&1 && echo "apk tracked: yes" || echo "apk tracked: NO (run: git add -f academic-summit.apk)"
bash ship.sh "v24: banner via root APK, error badge shows failing resource URL" native-brand.js err-catch.js index.html
