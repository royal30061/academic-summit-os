#!/data/data/com.termux/files/usr/bin/bash
# Run from the project root after unzipping.
set -e
git checkout master
git pull --rebase origin master
node apply-fixes.mjs
for f in studyhub.js acad2.js; do
  node --check "$f" || { git checkout -- studyhub.js acad2.js index.html sw.js; echo "ROLLED BACK: $f did not parse"; exit 1; }
done
git diff --stat
bash ship.sh "study: course list by level, hide passed, share engine list; update timer note" studyhub.js acad2.js index.html sw.js
