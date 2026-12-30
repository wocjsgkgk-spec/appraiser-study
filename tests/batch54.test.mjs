import assert from "node:assert/strict";
import test from "node:test";

const pd = await import("../src/lib/publicData.ts");
const { seedState } = await import("../src/lib/seed.ts");
const { packAudit } = await import("../src/lib/batch42.ts");

test("배치 54: 새 출처 실무기준·토지보상 시행령/시행규칙 등 조문 37개 추가, 총 360개", () => {
  const st = pd.publicStatutes();
  assert.equal(st.length, 425);
  assert.equal(st.filter((s) => s.lawName === "감정평가 실무기준").length, 12);
  assert.equal(
    st.filter((s) => s.lawName === "공익사업을 위한 토지 등의 취득 및 보상에 관한 법률 시행규칙").length, 8);
  assert.equal(
    st.filter((s) => s.lawName === "공익사업을 위한 토지 등의 취득 및 보상에 관한 법률 시행령").length, 5);
  assert.equal(st.filter((s) => s.lawName === "국토의 계획 및 이용에 관한 법률").length, 27);
  assert.equal(
    st.filter((s) => s.lawName === "감정평가 및 감정평가사에 관한 법률 시행령").length, 14);
  const fresh = st.filter((s) => s.id.startsWith("public-statute-b54-"));
  assert.equal(fresh.length, 37);
  for (const s of fresh) {
    assert.equal(s.checkedAt, "2026-12-25", s.id);
    assert.ok(s.sourceUrl.startsWith("https://www.law.go.kr"), s.id);
    assert.ok(s.body.length >= 20, s.id);
  }
  assert.equal(new Set(st.map((s) => s.id)).size, st.length);
  assert.equal(new Set(st.map((s) => `${s.lawName}|${s.article}`)).size, st.length);
});

test("배치 54: 카드 436·연습 412·논술 69, 과목 균형·정답 분산·축 분리", () => {
  const cards = pd.publicCards("2026-12-25");
  const questions = pd.publicQuestions();
  const essays = pd.publicEssays();
  assert.equal(cards.length, 436);
  assert.equal(questions.length, 412);
  assert.equal(essays.length, 75);
  const dist = pd.publicPackDistribution();
  for (const kind of ["민법", "경제학원론", "부동산학원론", "감정평가관계법규", "회계학"]) {
    assert.equal(dist.cardsByKind[kind], 76, kind);
  }
  assert.deepEqual(dist.questionsBySubject, {
    "민법": 85, "경제학원론": 80, "부동산학원론": 80,
    "감정평가관계법규": 84, "회계학": 83,
  });
  for (const subject of ["감정평가실무", "감정평가이론", "감정평가 및 보상법규"]) {
    assert.equal(dist.essaysBySubject[subject], 25, subject);
  }
  const audit = packAudit(pd.publicStatutes(), cards, questions, essays);
  assert.equal(audit.duplicates, 0);
  assert.equal(audit.missingBasis, 0);
  assert.deepEqual(audit.answerIndexCounts, [81, 84, 81, 83, 83]);
  for (const q of questions.filter((x) => x.id.endsWith("-54"))) {
    assert.ok(q.stem.startsWith("[연습용]"), q.id);
    assert.equal(q.choices.length, 5, q.id);
    assert.equal(new Set(q.choices).size, 5, q.id);
    assert.ok(q.explanation.includes("직접 작성한 연습 문제"), q.id);
  }
  for (const e of essays.filter((x) => x.id.endsWith("54"))) {
    assert.equal(e.rubric.reduce((a, r) => a + r.maxScore, 0), 30, e.id);
    const law = e.rubric.filter((r) => r.axis === "law");
    assert.ok(law.length >= 2 && law.every((r) => r.legalBasis), e.id);
    assert.ok(e.rubric.some((r) => r.axis === "ai"), e.id);
    assert.ok(e.prompt.includes("예시 기준"), e.id);
    assert.ok(e.prompt.includes("공식 기준이 아니다"), e.id);
  }
});

test("배치 54: 병합 멱등성·사용자 수정과 기록 보존", () => {
  const base = seedState("2026-12-25");
  const once = pd.mergePublicPack(base, "2026-12-25");
  const twice = pd.mergePublicPack(once.state, "2026-12-25");
  assert.equal(
    twice.addedStatutes + twice.addedCards + twice.addedQuestions + twice.addedEssays, 0);
  const edited = {
    ...once.state,
    cards: once.state.cards.map((c) =>
      c.id === pd.publicCards("2026-12-25")[229].id ? { ...c, back: "내 메모 (확인)", reviews: 3 } : c),
    questions: once.state.questions.map((q) =>
      q.id.endsWith("-54") && q.subject === "민법"
        ? { ...q, explanation: "내 해설 메모" } : q),
  };
  const reapplied = pd.mergePublicPack(edited, "2026-12-25");
  const keptCard = reapplied.state.cards.find((c) => c.id === pd.publicCards("2026-12-25")[229].id);
  assert.equal(keptCard.back, "내 메모 (확인)");
  assert.equal(keptCard.reviews, 3);
  const keptQ = reapplied.state.questions.find(
    (q) => q.id.endsWith("-54") && q.subject === "민법");
  assert.equal(keptQ.explanation, "내 해설 메모");
});
