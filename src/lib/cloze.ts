/**
 * 법규 조문 빈칸 학습.
 * 조문 본문에서 핵심어 후보를 뽑아 빈칸으로 만들고, 입력 답을 정규화해 채점한다.
 * 외부 코드 없이 직접 작성한 규칙 기반 추출이다.
 */

export interface ClozeBlank {
  index: number;
  answer: string;
  /** 본문 내 시작 위치 */
  start: number;
}

export interface ClozeExercise {
  /** 빈칸이 ____(1) 형태로 치환된 본문 */
  maskedText: string;
  blanks: ClozeBlank[];
  originalText: string;
}

/** 감정평가 법규에서 자주 핵심이 되는 용어. 본문에 있으면 우선 빈칸으로 만든다. */
const KEY_TERMS = [
  "감정평가사", "감정평가", "적정한 가격", "공시지가", "표준지", "개별공시지가",
  "손실보상", "정당보상", "시가", "개발이익", "수용", "협의", "공익사업",
  "토지", "건축물", "권리", "의무", "등록", "자격", "시험", "합격",
  "처분", "허가", "인가", "신고", "기준", "원칙", "목적", "정의",
  "보상금", "이주", "영업손실", "재결", "이의신청", "행정심판",
];

const STOPWORDS = new Set([
  "있다", "없다", "한다", "된다", "하여야", "대한", "관한", "위한", "따라",
  "경우", "때에", "것을", "것이", "수", "등", "및", "또는", "그", "이",
  "확인", "필요", "요약", "원문", "취지", "사항", "기본적인", "여기",
]);

const PARTICLES = [
  "에서는", "에서", "으로", "에게", "까지", "부터", "이라", "라는", "이며",
  "이고", "이나", "거나", "은", "는", "이", "가", "을", "를", "의", "에",
  "와", "과", "도", "만", "로", "랑",
];

function stripParticle(word: string): string {
  for (const p of PARTICLES) {
    if (word.length > p.length + 1 && word.endsWith(p)) {
      return word.slice(0, -p.length);
    }
  }
  return word;
}

interface Candidate {
  word: string;
  start: number;
  score: number;
  /** 본문에서 차지하는 길이 (숫자 표기는 공백 포함 길이가 답과 다를 수 있다) */
  span: number;
}

function candidates(body: string): Candidate[] {
  const found = new Map<string, Candidate>();
  const push = (word: string, start: number, score: number, span = word.length) => {
    if (word.length < 2 || STOPWORDS.has(word)) return;
    const prev = found.get(word);
    if (!prev || score > prev.score) found.set(word, { word, start, score, span });
  };

  // 1) 핵심 용어 사전 매칭 (가장 높은 우선순위)
  for (const term of KEY_TERMS) {
    const idx = body.indexOf(term);
    if (idx >= 0) push(term, idx, 100 + term.length);
  }
  // 2) 숫자·기간·비율 (예: 3년, 40점, 100분의 60) — 암기 포인트
  const numRe = /\d+(?:[.,]\d+)?\s*(?:년|월|일|점|%|퍼센트|분의\s*\d+|배|원|㎡|미터)/g;
  for (const m of body.matchAll(numRe)) {
    push(m[0].replace(/\s/g, ""), m.index ?? 0, 90, m[0].length);
  }
  // 3) 일반 명사 후보: 한글 2~6자 토큰에서 조사 제거, 빈도·길이 가점
  const freq = new Map<string, number>();
  const tokenRe = /[가-힣]{2,8}/g;
  const firstAt = new Map<string, number>();
  for (const m of body.matchAll(tokenRe)) {
    const word = stripParticle(m[0]);
    if (word.length < 2 || word.length > 6 || STOPWORDS.has(word)) continue;
    freq.set(word, (freq.get(word) ?? 0) + 1);
    if (!firstAt.has(word)) firstAt.set(word, m.index ?? 0);
  }
  for (const [word, count] of freq) {
    push(word, firstAt.get(word) ?? 0, count * 10 + word.length);
  }
  return [...found.values()];
}

/**
 * 본문에서 빈칸 연습을 만든다. seed를 바꾸면 다른 조합이 나온다(결정적).
 * 빈칸끼리 겹치지 않게 고르고, 본문 등장 순서대로 번호를 매긴다.
 */
export function makeCloze(body: string, blankCount = 5, seed = 1): ClozeExercise {
  const text = body.trim();
  let s = seed >>> 0 || 1;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const pool = candidates(text)
    .map((c) => ({ ...c, jitter: rand() * 30 }))
    .sort((a, b) => b.score + b.jitter - (a.score + a.jitter));

  const chosen: Candidate[] = [];
  for (const c of pool) {
    if (chosen.length >= Math.max(1, blankCount)) break;
    const overlaps = chosen.some(
      (o) => c.start < o.start + o.span && o.start < c.start + c.span,
    );
    if (!overlaps) chosen.push(c);
  }
  chosen.sort((a, b) => a.start - b.start);

  let masked = "";
  let cursor = 0;
  const blanks: ClozeBlank[] = chosen.map((c, i) => {
    masked += text.slice(cursor, c.start) + `____(${i + 1})`;
    cursor = c.start + c.span;
    return { index: i, answer: c.word, start: c.start };
  });
  masked += text.slice(cursor);
  return { maskedText: masked, blanks, originalText: text };
}

/** 답 비교용 정규화: 공백·구두점 제거, 숫자 쉼표 제거 */
export function normalizeClozeAnswer(value: string): string {
  return value.replace(/[\s.,·ㆍ'"“”‘’()[\]]/g, "").toLowerCase();
}

export interface ClozeGrade {
  results: boolean[];
  correct: number;
  total: number;
  wrongAnswers: string[];
}

const TRAILING_PARTICLES = ["에서는", "에서", "으로", "에게", "까지", "부터", "은", "는", "이", "가", "을", "를", "의", "에", "와", "과", "도", "만", "로"];

export function gradeCloze(exercise: ClozeExercise, inputs: string[]): ClozeGrade {
  const results = exercise.blanks.map((b, i) => {
    const input = normalizeClozeAnswer(inputs[i] ?? "");
    const answer = normalizeClozeAnswer(b.answer);
    if (input === answer) return true;
    // 조사를 붙여 쓴 답(예: "공시지가를")도 정답으로 인정한다.
    return TRAILING_PARTICLES.some((p) => input === answer + p);
  });
  return {
    results,
    correct: results.filter(Boolean).length,
    total: exercise.blanks.length,
    wrongAnswers: exercise.blanks.filter((_, i) => !results[i]).map((b) => b.answer),
  };
}

/** 빈칸 연습을 암기 카드 앞/뒷면으로 변환한다. */
export function clozeToCard(
  lawName: string,
  article: string,
  exercise: ClozeExercise,
): { front: string; back: string } {
  return {
    front: `[빈칸] ${lawName} ${article}\n${exercise.maskedText}`,
    back:
      exercise.blanks.map((b) => `(${b.index + 1}) ${b.answer}`).join("\n") +
      `\n\n원문: ${exercise.originalText}`,
  };
}
