# CLAUDE.md — web_visualizer

## 목표
웹 문서(YouTube, 구글 문서, 커뮤니티)와 댓글을 시각화해 문서 성격 파악 + 댓글 조작 의심 신호와 실제 반응 구분. 옵시디언 그래프 뷰의 웹 버전.

## 방향 (2026-11-24 결정)
- **저장하지 않는다.** 문서/댓글/임베딩은 메모리에만(분석 결과는 offscreen 문서의 탭별 메모리, 화면은 패널·팝업 메모리). IndexedDB·storage 권한 쓰지 않음. 탭을 닫거나 다른 영상으로 가면 분석 문서의 결과를 지운다. 이미 열려 있는 창은 닫을 때까지 그 결과와 '영상 간' 비교용 작성자 이름을 메모리에 둔다.
- **임베딩 우선, 속도 우선.** 임계값 변경 등 UI 조작은 임베딩 재계산 없이 캐시된 top-k 이웃으로 처리.
- **역할 분리 (v0.2)**: 문구 임베딩(n-gram 해싱) = 복붙·템플릿 의심 신호 / 의미 임베딩(자동: Bekko a25m, GPU 있으면 GPU로 — 검증 세트 근거 `docs/validation.md` / 선택 EmbeddingGemma-300M·Qwen3-Embedding-0.6B) = 지도 배치·주제 묶음. 의미 모델 실패 시 문구 임베딩으로 대체.
- **설치는 릴리스 zip 하나로.** main 푸시 → GitHub Actions가 vendor 포함 zip을 `latest-build` 릴리스에 올림.

## 현재 상태
- 현재 판: v1.0.2 (전체 재검토 고침판, 스토어 제출 전). 스토어에 낸 판은 v1.0.1이다(제출 안내 `docs/store/SUBMIT.md`). 판마다 바뀐 것과 까닭은 `docs/history.md`에 있다. 옛 결정의 까닭이 필요할 때만 연다.
- 다음: 공개 데이터 보정(데이터 21GB parquet → 변환 필요), 욕설·별명 키워드를 가릴지 결정
- M3 사이트 어댑터 추가 (네이버 뉴스, 커뮤니티 1곳, 일반 기사)

## 참고
- 확장 메시지: 패널 → `WV_OFFSCREEN_ENSURE`(서비스 워커가 문서 만듦) → `WV_JOB_START` → content `WV_COLLECT_ALL{deliver}` → content `WV_COLLECTED` → offscreen 분석 → `WV_JOB_UPDATE` 알림 → 패널 `WV_JOB_GET`. offscreen 문서는 `chrome.runtime`만 쓸 수 있어 탭 닫힘·주소 변경은 서비스 워커가 `WV_JOB_DROP`/`WV_JOB_URL`로 알린다.
- 팝업 점검: headless Edge에서도 서비스 워커의 `chrome.action.openPopup()`으로 진짜 팝업이 열린다(`qa/2026-12-02/tools/real.mjs`). `--load-extension` 확장은 개발자 모드가 꺼진 프로필에서 재시작하면 Edge가 꺼 버리므로 시험 프로필은 개발자 모드를 켠다.
- 댓글 열기 순서: 화면에 있음 → `wv-show-comment`(댓글 영역만 다시 불러오기, 기본) → `wv-navigate`(YouTube 내부 이동, 광고 위험) → 패널의 MAIN world 실행 → 스크롤 탐색. 주소를 바꿔 popstate를 쏘는 방법은 전체 새로고침이 되므로 쓰지 않는다.
- 개발·점검: 영상 주소 끝에 `#wv-dev-open` 을 붙이면 '크게 보기'가 같은 탭 묶음에 열린다 (자동화 도구로 화면 점검용).
- 주제는 k-평균(lib/cluster.js)에서 커뮤니티로 바꿨다. k-평균은 이웃 찾기의 구역 나누기에만 쓴다.
- 객관성 기준: `docs/objectivity.md` / 신호 계산·참고 연구: `docs/signals.md`
- 다리(`content/page-bridge.js`)를 고치면 판 번호를 함께 올린다. 업데이트 전에 열린 탭의 옛 다리가 답하지 않게 하려는 것이다.
- manifest의 메인 월드 항목에 `parse.js`를 넣어도 Edge에서는 들어가지 않는다. 다리는 부를 때 찾는다.
- 뒤에 있는 탭은 화면 갱신(rAF)이 초당 2번이라 지도가 자리를 못 잡는다. 스크린샷은 앞 탭(headless)에서 찍는다(`scripts/store-shots/`).
- 시험 창은 최소화하거나 headless로 띄운다. 사용자 화면에 뜨지 않게 하려는 것이다.
- 겹침 기준과 지도 상수는 검증 세트 30개 영상으로 정했다(`docs/validation.md`). 바꾸려면 같은 세트로 다시 잰다.
- `docs/handoff/`의 `GUIDELINES.md`와 `FIRST_PROMPT.md`는 v0.8.0 때의 기록이다. 지금 지침으로 쓰지 않는다. `SOUL.md`는 같은 때의 오케스트레이터 소개 글이다.
- YouTube 전체 수집: `content/youtube.js` `collectAll` (watch HTML의 ytcfg/ytInitialData → youtubei/v1/next continuation). 응답 파서는 `content/parse.js` `parseInnertubeComments` (테스트 있음)

