// 문구가 겹치는 댓글 묶음의 의심 신호.
// 객관성 기준 (docs/objectivity.md):
//  - 점수 항목은 행동·구조뿐. 어조·주장·대상은 들어가지 않는다.
//  - 자연스러운 반복(짧은 반응, 흔한 인사·요청·짧은 평가, 영상 인용, 타임스탬프, 참여 요청)은 먼저 걸러 점수를 내지 않는다.
//  - 근거가 부족하면(댓글 수가 적음, 시각이 거침) 점수를 내지 않고 '판단 보류'로 둔다.
//  - 점수는 항목별로 분해해 돌려준다. 같은 입력이면 항상 같은 결과.
import { normalizeForEmbed } from "./embed/hash.js";
import { DEFAULT_WEIGHTS } from "./weights.js";
import { sharedPhrases, normalize } from "./analyze.js";

// ---------- 흔한 반응 낱말 ----------
// 넣는 기준: 영상이 무엇이든 누구나 흔히 쓰는 짧은 인사·요청·평가 반응.
// 특정 사람·집단·정치·지역을 가리키는 말, 별명, 욕설은 넣지 않는다.

// 1) 반대쪽이 없는 말: 안부 인사, 그리고 양쪽 글에 똑같이 붙는 말("영상", "갑니다", "오늘도"). 반대쪽이 있는 말은 여기 넣지 않고 아래 2)·3)에 짝으로 넣는다.
export const NEUTRAL = `
갑니다 가요 항상 오늘도 영상 올려주셔서 건강하세요 행복하세요
first video this you so much`.split(/\s+/).filter(Boolean);

// 2) 평가. "칭찬/비난" 짝으로만 넣는다: 한쪽만 있으면 같은 구조의 묶음이 어조에 따라 점수를 받거나 안 받는다.
//    활용형도 손으로 적지 않고 양쪽에 같은 어미를 붙여 만든다 → 한쪽 활용형만 빠질 수 없다. 짝이 여럿인 낱말은 되풀이해 적는다.
export const VERDICT_PAIRS = {
  // 이름씨: 뒤에 NOUN_ENDINGS가 붙는다
  noun: "최고/최악 꿀잼/노잼 짱/별로 굿/별로 대박/폭망 명작/망작 감동/실망 응원/실망 훌륭/한심 완벽/엉망",
  // 풀이말: 네 꼴(좋아-요, 좋-다, 좋습-니다, 좋았-어요)을 적으면 ADJ_FORMS로 활용한다
  adj: `
좋아,좋,좋습,좋았/싫어,싫,싫습,싫었 괜찮아,괜찮,괜찮습,괜찮았/나빠,나쁘,나쁩,나빴
사랑해,사랑하,사랑합,사랑했/싫어해,싫어하,싫어합,싫어했 좋아해,좋아하,좋아합,좋아했/싫어해,싫어하,싫어합,싫어했
응원해,응원하,응원합,응원했/실망해,실망하,실망합,실망했
멋져,멋지,멋집,멋졌/역겨워,역겹,역겹습,역겨웠 멋있어,멋있,멋있습,멋있었/형편없어,형편없,형편없습,형편없었
훌륭해,훌륭하,훌륭합,훌륭했/한심해,한심하,한심합,한심했 대단해,대단하,대단합,대단했/한심해,한심하,한심합,한심했
예뻐,예쁘,예쁩,예뻤/이상해,이상하,이상합,이상했 귀여워,귀엽,귀엽습,귀여웠/징그러워,징그럽,징그럽습,징그러웠
재밌어,재밌,재밌습,재밌었/재미없어,재미없,재미없습,재미없었 재미있어,재미있,재미있습,재미있었/재미없어,재미없,재미없습,재미없었
흥미로워,흥미롭,흥미롭습,흥미로웠/지루해,지루하,지루합,지루했 신나,신나,신납,신났/지루해,지루하,지루합,지루했 신나,신나,신납,신났/짜증나,짜증나,짜증납,짜증났
완벽해,완벽하,완벽합,완벽했/허접해,허접하,허접합,허접했 유익해,유익하,유익합,유익했/쓸데없어,쓸데없,쓸데없습,쓸데없었
시원해,시원하,시원합,시원했/답답해,답답하,답답합,답답했 아름다워,아름답,아름답습,아름다웠/끔찍해,끔찍하,끔찍합,끔찍했`,
  en: `
good/bad great/terrible nice/boring fun/boring interesting/boring love/hate loved/hated like/dislike liked/disliked best/worst better/worse
awesome/awful amazing/horrible cool/dull wow/ugh funny/unfunny excellent/poor perfect/useless beautiful/hideous wonderful/disgusting brilliant/dreadful
impressive/disappointing impressed/disappointed fantastic/pathetic beautiful/ugly perfect/trash enjoyed/disliked greatest/worst`,
};

