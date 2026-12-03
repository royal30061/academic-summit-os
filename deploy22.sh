#!/data/data/com.termux/files/usr/bin/bash
# Run from the project root: bash deploy22.sh
set -e
# make sure every page that loads the app carries the new script (bumps cache version)
for f in *.html; do
  if grep -q 'attendance-upgrade.js' "$f"; then
    if grep -q 'native-brand.js' "$f"; then
      sed -i 's#native-brand.js?v=[0-9]*#native-brand.js?v=2#' "$f"
    else
      sed -i 's#<script src="attendance-upgrade.js?v=[0-9]*"></script>#&\n<script src="native-brand.js?v=2"></script>#' "$f"
    fi
  fi
done
echo "--- pages carrying the script:"; grep -ln "native-brand.js" *.html
echo "--- service worker cache names (if any):"; grep -n "CACHE\|cache" sw.js service-worker.js 2>/dev/null | head -5 || true
git add native-brand.js .github/workflows/android.yml *.html
git commit -m "v22: self-hosted APK, no GitHub links, card on every route"
git push
git tag v22.0
git push origin v22.0
