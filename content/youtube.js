// YouTube 어댑터: DOM → 공통 스키마(Doc, Comment[])
// 선택자는 YouTube 개편 시 깨질 수 있으므로 이 파일에만 모아둔다.
(function () {
  const WV = globalThis.__wvParse; // content/parse.js
  // 다시 주입될 수 있다(확장을 새로 고친 뒤 영상 탭을 새로고침하지 않은 경우 등).
  // 예전에는 '이미 있음' 표시만 보고 그냥 끝내서, 죽은 옛 리스너만 남아 응답이 없었다 → 옛 리스너를 떼고 새로 단다.
  try { if (globalThis.__WV_YT_LISTENER__) chrome.runtime.onMessage.removeListener(globalThis.__WV_YT_LISTENER__); } catch { /* 옛 문맥이 이미 무효 */ }
  const SEL = {
    title: "ytd-watch-metadata h1, h1.ytd-watch-metadata, #title h1",
    channel: "ytd-watch-metadata #channel-name a, #owner #channel-name a",
    description: "ytd-watch-metadata #description-inline-expander, #description",
    thread: "ytd-comment-thread-renderer",
    // 신형(ytd-comment-view-model) / 구형(ytd-comment-renderer) 모두 대응
    comment: "ytd-comment-view-model, ytd-comment-renderer",
    author: "#author-text",
    content: "#content-text",
    likes: "#vote-count-middle",
    time: "#published-time-text a, #published-time-text, .published-time-text a",
    replyButton: "#more-replies button, #more-replies",
  };

  function videoId() {
    return new URL(location.href).searchParams.get("v");
  }

  /** @param {(key:string)=>number} serial 댓글 번호를 못 읽었을 때 쓸 순번 (같은 댓글이면 같은 값) */
  function parseComment(el, docId, parentId, serial) {
    const timeEl = el.querySelector(SEL.time);
    const href = timeEl && (timeEl.getAttribute("href") || timeEl.querySelector("a")?.getAttribute("href"));
    const lc = href ? new URL(href, location.origin).searchParams.get("lc") : null;
    const authorEl = el.querySelector(SEL.author);
    const authorHref = authorEl?.getAttribute("href") || authorEl?.querySelector("a")?.getAttribute("href") || "";
    const timeRaw = WV.text(timeEl);
    const t = WV.parseRelativeTime(timeRaw);
    const text = WV.text(el.querySelector(SEL.content));
    return {
      // 예비 id에는 작성자 이름과 본문을 넣지 않는다: id는 이름을 가리고 내려받은 파일에도 남는다
      id: lc || `${docId}:dom:${serial(`${parentId || "root"}:${text.slice(0, 24)}:${WV.text(authorEl)}`)}`,
      docId,
      parentId: parentId || null,
      author: WV.text(authorEl),
      authorId: authorHref.replace(/^\//, "") || null,
      text,
      likes: WV.parseCount(WV.text(el.querySelector(SEL.likes))),
      createdAtRaw: timeRaw,
      createdAtApprox: t.approx,
      edited: t.edited,
      meta: {},
    };
  }

  function extract() {
    const doc = docMeta();
    doc.meta.collection = { method: "dom" };

    const comments = [];
    const seen = new Set();
    const serials = new Map();
    const serial = (key) => { if (!serials.has(key)) serials.set(key, serials.size + 1); return serials.get(key); };
    document.querySelectorAll(SEL.thread).forEach((thread) => {
      const nodes = thread.querySelectorAll(SEL.comment);
      if (!nodes.length) return;
      const top = parseComment(nodes[0], doc.id, null, serial);
      const replyRaw = WV.text(thread.querySelector(SEL.replyButton));
      top.meta.replyCount = WV.parseCount((replyRaw.match(/[\d.,]+\s*(천|만|K|M)?/i) || [""])[0]);
      if (!seen.has(top.id)) { seen.add(top.id); comments.push(top); }
      // 펼쳐진 답글만 수집 (M0에서는 자동으로 펼치지 않음)
      for (let i = 1; i < nodes.length; i++) {
        const r = parseComment(nodes[i], doc.id, top.id, serial);
        if (!seen.has(r.id)) { seen.add(r.id); comments.push(r); }
      }
    });
    return { doc, comments };
  }

  // ---- 전체 댓글 수집: YouTube 웹이 쓰는 내부 API(youtubei/v1/next)를 같은 출처에서 호출 ----
  // 중지 표시와 실행 번호. 새 수집을 시작하면 이전 실행(예: 중지 뒤 물러나 쉬던 것)은 번호가 달라져 깨어나도 더 보내지 않고, 진행 메시지도 내지 않는다.
  let cancelled = false, runSeq = 0;

  function docMeta() {
    const id = videoId();
    return {
      id: `youtube:${id}`,
      site: "youtube",
      url: location.href,
      title: WV.text(document.querySelector(SEL.title)) || document.title,
      author: WV.text(document.querySelector(SEL.channel)),
      publishedAt: null,
      text: WV.text(document.querySelector(SEL.description)).slice(0, 5000),
      meta: { videoId: id },
      extractedAt: new Date().toISOString(),
    };
  }

  async function callNext(endpoint, cfg) {
    const url = new URL(endpoint.commandMetadata?.webCommandMetadata?.apiUrl || "/youtubei/v1/next", location.origin);
    if (cfg.INNERTUBE_API_KEY) url.searchParams.set("key", cfg.INNERTUBE_API_KEY);
    url.searchParams.set("prettyPrint", "false");
    const res = await fetch(url, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-YouTube-Client-Name": String(cfg.INNERTUBE_CONTEXT_CLIENT_NAME || 1),
        "X-YouTube-Client-Version": cfg.INNERTUBE_CLIENT_VERSION || cfg.INNERTUBE_CONTEXT?.client?.clientVersion || "",
      },
      body: JSON.stringify({ context: cfg.INNERTUBE_CONTEXT, continuation: endpoint.continuationCommand.token }),
    });
    if (!res.ok) throw Object.assign(new Error(`YouTube 응답 오류 ${res.status}`), { status: res.status }); // 429·5xx면 물러났다가 다시 (WV.withBackoff)
    return res.json();
  }

  /**
   * @param {{max:number, sort:"random"|"top"|"new"|"mix", includeReplies:boolean}} opts
   */
  async function collectAll({ max = 1000, sort = "top", includeReplies = true } = {}) {
    cancelled = false;
    const run = ++runSeq;
    const stopped = () => cancelled || run !== runSeq;
    const doc = docMeta();
    const progress = (count, total, phase = "") => { if (run === runSeq) chrome.runtime.sendMessage({ type: "WV_PROGRESS", count, total, phase }).catch(() => {}); };

    const watch = await fetch(`/watch?v=${encodeURIComponent(doc.meta.videoId)}`, { credentials: "same-origin" });
    if (watch.status >= 400) throw Object.assign(new Error(`YouTube 응답 오류 ${watch.status}`), { status: watch.status });
    const html = await watch.text();
    const { cfg, data } = WV.parseWatchHtml(html);
    if (!cfg.INNERTUBE_CONTEXT || !data) throw new Error("YouTube 설정을 읽지 못했어요.");
    const fresh = WV.parseWatchMeta(html);
    if (fresh.title) doc.title = fresh.title;
    if (fresh.channel) doc.author = fresh.channel;
    if (fresh.description) doc.text = fresh.description.slice(0, 5000);

    // 댓글 섹션 → 정렬 메뉴(인기/최신) endpoint
    const section = [...WV.searchDict(data, "itemSectionRenderer")].find((s) => WV.first(s, "continuationItemRenderer"));
    if (!section) throw new Error("댓글이 꺼져 있거나 찾을 수 없어요.");
    const request = (ep) => WV.withBackoff(() => callNext(ep, cfg), { stop: stopped });
    const first = await request(WV.first(WV.first(section, "continuationItemRenderer"), "continuationEndpoint"));
    const sortItems = WV.first(first, "sortFilterSubMenuRenderer")?.subMenuItems || [];
    const comments = [];
    const seen = new Set();
    let total = null;
    let complete = true;
    let pool = null, limited = false, noReplies = false;

    // 한 가지 정렬로 limit 개까지 모은다. 물러났다 다시 해도 막히면 모은 것까지로 끝낸다(limited). 하나도 못 모았으면 던진다 → 화면 댓글로 대체
    async function drain(sortEndpoint, limit) {
      const queue = [];
      let pending = sortEndpoint ? null : first; // 정렬 메뉴가 없으면 첫 응답부터 바로 사용
      if (sortEndpoint) queue.push(sortEndpoint);
      while ((pending || queue.length) && comments.length < limit && !stopped()) {
        const ep = pending ? null : queue.shift();
        let resp = pending;
        pending = null;
        if (!resp) {
          try { resp = await request(ep); }
          catch (e) {
            if (!comments.length) throw e;
            limited = !stopped(); // 쉬는 동안 중지했으면 '요청 제한'이 아니라 '중지'
            complete = false;
            return;
          }
        }
        const r = WV.parseInnertubeComments(resp, doc.id, { includeReplies });
        if (r.error && !comments.length) throw new Error(r.error);
        if (r.total) total = r.total;
        for (const c of r.comments) {
          if (seen.has(c.id) || comments.length >= limit) continue;
          seen.add(c.id);
          comments.push(c);
        }
        queue.unshift(...r.replies); // 답글을 먼저 받아 스레드를 붙여서 수집
        queue.push(...r.next);
        progress(comments.length, total);
        await WV.sleep(120); // 서버 부담 줄이기
      }
      if (queue.length || stopped()) complete = false;
    }

    if (sort === "random" && sortItems.length >= 2) {
      // 고르게 무작위: 최신순(좋아요와 무관한 순서)으로 원댓글 후보를 뽑을 수의 3배까지 훑은 뒤, 씨앗이 정해진 무작위로 뽑는다(WV.sampleRandom).
      // 후보가 영상의 모든 원댓글을 덮으면 전체에서 균등 추출이고, 댓글이 아주 많으면 '최근 후보 중 균등 추출'이 된다.
      const page = async (ep, replies) => WV.parseInnertubeComments(await callNext(ep, cfg), doc.id, { includeReplies: replies || includeReplies });
      const r = await WV.sampleRandom({
        start: sortItems[1].serviceEndpoint, page, max, seed: doc.meta.videoId, includeReplies,
        concurrency: 3, minGapMs: 100, isCancelled: stopped,
        onProgress: (n, t, phase) => progress(n, t, phase),
      });
      comments.push(...r.comments);
      total = r.total ?? total;
      pool = r.pool;
      complete = r.complete;
      limited = r.limited;
      noReplies = r.noReplies;
    } else if (sort === "mix" && sortItems.length >= 2) {
      // 인기순 절반 + 최신순 절반: 좋아요 많은 댓글 쪽으로만 치우치지 않게
      await drain(sortItems[0].serviceEndpoint, Math.ceil(max / 2));
      const topDone = complete;
      complete = true;
      if (!topDone && !limited && !stopped()) await drain(sortItems[1].serviceEndpoint, max);
      else complete = topDone;
    } else {
      await drain(sortItems[sort === "new" ? 1 : 0]?.serviceEndpoint, max);
    }
    doc.meta.totalComments = total;
    doc.meta.collection = { method: "innertube", sort, includeReplies, cancelled: stopped(), complete, pool, limited, noReplies };
    return { doc, comments };
  }

  // ---- 댓글의 실제 위치로 이동 (페이지를 다시 열지 않는다) ----
  let findCancelled = false;

  function highlight(el) {
    // 길어서 접힌 댓글이면 "자세히 보기"를 눌러 펼친다
    const more = el.querySelector("#more:not([hidden]), tp-yt-paper-button#more:not([hidden]), .more-button:not([hidden])");
    if (more && more.offsetParent !== null) more.click();
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.style.transition = "outline-color .4s";
    el.style.outline = "3px solid #3D6BFF";
    el.style.outlineOffset = "6px";
    el.style.borderRadius = "8px";
    setTimeout(() => (el.style.outlineColor = "transparent"), 3000);
  }

  // 영상 아래 댓글 영역. 넓은 화면의 숨은 댓글 패널(engagement panel)과 섞이지 않게 id까지 맞춘다.
  const COMMENTS = "ytd-comments#comments";
  /** 실제로 보이는가: display:none·visibility:hidden·투명·크기 0을 모두 거른다 */
  function isShown(el) {
    if (!el.getClientRects().length) return false;
    if (typeof el.checkVisibility === "function" && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  /** 화면에 보이고 lc 값이 정확히 일치하는 댓글 요소 (접두어만 같은 답글 링크에 속지 않게 값 비교) */
  function findCommentEl(id) {
    for (const a of document.querySelectorAll(`${COMMENTS} a[href*="lc="]`)) {
      let lc = null;
      try { lc = new URL(a.getAttribute("href"), location.origin).searchParams.get("lc"); } catch { /* 무시 */ }
      // 숨은 댓글 패널(넓은 화면의 engagement panel)에도 같은 댓글이 있을 수 있다 → 화면에 보이는 것만
      if (lc === id) { const el = a.closest(SEL.comment); if (el && isShown(el)) return el; }
    }
    return null;
  }

  const topThreads = () => document.querySelectorAll(`${COMMENTS} ytd-comment-thread-renderer`).length;
  const say = (text) => chrome.runtime.sendMessage({ type: "WV_FIND_PROGRESS", text }).catch(() => {});

  /**
   * YouTube 내부 이동(yt-navigate) 직후: 영상 위치를 되돌리고, 댓글 영역 맨 위에 뜨는 '하이라이트 댓글/답글'을 기다렸다가 강조한다.
   * 페이지는 새로고침되지 않는다. (실제 페이지에서 2~3초 안에 뜨는 것을 확인)
   */
  async function waitForLinked({ id, t = 0, paused = false, timeoutMs = 15000 }) {
    findCancelled = false;
    const deadline = Date.now() + timeoutMs;
    let restored = false;
    await WV.sleep(400);
    while (Date.now() < deadline && !findCancelled) {
      const v = document.querySelector("video");
      // 내부 이동을 하면 영상이 처음부터 다시 시작한다 → 보던 위치로 되돌린다
      const ad = !!document.querySelector(".html5-video-player.ad-showing"); // 광고가 나오는 동안에는 위치를 되돌릴 수 없다
      if (!restored && !ad && v && v.readyState >= 1 && t > 3 && v.currentTime < t - 2) {
        try { v.currentTime = t; if (paused) v.pause(); restored = true; } catch { /* 무시 */ }
      }
      const section = document.querySelector(COMMENTS);
      const el = findCommentEl(id);
      if (el) {
        highlight(el);
        return { ok: true };
      }
      if (section && !document.querySelector(`${COMMENTS} ytd-comment-thread-renderer`)) section.scrollIntoView({ block: "start" }); // 댓글은 화면 근처에 와야 불러온다
      await WV.sleep(250);
    }
    return { ok: false, reason: findCancelled ? "찾기를 멈췄어요." : "댓글이 뜨지 않았어요. 삭제됐거나 숨겨진 댓글일 수 있어요." };
  }

  /**
   * (예비 방법) 내부 이동을 쓸 수 없을 때만: 댓글 영역을 내려가며 찾는다. 느리다.
   * 1) 이미 있으면 바로 이동  2) 없으면 댓글 영역을 내려가며 원댓글(또는 그 댓글)을 불러옴
   * 3) 답글이면 스레드의 "답글 N개"와 "답글 더보기"를 눌러 가며 찾음
   */
  async function locateComment(id, parentId, { timeoutMs = 60000 } = {}) {
    findCancelled = false;
    let el = findCommentEl(id);
    if (el) { highlight(el); return { ok: true }; }

    const section = document.querySelector(COMMENTS);
    if (!section) return { ok: false, reason: "이 페이지에서 댓글 영역을 찾지 못했어요." };
    section.scrollIntoView({ block: "start" });
    const deadline = Date.now() + timeoutMs;
    const anchorId = parentId || id;
    let thread = null, last = -1, idle = 0;

    while (Date.now() < deadline && !findCancelled) {
      el = findCommentEl(id);
      if (el) { highlight(el); return { ok: true }; }
      const anchor = findCommentEl(anchorId);
      if (anchor) { thread = anchor.closest("ytd-comment-thread-renderer"); break; }
      const n = topThreads();
      idle = n === last ? idle + 1 : 0;
      last = n;
      if (idle >= 10) break; // 더 불러올 댓글이 없음
      say(`페이지에서 댓글을 찾는 중 (${n.toLocaleString()}개까지 불러옴)`);
      const conts = [...section.querySelectorAll("ytd-continuation-item-renderer")].filter((c) => !c.closest("ytd-comment-replies-renderer"));
      const target = conts.pop() || section.querySelector("ytd-comment-thread-renderer:last-of-type") || section;
      target.scrollIntoView({ block: "center" });
      await WV.sleep(650);
    }

    if (parentId && thread && !findCancelled) {
      say("답글을 펼치는 중");
      thread.scrollIntoView({ block: "center" });
      const replyCount = () => thread.querySelectorAll("ytd-comment-replies-renderer ytd-comment-view-model, ytd-comment-replies-renderer ytd-comment-renderer").length;
      if (replyCount() === 0) {
        thread.querySelector("#more-replies button, #more-replies-sub-thread button, ytd-comment-replies-renderer #expander button")?.click();
        await WV.sleep(900);
      }
      let lastR = -1, idleR = 0;
      while (Date.now() < deadline && !findCancelled) {
        el = findCommentEl(id);
        if (el) { highlight(el); return { ok: true }; }
        const moreBtn = thread.querySelector("ytd-comment-replies-renderer ytd-continuation-item-renderer button");
        if (moreBtn) { moreBtn.scrollIntoView({ block: "center" }); moreBtn.click(); }
        const r = replyCount();
        idleR = r === lastR && !moreBtn ? idleR + 1 : 0;
        lastR = r;
        if (idleR >= 6) break;
        say(`답글을 펼치는 중 (${r}개 확인)`);
        await WV.sleep(700);
      }
    }
    if (findCancelled) return { ok: false, reason: "찾기를 멈췄어요." };
    return { ok: false, reason: Date.now() >= deadline ? "시간 안에 찾지 못했어요. 댓글이 아주 아래쪽에 있을 수 있어요." : "페이지에서 이 댓글을 찾지 못했어요. 삭제됐거나 정렬 방식에 따라 보이지 않을 수 있어요." };
  }

  // 개발·점검용 (background.js 참고)
  const devOpen = () => { if (location.hash === "#wv-dev-open") { history.replaceState(history.state, "", location.href.replace(/#wv-dev-open$/, "")); chrome.runtime.sendMessage({ type: "WV_DEV_OPEN" }).catch(() => {}); } };
  window.addEventListener("hashchange", devOpen);
  devOpen();

  const BRIDGE_V = 3; // content/page-bridge.js 의 V와 같아야 한다 (tests/run.mjs가 검사)
  /** 페이지 쪽 다리(page-bridge.js)에 부탁하고 답을 기다린다. 다리가 없으면 "timeout". */
  function askBridge(name, payload, timeoutMs) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (v) => { if (done) return; done = true; document.removeEventListener(`${name}-ack`, onAck); resolve(v); };
      const onAck = (ev) => finish(String(ev.detail));
      document.addEventListener(`${name}-ack`, onAck);
      document.dispatchEvent(new CustomEvent(name, { detail: JSON.stringify(payload) }));
      setTimeout(() => finish("timeout"), timeoutMs);
    });
  }

  /** 댓글이 화면(DOM)에 나타날 때까지 기다렸다가 강조 */
  async function waitAndHighlight(id, timeoutMs) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end && !findCancelled) {
      const el = findCommentEl(id);
      if (el) { highlight(el); return true; }
      await WV.sleep(200);
    }
    return false;
  }

  /**
   * 댓글 열기. 빠르고 영상에 영향이 없는 방법부터 차례로 시도한다.
   *  1) 이미 화면에 있음 → 바로 이동
   *  2) 댓글 영역만 다시 불러와 '하이라이트 댓글'로 띄움 (영상 계속 재생, 1~2초)
   *  3) YouTube 내부 이동 (영상이 다시 불러와지고 광고가 나올 수 있음)
   *  4) 안 되면 패널에 알려 다른 길(스크롤 탐색)을 쓰게 한다
   */
  async function openComment(id) {
    findCancelled = false;
    let el = findCommentEl(id);
    if (el) { highlight(el); return { ok: true, via: "화면에 있던 댓글" }; }
    const section = document.querySelector(COMMENTS);
    if (!section) return { ok: false, reason: "이 페이지에서 댓글 영역을 찾지 못했어요." };
    section.scrollIntoView({ block: "start" }); // 댓글 영역이 화면에 와야 YouTube가 댓글과 정렬 버튼을 불러온다
    say("댓글 영역에서 그 댓글을 불러오는 중");
    const shown = await askBridge(`wv-show-comment-v${BRIDGE_V}`, { videoId: videoId(), id }, 14000);
    if (shown === "ok" && (await waitAndHighlight(id, 10000))) return { ok: true, via: "댓글 영역만 다시 불러옴" };
    if (findCancelled) return { ok: false, reason: "찾기를 멈췄어요." };
    const v = document.querySelector("video");
    const t = v ? v.currentTime : 0, paused = v ? v.paused : true;
    const nav = await askBridge(`wv-navigate-v${BRIDGE_V}`, { videoId: videoId(), id }, 600);
    if (nav === "ok") { const r = await waitForLinked({ id, t, paused }); return { ...r, via: "YouTube 내부 이동", detail: shown }; }
    return { ok: false, need: "navigate", t, paused, detail: `${shown}/${nav}` };
  }

  const listener = (msg, _sender, sendResponse) => {
    if (!/youtube\.com\/watch/.test(location.href)) {
      sendResponse({ ok: false, error: "YouTube 영상 페이지(/watch)에서 실행하세요." });
      return;
    }
    if (msg.type === "WV_FOCUS") {
      openComment(msg.id).then(sendResponse, (e) => sendResponse({ ok: false, reason: String(e.message || e) }));
      return true;
    } else if (msg.type === "WV_FOCUS_WAIT") {
      waitForLinked(msg).then(sendResponse, (e) => sendResponse({ ok: false, reason: String(e.message || e) }));
      return true;
    } else if (msg.type === "WV_FOCUS_SCAN") {
      locateComment(msg.id, msg.parentId).then(sendResponse, (e) => sendResponse({ ok: false, reason: String(e.message || e) }));
      return true; // 비동기 응답
    } else if (msg.type === "WV_FIND_CANCEL") {
      findCancelled = true;
      sendResponse({ ok: true });
    } else if (msg.type === "WV_EXTRACT" || msg.type === "WV_COLLECT_ALL") {
      // deliver(작업 번호)가 있으면 바로 '시작함'만 답하고, 다 모은 응답은 확장 쪽(offscreen 분석 문서)으로 따로 보낸다.
      // 그래야 요청한 팝업이 중간에 닫혀도 결과가 분석으로 이어진다.
      // 모으는 동안 통로를 열어 둔다: 새로고침 등으로 이 페이지가 사라지면 통로가 끊겨 offscreen이 작업을 실패로 끝낸다. 응답이 전해진 뒤에 닫는다.
      const port = msg.deliver ? chrome.runtime.connect({ name: `wv-collect:${msg.deliver}` }) : null;
      const reply = msg.deliver ? (r) => chrome.runtime.sendMessage({ type: "WV_COLLECTED", job: msg.deliver, reply: r }).catch(() => {}).finally(() => port.disconnect()) : sendResponse;
      if (msg.deliver) sendResponse({ ok: true, started: true });
      if (msg.type === "WV_EXTRACT") {
        try { reply({ ok: true, data: extract() }); }
        catch (e) { reply({ ok: false, error: String(e) }); }
        return;
      }
      collectAll(msg.options).then(
        (data) => reply({ ok: true, data }),
        (e) => {
          // 내부 API가 실패하면 화면에 보이는 댓글로 대체. refused: YouTube가 요청을 거절함(상태 번호가 있음) → 화면에도 댓글이 없으면 그 까닭을 알린다
          try { reply({ ok: true, data: extract(), fallback: String(e.message || e), refused: !!e.status && !cancelled }); }
          catch { reply({ ok: false, error: String(e.message || e) }); }
        }
      );
      return !msg.deliver; // 비동기 응답 (deliver면 이미 답함)
    } else if (msg.type === "WV_CANCEL") {
      cancelled = true;
      sendResponse({ ok: true });
    }
  };
  globalThis.__WV_YT_LISTENER__ = listener;
  chrome.runtime.onMessage.addListener(listener);
})();