// 3) 요구·행동·인사. "응원 쪽/반대쪽" 짝으로만 넣는다(소유자 결정 2026-12-22: 양쪽 모두 점수를 내지 않는다).
//    붙여 쓴 꼴로 적는다. 글에서는 띄어 써도 찾는다("구독 취소하고", "keep it up").
//    신고·불매처럼 대상이 있는 집단행동을 부추기는 말은 넣지 않는다("구독 취소해 주세요"는 아래 CALL_PAIRS).
export const ACTION_PAIRS = {
  // 풀이말: adj와 같은 네 꼴
  verb: `
구독해,구독하,구독합,구독했/구독취소해,구독취소하,구독취소합,구독취소했 구독해,구독하,구독합,구독했/구독해지해,구독해지하,구독해지합,구독해지했
구독눌러,구독누르,구독누릅,구독눌렀/구독취소해,구독취소하,구독취소합,구독취소했 구독완료해,구독완료하,구독완료합,구독완료했/구독취소해,구독취소하,구독취소합,구독취소했 구독박아,구독박,구독박습,구독박았/구독끊어,구독끊,구독끊습,구독끊었
구독해,구독하,구독합,구독했/구독안해,구독안하,구독안합,구독안했 구독눌러,구독누르,구독누릅,구독눌렀/구독안눌러,구독안누르,구독안누릅,구독안눌렀
잘봐,잘보,잘봅,잘봤/괜히봐,괜히보,괜히봅,괜히봤 잘들어,잘듣,잘듣습,잘들었/괜히들어,괜히듣,괜히듣습,괜히들었
기다려,기다리,기다립,기다렸/지겨워,지겹,지겹습,지겨웠
감사해,감사하,감사합,감사했/유감이야,유감이,유감입,유감이었 고마워,고맙,고맙습,고마웠/유감이야,유감이,유감입,유감이었 축하해,축하하,축하합,축하했/유감이야,유감이,유감입,유감이었`,
  // 요구: "계속하(세요), 계속해(주세요), 계속합(시다)" 세 꼴
  ask: `
계속하,계속해,계속합/그만하,그만해,그만합 계속하,계속해,계속합/그만두,그만둬,그만둡 계속하,계속해,계속합/멈추,멈춰,멈춥
화이팅하,화이팅해,화이팅합/그만하,그만해,그만합 파이팅하,파이팅해,파이팅합/그만하,그만해,그만합 힘내,힘내,힘냅/반성하,반성해,반성합`,
  word: `
보고/안보고 보고갑니다/안보고갑니다 봤습니다/안봤습니다 봤어요/안봤어요 누르고/안누르고 박고/안박고
구독/구독취소 구독완료/구독취소 구독할게요/구독취소할게요 구독누를게요/구독취소할게요 구독박을게요/구독끊을게요
화이팅/그만하세요 파이팅/그만하세요 화이팅입니다/그만하세요 파이팅입니다/그만하세요 화이팅이에요/그만하세요 파이팅이에요/그만하세요
감사/유감 감사해요/유감이에요 감사드려요/유감이에요 감사드립니다/유감입니다 고마워요/유감이에요 축하/유감 축하해요/유감이에요 축하드려요/유감이에요 축하드립니다/유감입니다
수고하셨습니다/헛수고하셨습니다 수고하셨어요/헛수고하셨어요 수고하셨네요/헛수고하셨네요 고생하셨습니다/헛고생하셨습니다 고생하셨어요/헛고생하셨어요 고생하셨네요/헛고생하셨네요
thanks/shame thank/shame thanksalot/shameonyou thankyou/shameonyou thanksfor/shameon thankyoufor/shameonyoufor congrats/shame congratulations/shame congratson/shameon congratulationson/shameon
keep/stop keepitup/stopit keepup/stop keepgoing/stopit keepgoing/stopnow`,
};
// 남에게 구독·구독 취소를 부추기는 말. 흔한 말로 치지 않아 양쪽 모두 점수 대상으로 남는다. 낱말 수와 글자 수만 위와 같게 세어 갈리지 않게 한다.
export const CALL_PAIRS = {
  call: `
구독하,구독해,구독합/구독취소하,구독취소해,구독취소합 구독하,구독해,구독합/구독해지하,구독해지해,구독해지합 구독누르,구독눌러,구독누릅/구독취소하,구독취소해,구독취소합
구독박으,구독박아,구독박읍/구독끊으,구독끊어,구독끊읍`,
};
const ASK_FORMS = ([base, hae, hap]) => [...["세요", "십시오", "시길", "시죠", "자"].map((e) => base + e), ...["", "요", "라", "주세요", "주십시오", "주시길", "줘요", "줘"].map((e) => hae + e), `${hap}시다`];
const NOUN_ENDINGS = ["", ..."이에요 예요 에요 이예요 입니다 이네요 네요 이네 네 이다 다 이야 야 임 의 이었어요 였어요 이었습니다 였습니다 이었다 였다 할게요".split(" ")];
/** 이름꼴: 좋-음, 멋지-멋짐, 역겹(역겨웠)-역겨움 */
const nominal = (base, past) => {
  const end = (base.charCodeAt(base.length - 1) - 0xac00) % 28; // 끝소리 (0 없음, 17 ㅂ)
  if (end === 17 && past.endsWith("웠")) return past.slice(0, -1) + "움";
  return end ? base + "음" : base.slice(0, -1) + String.fromCharCode(base.charCodeAt(base.length - 1) + 16);
};
const ADJ_FORMS = ([yo, base, formal, past]) => [
  yo, `${yo}요`, ...["다", "네요", "네", "고", "지", "지만", "군요"].map((e) => base + e), `${formal}니다`, nominal(base, past), ...["어요", "어", "다", "습니다", "네요"].map((e) => past + e),
];
// 꾸미는 꼴(재밌는, 좋은, 귀여운, 좋았던)과 '-게' 꼴(좋게). 풀이말마다 "-는"과 "-ㄴ/은"을 다 붙인다: "좋는" 같은 없는 말은 글에 나오지 않으므로 해가 없다.
const withN = (base, past) => {
  const last = base.charCodeAt(base.length - 1), end = (last - 0xac00) % 28;
  if (end === 17 && past.endsWith("웠")) return past.slice(0, -1) + "운";
  return end ? base + "은" : base.slice(0, -1) + String.fromCharCode(last + 4);
};
const MODIFIER_FORMS = ([, base, , past]) => [`${base}는`, withN(base, past), `${past}던`, `${base}게`];
const NOUN_MODIFIERS = ["인", "이었던", "였던"];
/** 짝 하나 → [칭찬(응원) 쪽 낱말들, 비난(반대) 쪽 낱말들] (같은 순서, 같은 개수) */
export function expandPairs(pairs) {
  const adj = (w) => [...ADJ_FORMS(w.split(",")), ...MODIFIER_FORMS(w.split(","))], one = (w) => [w];
  const forms = { noun: (w) => [...NOUN_ENDINGS, ...NOUN_MODIFIERS].map((e) => w + e), adj, en: one, verb: adj, ask: (w) => ASK_FORMS(w.split(",")), call: (w) => ASK_FORMS(w.split(",")).filter((x) => ![w.split(",")[1], `${w.split(",")[1]}요`].includes(x)), word: one };
  return Object.entries(pairs).flatMap(([kind, list]) => list.split(/\s+/).filter(Boolean).map((p) => p.split("/").map((w) => forms[kind](w))));
}
const VERDICT = new Set(expandPairs(VERDICT_PAIRS).flat(2));
// 평가 낱말 가운데 꾸미는 꼴. '짧은 반응'을 가를 때 조금 길게 센다(아래 SHORTEST.mod)
const MODIFIER = new Set(["noun", "adj"].flatMap((kind) => VERDICT_PAIRS[kind].split(/[\s/]+/).filter(Boolean).flatMap((w) => (kind === "adj" ? MODIFIER_FORMS(w.split(",")) : NOUN_MODIFIERS.map((e) => w + e)))));
const ACTION = new Set(expandPairs(ACTION_PAIRS).flat(2));
const PHRASE = new Set([...ACTION, ...expandPairs(CALL_PAIRS).flat(2)]); // 띄어 써도 한 덩어리로 찾는 말
const GENERIC = new Set([...NEUTRAL, ...VERDICT, ...ACTION]);
const PAIRED = (x) => VERDICT.has(x) || PHRASE.has(x);

