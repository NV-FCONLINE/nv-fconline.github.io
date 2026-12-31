# NV · NAME VALUE

FC Online 클럽 NV 홈페이지입니다. 주소: https://nv-fconline.github.io/

첫 화면은 자정 불꽃놀이에서 시작해 스크롤하면 07:47에 마크 뒤로 해가 뜨는 연출(WebGL 셰이더 + 캔버스)이고, 그 아래에 다음 칸이 있습니다.

- 클럽 소개
- 운영진
- 내전 리그(팀 로고 연)
- 클럽 소식(제목을 공개한 게시판에 글이 있을 때만)
- 가입 안내(티어 조건 배지 포함)
- 클럽원 채널·최신 영상

내용은 2026-12-31 클럽장 새해 공지와 그전 모집글을 기준으로 했습니다. 새해 인사는 2027년 1월 31일까지만 보이고 그 뒤에는 평소 문구로 바뀝니다.

## 구조

| 파일 | 역할 |
|---|---|
| `index.html` | 홈페이지 전체(CSS·JS 인라인, 외부 라이브러리 없음, 글꼴만 Google Fonts) |
| `club/index.html` | 클럽 공간(클럽원 전용): 디스코드 로그인, 공지사항(열람·확인 집계), 건의사항, 자유게시판. 서버는 `nv-api`(Cloudflare Worker, 별도 폴더) |
| `assets/nv-brand.js` | 투명 마크·워드마크 그림(data URI)과 입자 좌표(마크 6000점·워드마크 3000점). 예전 첫 화면용이며 지금 홈페이지는 쓰지 않음 |
| `assets/nv-mark.png`, `assets/nv-wordmark.png` | 투명 배경 마크와 "NAME VALUE" 글자 |
| `assets/teams/*.webp` | 내전 리그 9팀 로고 |
| `assets/nv-club-mark.png` | 클럽마크 원본(검정 배경) |
| `assets/og-image.png` | 링크 미리보기 이미지(검정 배경 정사각형 512px) |
| `favicon-32.png`, `apple-touch-icon.png` | 탭·홈 화면 아이콘 |
| `tools/make_icons.py` | 원본에서 og-image와 아이콘을 다시 만드는 스크립트 |
| `tools/make_brand_assets.py` | 원본에서 투명 마크·워드마크와 `nv-brand.js`를 다시 만드는 스크립트 |

빌드 과정은 없습니다. GitHub Pages가 저장소 루트를 그대로 서빙합니다.

```bash
python tools/make_icons.py <클럽마크 원본.png> .
python tools/make_brand_assets.py <클럽마크 원본.png> .
```
