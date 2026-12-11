#!/bin/zsh
# Screenshot of a page, a slide or an explainer, taken headless on the Studio
# so that no browser has to run on the laptop. The path is relative to the
# project folder on the Studio (see studio.sh; sync or render first).
#
#   _scripts/shot.sh "_site/slides/02_basics.html#/3" out.png [width] [height]
#   _scripts/shot.sh "explainers/coin-update/index.html" out.png 1100 560
set -e
DIR=${STUDIO_DIR:-projects/workshop-bayes}
W=${3:-1280}; H=${4:-720}
TMP=/tmp/shot-$$.png
ssh studio "B=\$(ls -d ~/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-mac-arm64/chrome-headless-shell | tail -1); \$B --headless --hide-scrollbars --allow-file-access-from-files --screenshot=$TMP --window-size=$W,$H --virtual-time-budget=6000 \"file://\$HOME/$DIR/$1\" >/dev/null 2>&1"
scp -q studio:$TMP "$2" && ssh studio "rm -f $TMP"
