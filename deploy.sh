#!/usr/bin/env bash
# 저장소(cnddmlek-hash/family-card-room)가 만들어진 뒤 한 번에 배포하는 스크립트.
# main 과 gh-pages 브랜치를 푸시하면 GitHub Pages가 gh-pages 루트로 자동 빌드된다.
set -e
cd "$(dirname "$0")"
gh repo view cnddmlek-hash/family-card-room >/dev/null
if ! git remote get-url origin >/dev/null 2>&1; then
  git remote add origin https://github.com/cnddmlek-hash/family-card-room.git
fi
git push -u origin main
git push -f origin main:gh-pages
echo "✅ 푸시 완료. 1~2분 뒤 https://cnddmlek-hash.github.io/family-card-room/ 를 확인하세요."