// 4) 짝이 있는 낱말 바로 앞(뒤)에 붙는 정도·부정·연결 낱말. 세지 않고 뺀다 → "안 좋아요"는 "좋아요"와, "not good"은 "good"과 판정이 같다.
const BEFORE = new Set("안 못 너무 너무너무 정말 정말로 진짜 진짜로 완전 아주 참 매우 엄청 i we is are was were a an the very really so too such just not do does did don doesn didn isn wasn aren t s".split(" "));
const AFTER = /^않(은|게|았던|아요|아|다|네요|네|습니다|았어요|았다|았습니다|음)$/; // 좋지 않아요

const EVENT_RE = /(댓글|comment).{0,12}(남겨|적어|달아|써 ?주|참여|응모)|이벤트|추첨|giveaway|comment below/i;
const TIMESTAMP_RE = /\b\d{1,2}:\d{2}(:\d{2})?\b/;
const FINE_TIME_RE = /초|분|시간|second|minute|hour/i;

/** 글을 낱말로: kept = 셀 낱말, skipped = 짝이 있는 낱말에 붙은 정도·부정·연결 낱말. "재미 없어요", "구독 취소하고"처럼 띄어 쓴 것은 붙여서 본다 */
function splitWords(text) {
  const raw = normalizeForEmbed(text).replace(/(^| )재미[가도는]? (?=[있없])/g, "$1재미").split(" ").filter(Boolean);
  const w = [];
  for (let i = 0; i < raw.length; ) {
    let n = Math.min(4, raw.length - i); // 가장 긴 표현은 네 낱말("shame on you for")
    while (n > 1 && !PHRASE.has(raw.slice(i, i + n).join(""))) n--;
    w.push(raw.slice(i, i + n).join(""));
    i += n;
  }
  const kept = [], skipped = [];
  let lead = false; // 바로 뒤가 짝이 있는 낱말(또는 그 앞에 붙은 낱말)인가
  for (let i = w.length - 1; i >= 0; i--) {
    if ((lead && BEFORE.has(w[i])) || (i > 0 && AFTER.test(w[i]) && w[i - 1].endsWith("지") && VERDICT.has(w[i - 1]))) { skipped.push(w[i]); continue; }
    lead = PAIRED(w[i]);
    kept.push(w[i]);
  }
  return { kept, skipped };
}
// 요구·행동 표현은 낱말 수가 서로 달라("구독 누르고"와 "구독 취소하고", "계속해 주세요"와 "그만하세요") 모두 두 낱말로 센다
const count = (xs) => xs.reduce((s, x) => s + (PHRASE.has(x) ? 2 : 1), 0);
/** 흔한 낱말의 비율 */
function genericShare(text) {
  const { kept } = splitWords(text);
  return kept.length ? count(kept.filter((x) => GENERIC.has(x))) / count(kept) : 1;
}
// 평가 낱말을 몇 자로 셀까. 보통: 흔한 평가 낱말의 보통 길이. 가장 짧게: "대박", "bad" — '짧은 반응'을 가를 때만 쓴다
// (보통 길이로 재면 지금까지 빠지던 "와 ㅋㅋ 대박" 같은 짧은 반응이 새로 점수를 받는다).
// 요구·행동 표현(act)도 같다. 보통: "잘 보고"~"계속해 주세요"의 가운데, 가장 짧게: "화이팅", "shame". 부추기는 말(call)은 "짧은 반응"으로 빠지지 않게 6자 이상으로 둔다.
// 꾸미는 꼴(mod)은 "재밌는"의 3자로 센다: 2자로 세면 "한심한 제작진"처럼 대상이 있는 글까지 짧은 반응으로 빠진다.
const USUAL = { ko: 3, en: 5, mod: { ko: 3 }, act: { ko: 4, en: 7 }, call: { ko: 7 } }, SHORTEST = { ko: 2, en: 3, mod: { ko: 3 }, act: { ko: 3, en: 5 }, call: { ko: 6 } };
/**
 * 글자 수 기준에 쓰는 길이. 짝이 있는 낱말은 실제 길이 대신 정해진 길이로 세고, 붙은 정도·부정 낱말은 세지 않는다.
 * → "편집 멋져요"와 "편집 역겨워요"가 글자 수 때문에 갈리지 않는다. 그런 낱말이 없는 글은 normalize 길이 그대로다.
 */
