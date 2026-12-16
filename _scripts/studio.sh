#!/bin/zsh
# Render on the Mac Studio, where Stan is fast, and bring the results back.
#
#   _scripts/studio.sh                        render the whole site
#   _scripts/studio.sh slides/01_basics.qmd    render one document
#   _scripts/studio.sh --sync                 only copy the project over
#
# The project is copied to ~/projects/workshop-bayes on the Studio (ssh host
# "studio"), rendered there, and _freeze/ and _site/ are copied back. Model
# fits stay on the Studio in fits/. Set STUDIO_DIR to use another folder there
# (several renders can then run side by side without touching each other).
set -e
cd "$(dirname "$0")/.."
REMOTE=studio
DIR=${STUDIO_DIR:-projects/workshop-bayes}
ssh $REMOTE "mkdir -p $DIR"
rsync -a --delete --exclude .git --exclude _old --exclude _site --exclude .quarto \
      --exclude fits --exclude _freeze --exclude .DS_Store --exclude node_modules ./ $REMOTE:$DIR/
[ -d _freeze ] && rsync -a _freeze $REMOTE:$DIR/
[ "$1" = "--sync" ] && exit 0
ssh $REMOTE "export PATH=/opt/homebrew/bin:/usr/local/bin:\$PATH LC_ALL=en_US.UTF-8; cd $DIR && quarto render $1"
ssh $REMOTE "test -d $DIR/_freeze" && rsync -a $REMOTE:$DIR/_freeze ./
if [ -z "$1" ]; then
  rsync -a --delete $REMOTE:$DIR/_site ./
else
  rsync -a $REMOTE:$DIR/_site ./
fi
