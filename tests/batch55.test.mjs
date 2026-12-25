import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const pd = await import("../src/lib/publicData.ts");
const { seedState } = await import("../src/lib/seed.ts");
const TODAY = "2026-12-25";

test("배치 55: 0개 출처 3종 해소 등 조문 33개 추가, 총 360개", () => {
  const st = pd.publicStatutes();
  assert.equal(st.length, 386);
  for (const law of ["감정평가 및 감정평가사에 관한 법률 시행규칙",
    "부동산 가격공시에 관한 법률 시행령", "부동산 가격공시에 관한 법률 시행규칙"]) {
    assert.ok(st.filter((s) => s.lawName === law).length >= 4, law);
  }
  assert.equal(st.filter((s) => s.lawName === "대한민국헌법").length, 7);
  const fresh = st.filter((s) => s.id.startsWith("public-statute-b55-"));
  assert.equal(fresh.length, 33);
  for (const s of fresh) {
    assert.equal(s.checkedAt, "2026-12-25", s.id);
    assert.ok(s.sourceUrl.startsWith("https://www.law.go.kr"), s.id);
    assert.ok(s.body.includes("핵심 요약"), s.id);
  }
  assert.equal(new Set(st.map((s) => `${s.lawName}|${s.article}`)).size, 386);
});

test("배치 55: 카드 314·연습 302·논술 60, 과목 균형·정답 분산·축 분리", () => {
  const cards = pd.publicCards(TODAY);
  const questions = pd.publicQuestions();
  const essays = pd.publicEssays();
  assert.equal(cards.length, 314);
  assert.equal(questions.length, 302);
  assert.equal(essays.length, 60);
  const dist = pd.publicPackDistribution();
  for (const kind of ["민법", "경제학원론", "부동산학원론", "감정평가관계법규", "회계학"]) {
    assert.equal(dist.cardsByKind[kind], 54, kind);
  }
  assert.deepEqual(dist.questionsBySubject, {
    "민법": 63, "경제학원론": 58, "부동산학원론": 58,
    "감정평가관계법규": 62, "회계학": 61,
  });
  for (const subject of ["감정평가실무", "감정평가이론", "감정평가 및 보상법규"]) {
    assert.equal(dist.essaysBySubject[subject], 20, subject);
  }
  const freshQ = questions.filter((q) => q.id.startsWith("public-q-b55-"));
  assert.equal(freshQ.length, 20);
  const positions = [0, 0, 0, 0, 0];
  for (const q of freshQ) {
    positions[q.answerIndex] += 1;
    assert.ok(q.stem.includes("[연습용]"), q.id);
    assert.ok(q.explanation.includes("직접 작성한 연습 문제"), q.id);
    assert.equal(new Set(q.choices).size, 5, q.id);
  }
  assert.deepEqual(positions, [4, 4, 4, 4, 4]);
  for (const essay of essays.filter((e) => e.id.includes("55"))) {
    assert.ok(essay.prompt.includes("공식 기준이 아니다"), essay.id);
    assert.equal(essay.rubric.reduce((sum, r) => sum + r.maxScore, 0), 30, essay.id);
    assert.ok(essay.rubric.filter((r) => r.axis === "law").every((r) => r.legalBasis), essay.id);
    assert.ok(essay.rubric.some((r) => r.axis === "ai"), essay.id);
  }
});

test("배치 55 디자인: 히어로 실행 바·대비·입력 16px·토스트 오프셋", () => {
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  assert.match(css, /배치 55 — 디자인\/UI·UX 전반 변경/);
  assert.match(css, /--gold:#8a5f0a/);
  assert.match(css, /input,select,textarea\{border-radius:10px;font-size:16px\}/);
  assert.match(css, /\.study-ring span\{display:inline-flex;flex-direction:row/);
  assert.match(css, /\.study-hero\{[^}]*border-left:6px solid var\(--accent\)/);
  const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /<Toaster position="top-center" richColors closeButton offset=\{72\} mobileOffset=\{64\} \/>/);
});

test("배치 55 병합: 구버전 상태에서 확장분만 추가·기록 보존·멱등", () => {
  const base = seedState(TODAY);
  const old = {
    ...base,
    statutes: base.statutes.filter((s) => !s.id.startsWith("public-statute-b55-")),
    cards: base.cards.slice(0, -20),
    questions: base.questions.filter((q) => !q.id.startsWith("public-q-b55-")),
    essays: base.essays.filter((e) => !e.id.includes("55")),
    attempts: [{
      id: "a1", questionId: base.questions[0].id, subject: "민법",
      selected: 1, correct: true, at: `${TODAY}T01:00:00.000Z`,
    }],
  };
  const once = pd.mergePublicPack(old, TODAY);
  assert.equal(once.addedStatutes, 33);
  assert.equal(once.addedCards, 20);
  assert.equal(once.addedQuestions, 20);
  assert.equal(once.addedEssays, 3);
  assert.equal(once.state.attempts.length, 1);
  const twice = pd.mergePublicPack(once.state, TODAY);
  assert.equal(twice.addedStatutes + twice.addedCards + twice.addedQuestions + twice.addedEssays, 0);
  assert.equal(pd.publicPackStatus(once.state).complete, true);
});