export function evenLength(text, as = USUAL) {
  const { kept, skipped } = splitWords(text);
  const negated = skipped.filter((x) => /^않(은|게|았던)$/.test(x)).length; // "좋지 않은"의 "좋지"도 꾸미는 꼴로 센다
  const paired = kept.filter(PAIRED);
  if (!paired.length) return normalize(text).length;
  const sum = (xs, f) => xs.reduce((s, x) => s + f(x), 0);
  const all = normalize(text.normalize("NFC").replace(/재미[가도는]\s+(?=[있없])/g, "재미")).length;
  return all - sum(skipped, (x) => x.length) + negated * (as.mod.ko - as.ko) + sum(paired, (x) => (ACTION.has(x) ? as.act : PHRASE.has(x) ? as.call : MODIFIER.has(x) ? as.mod : as)[/[a-z]/.test(x) ? "en" : "ko"] - x.length);
}

/** 흔한 인사·요청·짧은 평가 표현인가 (묶음이면 평균으로). 묶음 점수와 작성자 점수가 함께 쓴다 */
export const isCommonReaction = (items) => items.reduce((s, c) => s + genericShare(c.text), 0) / items.length >= 0.7;

/**
 * 묶음 안 모든 쌍의 평균 유사도. 쌍이 많으면(묶음 70개 초과) 정해진 순서로 고르게 뽑은 약 2,400쌍으로 잰다(같은 입력이면 같은 값).
 */
