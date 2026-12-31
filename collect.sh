#!/bin/bash
# About 40 pictures of each kind, evenly spread, from two public data sets. Nothing is committed.
set -euo pipefail
git clone -q --depth 1 https://github.com/mrdbourke/pytorch-deep-learning food101
git clone -q --depth 1 https://github.com/marcusklasson/GroceryStoreDataset grocery
mkdir -p pics food101-zip
unzip -q food101/data/pizza_steak_sushi.zip -d food101-zip

take() { # class, then the folders to draw from
  local cls="$1"; shift
  mkdir -p "pics/$cls"
  find "$@" -type f \( -iname '*.jpg' -o -iname '*.jpeg' -o -iname '*.png' \) | sort > list.txt
  local total; total=$(wc -l < list.txt)
  awk -v t="$total" -v k=40 'BEGIN { s = t > k ? t / k : 1; next_ = 1 } NR >= int(next_) { print; next_ += s }' list.txt | head -40 |
    { i=0; while read -r f; do i=$((i+1)); cp "$f" "pics/$cls/$(printf '%03d' $i).${f##*.}"; done; }
  echo "$cls: $(ls pics/$cls | wc -l) of $total"
}
for c in pizza steak sushi; do take "$c" food101-zip/train/$c food101-zip/test/$c; done
for c in Apple Banana Orange Pear Kiwi Melon Avocado Lemon; do take "$c" grocery/dataset/{train,val,test}/Fruit/$c; done
for c in Tomato Potato Pepper Carrots; do take "$c" grocery/dataset/{train,val,test}/Vegetables/$c; done
