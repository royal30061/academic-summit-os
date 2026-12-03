#!/data/data/com.termux/files/usr/bin/bash
# Run from the project root: bash deploy.sh
set -e
node scripts/make-icons.mjs
npm pkg set 'scripts.build:web=node scripts/prepare-web.mjs && esbuild native/location-entry.js --bundle --platform=browser --format=iife --target=es2020 --outfile=native-location.js && cp native-location.js www/native-location.js && node scripts/make-icons.mjs'
grep -q native-brand.js index.html || sed -i 's#<script src="attendance-upgrade.js?v=[0-9]*"></script>#&\n<script src="native-brand.js?v=1"></script>#' index.html
grep -n "native-brand\|attendance-upgrade" index.html
git add scripts/make-icons.mjs native-brand.js android/app/src/main/res .github/workflows/android.yml package.json index.html
git commit -m "v21: summit identity, native-aware install card, release-hosted APK download"
git push
git tag v21.0
git push origin v21.0