export function pairMean(g, sim) {
  const n = g.length;
  if (n < 2) return 1;
  let s = 0, c = 0;
  if (n <= 70) {
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) { s += sim(g[a], g[b]); c++; }
  } else {
    let h = 0x9e3779b9; // 정해진 씨앗의 xorshift (같은 입력이면 같은 쌍)
    const next = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return (h >>> 0) / 4294967296; };
    for (let t = 0; t < 2400; t++) {
      const a = Math.floor(next() * n), b = (a + 1 + Math.floor(next() * (n - 1))) % n;
      s += sim(g[a], g[b]); c++;
    }
  }
  return s / c;
}

/** 자연스러운 반복이면 그 이유를, 아니면 null */
export function naturalRepetition(items, shared, ctx, T) {
  const avgLen = items.reduce((s, c) => s + evenLength(c.text), 0) / items.length;
  if (items.reduce((s, c) => s + evenLength(c.text, SHORTEST), 0) / items.length < T.shortLen) return "짧은 반응(ㅋㅋ, 감탄사 등)";
  if (items.filter((c) => TIMESTAMP_RE.test(c.text)).length / items.length >= 0.6 && avgLen < 40) return "영상의 특정 시점을 가리키는 타임스탬프 댓글";
  if (isCommonReaction(items)) return "흔한 인사·요청·짧은 평가 표현";
  if (ctx.docText && shared.some((p) => evenLength(p) >= 6 && ctx.docText.includes(p))) return "영상 제목·설명에 있는 문구를 인용";
  if (ctx.eventLikely && avgLen < 40) return "채널에서 댓글 참여를 요청한 영상 (참여 댓글일 수 있음)";
  return null;
}

