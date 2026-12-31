import assert from "node:assert/strict";
import test from "node:test";

const pd = await import("../src/lib/publicData.ts");
const { seedState } = await import("../src/lib/seed.ts");
const { packAudit } = await import("../src/lib/batch42.ts");

test("배치 53: 얇은 법령 6종 각 5개 + 국토계획법 6개 조문 추가, 총 290개", () => {
  const st = pd.publicStatutes();
  assert.equal(st.length, 461);
  for (const law of ["건축법", "공간정보의 구축 및 관리 등에 관한 법률", "국유재산법",
    "도시 및 주거환경정비법", "부동산등기법", "동산·채권 등의 담보에 관한 법률"]) {
    assert.equal(st.filter((s) => s.lawName === law).length, 10, law);
  }
  assert.equal(st.filter((s) => s.lawName === "국토의 계획 및 이용에 관한 법률").length, 27);
  const fresh = st.filter((s) => s.checkedAt === "2026-12-25");
  assert.equal(fresh.length, 132);
  for (const s of fresh) {
    assert.ok(s.sourceUrl.startsWith("https://www.law.go.kr"), s.id);
    assert.ok(s.body.length >= 20, s.id);
  }
  assert.equal(new Set(st.map((s) => s.id)).size, st.length);
  assert.equal(new Set(st.map((s) => `${s.lawName}|${s.article}`)).size, st.length);
});

test("배치 53: 카드 229·연습 217·논술 45, 과목 균형·정답 분산·축 분리", () => {
  const cards = pd.publicCards("2026-12-25");
  const questions = pd.publicQuestions();
  const essays = pd.publicEssays();
  assert.equal(cards.length, 498);
  assert.equal(questions.length, 462);
  assert.equal(essays.length, 81);
  const dist = pd.publicPackDistribution();
  for (const kind of ["민법", "경제학원론", "부동산학원론", "감정평가관계법규", "회계학"]) {
    assert.equal(dist.cardsByKind[kind], 86, kind);
  }
  assert.deepEqual(dist.questionsBySubject, {
    "민법": 95, "경제학원론": 90, "부동산학원론": 90,
    "감정평가관계법규": 94, "회계학": 93,
  });
  for (const subject of ["감정평가실무", "감정평가이론", "감정평가 및 보상법규"]) {
    assert.equal(dist.essaysBySubject[subject], 27, subject);
  }
  const audit = packAudit(pd.publicStatutes(), cards, questions, essays);
  assert.equal(audit.duplicates, 0);
  assert.equal(audit.missingBasis, 0);
  assert.deepEqual(audit.thinUnits, []);
  assert.deepEqual(audit.answerIndexCounts, [91, 94, 91, 93, 93]);
  for (const q of questions.filter((x) => x.id.endsWith("-53"))) {
    assert.ok(q.stem.startsWith("[연습용]"), q.id);
    assert.equal(q.choices.length, 5, q.id);
    assert.ok(q.explanation.includes("직접 작성한 연습 문제"), q.id);
  }
  for (const e of essays.filter((x) => x.id.endsWith("-53"))) {
    assert.equal(e.rubric.reduce((a, r) => a + r.maxScore, 0), 30, e.id);
    const law = e.rubric.filter((r) => r.axis === "law");
    assert.ok(law.length >= 2 && law.every((r) => r.legalBasis?.includes("제")), e.id);
    assert.ok(e.rubric.some((r) => r.axis === "ai"), e.id);
    assert.ok(e.prompt.includes("예시 기준"), e.id);
  }
});

test("배치 53: 병합 멱등성·사용자 수정과 기록 보존", () => {
  const base = seedState("2026-12-25");
  const once = pd.mergePublicPack(base, "2026-12-25");
  const twice = pd.mergePublicPack(once.state, "2026-12-25");
  assert.equal(
    twice.addedStatutes + twice.addedCards + twice.addedQuestions + twice.addedEssays, 0);
  // 사용자가 직접 고친 팩 카드·연습은 재적용해도 덮어쓰지 않는다.
  const edited = {
    ...once.state,
    cards: once.state.cards.map((c) =>
      c.id === pd.publicCards("2026-12-25")[204].id ? { ...c, back: "내 메모 (확인)", reviews: 2 } : c),
    questions: once.state.questions.map((q) =>
      q.id.endsWith("-53") && q.subject === "민법"
        ? { ...q, explanation: "내 해설 메모" } : q),
  };
  const reapplied = pd.mergePublicPack(edited, "2026-12-25");
  const keptCard = reapplied.state.cards.find((c) => c.id === pd.publicCards("2026-12-25")[204].id);
  assert.equal(keptCard.back, "내 메모 (확인)");
  assert.equal(keptCard.reviews, 2);
  const keptQ = reapplied.state.questions.find(
    (q) => q.id.endsWith("-53") && q.subject === "민법");
  assert.equal(keptQ.explanation, "내 해설 메모");
});
