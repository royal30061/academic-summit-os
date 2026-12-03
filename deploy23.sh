#!/data/data/com.termux/files/usr/bin/bash
# Run from the project root: bash deploy23.sh
set -e
for f in *.html; do
  grep -q 'native-brand.js' "$f" && sed -i 's#native-brand.js?v=[0-9]*#native-brand.js?v=3#' "$f"
done
git add native-brand.js *.html
git commit -m "v23: non-invasive install banner (no DOM surgery inside the app)" || true
git push
echo; echo "=== A) where the app's own install card lives:"
grep -rn "Download for Android\|Fully styled offline\|What.s new\|github.com/royal30061" \
  --include=*.js --include=*.html --include=*.mjs . \
  --exclude-dir=node_modules --exclude-dir=android --exclude-dir=www --exclude=native-brand.js | cut -c1-170
echo; echo "=== B) where the 'error @' toast comes from:"
grep -rn "error @" --include=*.js --include=*.html . \
  --exclude-dir=node_modules --exclude-dir=android --exclude-dir=www | cut -c1-170