/**
 * @param {number[][]} groups  문구 유사 묶음 (댓글 인덱스)
 * @param {object[]} comments  공통 스키마 Comment[]
 * @param {{a,b,sim}[]} edges
 * @param {{weights?, doc?, sim?, linkThreshold?}} opts  linkThreshold: 묶음을 이은 유사도 기준(기본 thresholds.similar). sim(i, j): 두 댓글의 문구 유사도. 있으면 '평균 유사도'를 묶음 안 모든 쌍으로 잰다(권장).
 *   없으면 이어진 쌍(edges)만으로 잰다 — 사슬처럼 이어진 묶음(A~B~C…, 끝끼리는 다름)을 '거의 같은 문구'로 부풀린다.
 * @returns 묶음별 { state: "scored"|"natural"|"hold", score|null, parts[], notes[], reasons[] … }
 */
export function clusterSignals(groups, comments, edges, { weights = DEFAULT_WEIGHTS, doc = null, sim = null, linkThreshold = null } = {}) {
  const W = weights.cluster, T = weights.thresholds;
  if (linkThreshold == null) linkThreshold = T.similar;
  const times = comments.map((c) => (c.createdAtApprox ? Date.parse(c.createdAtApprox) : NaN));
  const timed = times.filter((t) => !isNaN(t)).sort((a, b) => a - b);
  const ctx = {
    docText: doc ? normalizeForEmbed(`${doc.title} ${doc.text}`) : "",
    eventLikely: !!doc && (EVENT_RE.test(doc.text || "") || comments.some((c) => c.meta?.isCreator && EVENT_RE.test(c.text))),
  };

  const cid = new Map();
  groups.forEach((g, ci) => g.forEach((i) => cid.set(i, ci)));
  const simSum = new Float64Array(groups.length), simCnt = new Uint32Array(groups.length);
  for (const { a, b, sim } of edges) {
    const ca = cid.get(a);
    if (ca !== undefined && ca === cid.get(b)) { simSum[ca] += sim; simCnt[ca]++; }
  }

  const out = groups.map((g, ci) => {
    const items = g.map((i) => comments[i]);
    const size = g.length;
    const authors = new Set(items.map((c) => c.authorId || c.author)).size;
    const avgLen = items.reduce((s, c) => s + evenLength(c.text), 0) / size;
    const meanSim = sim ? pairMean(g, sim) : simCnt[ci] ? simSum[ci] / simCnt[ci] : 0;
    const likes = items.reduce((s, c) => s + (c.likes || 0), 0);
    const shared = sharedPhrases(items.map((c) => c.text));
    const base = { cluster: ci, size, authors, meanSim, avgLen, likes, shared, sample: items[0].text, indices: g, parts: [], notes: [] };

    const natural = naturalRepetition(items, shared, ctx, T);
    if (natural) return { ...base, state: "natural", score: null, notes: [`자연스러운 반복으로 보여 점수를 내지 않음: ${natural}`] };
    if (size < T.minSize) return { ...base, state: "hold", score: null, notes: [`댓글이 ${size}개뿐이라 판단 보류 (${T.minSize}개부터 평가)`] };
    // 이웃끼리만 닮고 묶음 전체로는 다른 문구(짧은 응원·인사가 사슬처럼 이어진 것)는 '같은 문구를 여럿이 씀'이 아니다.
    // 기준: 묶음을 이은 기준(문구 기준 슬라이더)과 0.6(thresholds.similar) 중 낮은 쪽. 슬라이더를 낮추면 사슬 기준도 낮아지고(작은 비슷함도 묶음),
    // 슬라이더를 올려도 0.6 넘게 닮은 묶음(거의 같은 문구)은 사슬로 빼지 않는다.
    if (sim && meanSim < Math.min(linkThreshold, T.similar)) return { ...base, state: "natural", score: null, notes: [`서로 다른 문구가 이웃끼리만 닮아 이어진 묶음이라 점수를 내지 않음 (묶음 전체 평균 유사도 ${meanSim.toFixed(2)} < 기준 ${Math.min(linkThreshold, T.similar).toFixed(2)})`] };

    const parts = [], notes = [];
    if (meanSim >= T.nearIdentical) parts.push({ label: `문구가 거의 같음 (평균 유사도 ${meanSim.toFixed(2)})`, points: W.nearIdentical });
    else if (meanSim >= T.similar) parts.push({ label: `표현이 비슷함 (평균 유사도 ${meanSim.toFixed(2)})`, points: W.similar });
    if (authors >= 2) parts.push({ label: `서로 다른 작성자 ${authors}명`, points: Math.min(W.authorsMax, authors * W.perAuthor) });
    if (authors < size) parts.push({ label: `같은 작성자가 반복 작성 (${size - authors}건)`, points: W.sameAuthorRepeat });

    // 시간 몰림: 분·시간 단위 시각이 충분할 때만, 영상 전체의 댓글 밀도와 비교해서 평가
    const fine = items.filter((c) => FINE_TIME_RE.test(c.createdAtRaw || "")).length / size;
    const ts = g.map((i) => times[i]).filter((t) => !isNaN(t));
    if (fine >= T.fineTimeShare && ts.length === size && timed.length) {
      const lo = Math.min(...ts), hi = Math.max(...ts);
      const inWindow = timed.filter((t) => t >= lo && t <= hi).length / timed.length;
      if (inWindow <= T.burstShare) parts.push({ label: `영상 전체 댓글의 ${Math.max(1, Math.round(inWindow * 100))}%만 달린 짧은 시간대에 모두 작성`, points: W.timeBurst });
    } else {
      notes.push("작성 시각이 '며칠 전' 수준으로만 표시돼 시간 몰림은 평가하지 않음");
    }
    if (avgLen >= T.longLen) parts.push({ label: "긴 문장인데도 겹침", points: W.longText });
    if (shared.length) notes.push(`공통 표현: ${shared.map((p) => `“${p}”`).join(", ")}`);

    const score = Math.min(100, parts.reduce((s, p) => s + p.points, 0));
    return { ...base, state: "scored", score, parts, notes };
  });

  const order = { scored: 0, natural: 1, hold: 2 };
  for (const s of out) s.reasons = [...s.parts.map((p) => `${p.label} +${p.points}`), ...s.notes];
  return out.sort((a, b) => order[a.state] - order[b.state] || (b.score ?? 0) - (a.score ?? 0) || b.size - a.size);
}