## 객관성 (가장 우선하는 규칙)
- 의심 점수 항목에 어조·주장·대상을 넣지 않는다. 행동·구조만 (`lib/weights.js`). 지도 배치에도 넣지 않는다.
- 평가 표현 사전(`lib/tone.js`)에는 인물·정당·국가 이름이나 특정 대상 전용 멸칭을 넣지 않는다.
- 새 신호를 만들면: 점수는 `parts[]`의 합, 근거 부족 시 보류, 자연 반복 고려, 바꿔 넣기 테스트 추가.
- 가중치를 특정 영상에 맞추지 않는다. 바꾸려면 fixtures 검증 세트로.
- 작성자 이름은 기본 가림, 출신·성향 추정 금지.

## UI 원칙
- 패널은 밝고 조용하게. 지도는 밝은 배경 기본(어둡게 전환 가능). 글꼴 Pretendard(OFL, vendor/fonts). 색·간격 토큰은 `sidepanel.css` `:root`.
- 문구는 사용자 입장의 쉬운 말. 버튼 이름은 누르면 일어나는 일 그대로.
- `sidepanel.html`은 사이드 패널과 '크게 보기' 탭(`?tab=<id>`) 겸용. 820px 이상이면 지도 | 목록 2단.

## 규칙
- 사이트별 코드는 `content/<site>.js` 어댑터에만. 출력은 공통 스키마(Doc, Comment[]).
- 분석/임베딩은 `lib/` 에서 사이트 무관하게. 새 함수에는 `tests/run.mjs`에 테스트 추가. 패널 스크립트를 고치면 `tests/panel-smoke.mjs`가 통과해야 한다.
- "조작" 판정 문구 금지 → "의심 신호 점수 + 근거"로 표시.
- 원격 코드 로드 금지(MV3). 외부 라이브러리는 `vendor/`로 복사해 번들.
- 실제 사이트 대신 `fixtures/*.json` 으로 분석 개발. 실제 댓글 원문·작성자는 커밋하지 않는다(`fixtures/set/`, gitignore).
- 코드를 바꾸면 확장(↻)과 YouTube 탭을 둘 다 새로고침한다. 탭을 새로고침하지 않으면 페이지 쪽 코드가 바뀌지 않는다.
- 판은 `manifest.json`과 `package.json`을 함께 올리고 `docs/history.md`에 한 줄을 더한다.
- 한 커밋에 한 목적. 제목은 영어 한 줄, 본문에 까닭을 적는다.
- 스토어 문구에 다른 회사 이름이나 로고를 보증처럼 쓰지 않는다. YouTube는 사실을 적을 때만 쓴다.

## 공통 스키마
Doc { id, site, url, title, author, publishedAt, text, meta, extractedAt }
Comment { id, docId, parentId, author, authorId, text, likes, createdAtRaw, createdAtApprox, edited, meta }
