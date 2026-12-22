# 크롬 웹 스토어 제출 따라 하기

붙여 넣을 문구는 모두 [listing.md](listing.md)에 있습니다. 개발자 등록(1회 등록비)은 끝났다고 보고 그다음부터 적습니다.

## 1.0.1 재제출 (2026-12-21, Blue Argon 경고 대응)

스토어가 1.0.0에 '원격 호스팅 코드 포함' 경고를 보냈습니다. 30일 안에 새 판이 **승인**되어야 등록정보가 남습니다. 심사 기간이 있으니 빨리 냅니다. 이미 있는 항목을 고치는 것이라 아래 2절(새 항목 만들기)은 건너뜁니다.

1. 올릴 파일: `D:\side_project\web_visualizer\dist\web-visualizer-store-1.0.1.zip`
   - 1.0.1은 2026-12-21에 main에 병합됐습니다. 2026-12-22의 GitHub 릴리스(v1.0.1, build 41) `web-visualizer-store.zip`과 견주면 파일 49개가 같고, 20개에서 줄바꿈 문자만 다릅니다. 1.0.2가 main에 올라가기 전까지는 둘 중 무엇을 올려도 됩니다. 올라간 뒤의 GitHub zip은 1.0.2이므로 1.0.1 자리에는 위의 로컬 zip만 씁니다.
   - 그 뒤 main에 확장 코드가 더 들어가면 GitHub zip은 판 번호가 같아도 내용이 달라집니다. 그때는 위의 로컬 zip을 쓰거나, 판을 올려 새로 냅니다.
