#!/data/data/com.termux/files/usr/bin/bash
# Run from the project root after unzipping.
set -e
git checkout master
git pull --rebase origin master
node apply-now.mjs
for f in studyhub.js study-sessions.js; do
  node --check "$f" || { git checkout -- studyhub.js study-sessions.js index.html sw.js .github/workflows/android.yml; echo "ROLLED BACK: $f did not parse"; exit 1; }
done
git diff --stat
bash ship.sh "timer: Book/Phone reading choice; signing diagnostic in build log" studyhub.js study-sessions.js index.html sw.js .github/workflows/android.yml
