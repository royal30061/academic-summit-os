#!/data/data/com.termux/files/usr/bin/bash
# Run from the project root after unzipping.
set -e
git checkout master
git pull --rebase origin master
node apply-count.mjs
for f in studyhub.js study-sessions.js; do
  node --check "$f" || { git checkout -- studyhub.js study-sessions.js index.html sw.js; echo "ROLLED BACK: $f did not parse"; exit 1; }
done
git diff --stat
bash ship.sh "study timer: time away from the app still counts; remove Book/Phone picker" studyhub.js study-sessions.js index.html sw.js
