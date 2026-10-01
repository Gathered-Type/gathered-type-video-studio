#!/bin/zsh
# Fetch an article into a video folder (article.json/.txt, headings.txt, og.png) - see fetch_article.mjs.
#   tools/fetch_article.sh https://example.org/article/ videos/article
# Runs a hidden (headless) Chrome; no window opens.
exec node "$(dirname "$0")/fetch_article.mjs" "$@"
