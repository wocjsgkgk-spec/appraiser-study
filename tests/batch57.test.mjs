import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const pd = await import("../src/lib/publicData.ts");
const { seedState } = await import("../src/lib/seed.ts");
const TODAY = "2026-12-25";
const d1 = JSON.parse(readFileSync("public/data/gichul1.json", "utf8"));

test("배치 57: 시행령 0개 출처 해소 등 조문 26개 추가, 총 386개", () => {
  const st = pd.publicStatutes();
  assert.equal(st.length, 386);
  for (const law of ["국토의 계획 및 이용에 관한 법률 시행령", "건축법 시행령",
    "국유재산법 시행령", "도시 및 주거환경정비법 시행령", "부동산등기규칙"]) {
    assert.ok(st.filter((s) => s.lawName === law).length >= 3, law);
  }
  assert.equal(st.filter((s) => s.lawName === "공익사업을 위한 토지 등의 취득 및 보상에 관한 법률 시행령").length, 5);
  const fresh = st.filter((s) => s.id.startsWith("public-statute-b57-"));
  assert.equal(fresh.length, 26);
  for (const s of fresh) {
    assert.equal(s.checkedAt, "2026-12-25", s.id);
    assert.ok(s.sourceUrl.startsWith("https://www.law.go.kr"), s.id);
    assert.ok(s.body.includes("핵심 요약"), s.id);
  }
  assert.equal(new Set(st.map((s) => `${s.lawName}|${s.article}`)).size, 386);
});

test("배치 57: 카드 294·연습 282·논술 57, 과목 균형·정답 분산·축 분리", () => {
  assert.equal(pd.publicCards(TODAY).length, 294);
  assert.equal(pd.publicQuestions().length, 282);
  assert.equal(pd.publicEssays().length, 57);
  const dist = pd.publicPackDistribution();
  for (const kind of ["민법", "경제학원론", "부동산학원론", "감정평가관계법규", "회계학"]) {
    assert.equal(dist.cardsByKind[kind], 50, kind);
  }
  assert.deepEqual(dist.questionsBySubject, {
    "민법": 59, "경제학원론": 54, "부동산학원론": 54,
    "감정평가관계법규": 58, "회계학": 57,
  });
  for (const subject of ["감정평가실무", "감정평가이론", "감정평가 및 보상법규"]) {
    assert.equal(dist.essaysBySubject[subject], 19, subject);
  }
  const freshQ = pd.publicQuestions().filter((q) => q.id.startsWith("public-q-b57-"));
  assert.equal(freshQ.length, 20);
  const positions = [0, 0, 0, 0, 0];
  for (const q of freshQ) {
    positions[q.answerIndex] += 1;
    assert.ok(q.stem.includes("[연습용]"), q.id);
    assert.ok(q.explanation.includes("직접 작성한 연습 문제"), q.id);
    assert.equal(new Set(q.choices).size, 5, q.id);
  }
  assert.deepEqual(positions, [4, 1, 5, 4, 6]);
  for (const essay of pd.publicEssays().filter((e) => e.id.includes("57"))) {
    assert.ok(essay.prompt.includes("공식 기준이 아니다"), essay.id);
    assert.equal(essay.rubric.reduce((sum, r) => sum + r.maxScore, 0), 30, essay.id);
    assert.ok(essay.rubric.filter((r) => r.axis === "law").every((r) => r.legalBasis), essay.id);
    assert.ok(essay.rubric.some((r) => r.axis === "ai"), essay.id);
  }
});

test("배치 57: 기출 해설 메모 1356문항(배치 60 반영 후), 과목별 최소 40문항", () => {
  const memo = d1.questions.filter((q) => q.explanation.includes("직접 작성 해설 메모"));
  assert.equal(memo.length, 1356);
  assert.ok(memo.every((q) => q.explanation.includes("공식 해설 아님")));
  for (const subject of ["민법", "경제학원론", "부동산학원론", "감정평가관계법규", "회계학"]) {
    assert.ok(memo.filter((q) => q.subject === subject).length >= 40, subject);
  }
});

test("배치 57 병합: 구버전 상태에서 확장분만 추가·기록 보존·멱등", () => {
  const base = seedState(TODAY);
  const old = {
    ...base,
    statutes: base.statutes.filter((s) => !s.id.startsWith("public-statute-b57-")),
    cards: base.cards.slice(0, -20),
    questions: base.questions.filter((q) => !q.id.startsWith("public-q-b57-")),
    essays: base.essays.filter((e) => !e.id.includes("57")),
    attempts: [{
      id: "a1", questionId: base.questions[0].id, subject: "민법",
      selected: 1, correct: true, at: `${TODAY}T01:00:00.000Z`,
    }],
  };
  const once = pd.mergePublicPack(old, TODAY);
  assert.equal(once.addedStatutes, 26);
  assert.equal(once.addedCards, 20);
  assert.equal(once.addedQuestions, 20);
  assert.equal(once.addedEssays, 3);
  assert.equal(once.state.attempts.length, 1);
  const twice = pd.mergePublicPack(once.state, TODAY);
  assert.equal(twice.addedStatutes + twice.addedCards + twice.addedQuestions + twice.addedEssays, 0);
  assert.equal(pd.publicPackStatus(once.state).complete, true);
});