2. https://chrome.google.com/webstore/devconsole → **Web Visualizer** 항목 → **패키지(Package)** 탭 → **새 패키지 업로드(Upload New Package)** → 위 zip. 버전이 1.0.1로 보이는지 확인합니다.
3. **개인정보 보호(Privacy practices)** 탭 → 원격 코드: **"아니요, 원격 코드를 사용하지 않습니다"**가 골라져 있는지 확인합니다. 다른 칸은 바뀐 것이 없습니다(권한·데이터 그대로).
4. **테스트 안내(Test instructions)** 탭 → **Additional instructions** 칸의 글을 [reviewer-note-1.0.1.txt](reviewer-note-1.0.1.txt)의 영어 글로 바꾸고 **Save changes**를 누릅니다(선택).
   - 이 칸은 500자까지입니다(공식 문서의 화면에 0/500으로 나옴). listing.md 8절 문구와 고친 내용을 함께 넣으면 넘으므로, 둘을 줄여 합친 글입니다.
   - 공식 문서에는 '무엇을 고쳤는지' 적는 전용 칸이 나오지 않습니다. 문서는 이 탭이 로그인 정보나 유료 계정이 필요한 항목에 쓸모가 있다고 설명합니다. 심사자가 이 설명을 꼭 읽는다는 근거는 없습니다. (https://developer.chrome.com/docs/webstore/cws-dashboard-test-instructions)
   - 이의 제기(**Appeal**)는 판정이 틀렸을 때 쓰는 길입니다. 이번 지적은 맞으므로 쓰지 않습니다.
5. **검토를 위해 제출(Submit for review)**. '검토 통과 후 자동 게시'는 켜 둡니다.
6. 제출한 날과 결과 메일을 확인합니다. 경고 기한이 다가오는데 답이 없으면 One Stop Support(https://support.google.com/chrome_webstore/contact/one_stop_support)로 묻습니다.

## 다음 판을 올릴 때

1. `manifest.json`과 `package.json`의 `version`을 함께 올리고 main에 push합니다. 스토어는 같은 버전 번호를 두 번 받지 않습니다.
2. GitHub Actions가 테스트와 원격 코드 검사를 거쳐 올린 zip을 받습니다: https://github.com/Spruce-tone/web_visualizer/releases/latest/download/web-visualizer-store.zip
3. 대시보드의 **Web Visualizer** 항목 → 패키지 탭 → 새 zip 업로드 → 제출.

zip을 로컬에서 만들 때:
```
npm install --ignore-scripts && npm run vendor && npm test
pwsh -Command "Compress-Archive -Path manifest.json,background.js,content,icons,lib,offscreen,sidepanel,vendor -DestinationPath dist/web-visualizer-store-<버전>.zip"
npm run check:store -- dist/web-visualizer-store-<버전>.zip   # 원격 코드 주소가 있으면 실패. 실패한 zip은 올리지 않는다
```

---

# 처음 등록할 때 (1.0.0 첫 제출, 2026-11-26 기록)

새 항목을 만들 때만 필요합니다. 이미 있는 항목에 새 판을 올릴 때는 위의 '다음 판을 올릴 때'를 봅니다.

## 0. 제출 전에 (Spruce 결정)
- [x] 버전: **1.0.0** (Spruce 결정).
- [ ] 영어 요약을 따로 보일지(`_locales` 추가 여부). 안 하면 요약은 한국어 하나.
- [ ] 개인정보 관행에서 '웹사이트 콘텐츠'를 밝힐지(권장, listing.md 7절).
- [x] 가격: **무료, 결제·광고 없음** (Spruce 결정). 수익을 내지 않습니다.
- [x] 공개 범위: **공개(Public)** (Spruce 결정). 다른 선택지: 링크가 있는 사람만(unlisted) / 비공개(지정한 사람만).

## 1. 올릴 zip 준비
manifest.json이 **zip 맨 위**에 있어야 합니다(폴더로 감싸면 거부됨).
- 가장 쉬운 길: main에 push하면 GitHub Actions가 Releases(`latest-build`)에 **`web-visualizer-store.zip`**을 함께 올립니다. 그것을 받습니다.
  `https://github.com/Spruce-tone/web_visualizer/releases/latest/download/web-visualizer-store.zip`
- 1.0.0 때 로컬에서 만든 것(원격 코드 경고를 받은 판이라 **다시 올리지 않음**): `D:\side_project\web_visualizer\dist\web-visualizer-store-1.0.0.zip` (약 10MB, 파일 49개: manifest.json, background.js, content/, icons/, lib/, offscreen/, sidepanel/, vendor/). 테스트·qa·fixtures·docs·scripts는 들어 있지 않습니다.
- 버전을 바꿨다면 zip도 새로 받아야 합니다(스토어는 같은 버전 번호를 두 번 받지 않음).

## 2. 새 항목 만들기
1. https://chrome.google.com/webstore/devconsole 에 개발자 계정으로 들어갑니다.
2. 계정(Account) 탭에서 먼저 확인: 연락 이메일 인증, 2단계 인증 켜짐, 판매자(trader) 여부 선언(개인 무료 배포면 보통 '판매자 아님').
3. **새 항목(New item)** → 1단계 zip 업로드.
4. 업로드가 끝나면 초안이 생기고 왼쪽에 탭이 보입니다: 패키지 / 스토어 등록정보 / 개인정보 보호 / 배포 / (테스트 안내).

## 3. 스토어 등록정보 (Store listing)
- 설명: listing.md 3절 한국어 붙여 넣기. 언어 추가(English) → 3절 English 붙여 넣기.
- 카테고리: 생산성 › 도구.
- 언어: 한국어.
- 그림: 아이콘 `icons/icon-128.png`, 스크린샷 `docs/store/screenshots/` 4장(1280×800), 작은 홍보 타일 `docs/store/promo-440x280.png`. (큰 홍보 타일·마키는 선택)
- 홈페이지·지원 URL: listing.md 1절.

## 4. 개인정보 보호 (Privacy)
- 단일 목적: listing.md 4절.
- 권한 사유: listing.md 5절 표의 칸마다(sidePanel, scripting, offscreen, 호스트 권한).
- 원격 코드: **아니요** (listing.md 6절).
- 데이터 사용: listing.md 7절대로 체크하고 확인 문구 세 개 체크.
- 개인정보처리방침 URL: `https://github.com/Spruce-tone/web_visualizer/blob/main/docs/privacy.md`
  - push한 뒤 이 주소가 열리는지 먼저 확인합니다(저장소가 공개여야 함).
  - 깔끔한 주소가 필요하면 GitHub Pages를 켤 수 있습니다: 저장소 Settings → Pages → Source를 `main` / `/docs`로 → 몇 분 뒤 `https://spruce-tone.github.io/web_visualizer/privacy.html`(또는 `/privacy`). 이 작업은 아직 하지 않았습니다.

## 5. 배포 (Distribution)
- 공개 범위: **공개(Public)**.
- 가격·결제: 크롬 웹 스토어에는 따로 '가격' 칸이 없고(스토어 결제 기능은 없어짐) 기본이 무료입니다. 결제나 광고를 묻는 칸·질문이 나오면 모두 **없음/아니요**로 답합니다. 확장 안에도 결제, 구독, 광고가 없습니다.
- 지역: 모든 지역(기본).
- (참고) 먼저 '링크가 있는 사람만(unlisted)'으로 올려 써 본 뒤 공개로 바꾸는 방법도 있지만, 이번에는 처음부터 공개로 냅니다.

## 6. 테스트 안내 (선택)
listing.md 8절 영어 문구를 붙여 넣습니다. 로그인이 필요 없는 확장이라 계정 정보는 주지 않아도 됩니다.

## 7. 검토 제출
- 오른쪽 위 **검토를 위해 제출(Submit for review)**.
- '검토 통과 후 자동 게시'를 끄면 통과 뒤 직접 게시 단추를 눌러야 합니다.
- **예상 기간**: 보통 며칠 안(대부분 사흘 안팎). 처음 내는 항목, 호스트 권한이 있는 항목, `offscreen`처럼 설명이 필요한 권한이 있으면 더 걸릴 수 있고, 길면 몇 주. 상태는 대시보드와 메일로 옵니다.
- 반려되면 메일에 이유(정책 번호)가 옵니다. 고친 뒤 **버전을 올려** 다시 올립니다.

## 선택 사항
- 라이선스 파일(LICENSE): **지금은 넣지 않음, 나중에 결정** (Spruce 결정. 나중에 수익화를 생각할 수 있어서). 없으면 남이 코드를 다시 쓸 권리는 정해지지 않으며, 스토어 등록·설치에는 상관없습니다.

## 8. 통과 뒤
- 스토어 주소를 README의 설치 칸(지금 '나중에 채울 자리')에 넣습니다.
- 다음 버전부터는 위의 '다음 판을 올릴 때'를 따릅니다.
- 사용자 설치본은 스토어가 자동 업데이트합니다. 옆 패널/팝업 선택은 업데이트 뒤에도 남습니다(확장 다시 불러오기로 확인, `qa/2026-12-02/REPORT.md`).

## 참고: 심사에서 볼 만한 점과 이미 맞춘 것
| 볼 만한 점 | 상태 |
|---|---|
| 원격 코드 금지(MV3) | 모든 JS·WASM은 `vendor/`에. 1.0.0에는 쓰지 않는 CDN 주소가 라이브러리 안에 남아 경고를 받음 → 1.0.1에서 지우고(`scripts/vendor-patch.mjs`) zip 검사를 넣음(`tests/store-package.mjs`). 모델 파일만 내려받음(데이터) |
| 최소 권한 | `activeTab` 뺌(0.12.1). 호스트 권한은 www.youtube.com 하나 |
| offscreen 사유 일치 | 이유 WORKERS, 실제로 Web Worker에서 계산(0.12.1) |
| 설치 경고 | "www.youtube.com에서 사용자의 데이터 읽기 및 변경" 하나(offscreen은 경고 없음) |
| 상표 | 이름·아이콘에 YouTube 등 다른 상표 없음. 설명에서 사실로만 씀 |
| 개인정보처리방침 | `docs/privacy.md` (한/영) |
| 사용자 데이터 | 기기 밖으로 안 보냄, 저장 안 함 |
