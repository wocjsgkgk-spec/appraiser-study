import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { seedState } = await import("../src/lib/seed.ts");
const {
  mergePublicPack, publicCards, publicEssays, publicPackDistribution,
  publicPackStatus, publicQuestions, publicStatutes,
} = await import("../src/lib/publicData.ts");

const TODAY = "2026-12-23";
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("배치 38 데이터 감사: 과목 분포가 균형 쪽으로 이동했다", () => {
  const dist = publicPackDistribution();
  assert.equal(publicStatutes().length, 461);
  assert.equal(publicCards(TODAY).length, 498);
  assert.equal(publicQuestions().length, 462);
  assert.equal(publicEssays().length, 81);
  // 카드: 시험 제도 44장 외 과목별 10장씩
  for (const kind of ["민법", "경제학원론", "부동산학원론", "감정평가관계법규", "회계학"]) {
    assert.equal(dist.cardsByKind[kind], 86, kind);
  }
  // 연습 문제: 관계법규 26개, 나머지 4과목 각 15개
  assert.equal(dist.questionsBySubject["감정평가관계법규"], 94);
  assert.equal(dist.questionsBySubject["민법"], 95);
  assert.equal(dist.questionsBySubject["경제학원론"], 90);
  assert.equal(dist.questionsBySubject["부동산학원론"], 90);
  assert.equal(dist.questionsBySubject["회계학"], 93);
  // 논술: 과목별 5개 균형
  for (const subject of ["감정평가실무", "감정평가이론", "감정평가 및 보상법규"]) {
    assert.equal(dist.essaysBySubject[subject], 27, subject);
  }
});

test("배치 38 신규 자료: 중복 없음·연습 표시·해설·채점기준 축 분리", () => {
  const cards = publicCards(TODAY);
  assert.equal(new Set(cards.map((c) => c.id)).size, cards.length);
  assert.equal(new Set(cards.map((c) => c.front)).size, cards.length);
  for (const card of cards) assert.match(card.back, /출처|확인/);

  const questions = publicQuestions();
  assert.equal(new Set(questions.map((q) => q.id)).size, questions.length);
  assert.equal(new Set(questions.map((q) => q.stem)).size, questions.length);
  for (const q of questions) {
    assert.ok(q.stem.includes("[연습용]"), q.id);
    assert.equal(q.choices.length, 5, q.id);
    assert.ok(q.answerIndex >= 0 && q.answerIndex < 5, q.id);
    assert.ok(q.explanation.trim().length >= 20, q.id);
  }
  // 신규 20개는 정답이 2번(index 1)에 몰리지 않는다
  const fresh = questions.slice(-282, -262);
  assert.equal(fresh.filter((q) => q.answerIndex === 0).length, 5);
  const positions = [0, 1, 2, 3, 4].map(
    (i) => questions.filter((q) => q.answerIndex === i).length,
  );
  assert.ok(Math.max(...positions) <= questions.length * 0.45, positions.join("/"));

  for (const essay of publicEssays()) {
    assert.ok(essay.title.includes("[연습]"), essay.id);
    const law = essay.rubric.filter((r) => r.axis === "law");
    const ai = essay.rubric.filter((r) => r.axis === "ai");
    assert.ok(law.length >= 2 && ai.length >= 1, essay.id);
    for (const item of law) assert.ok(item.legalBasis, essay.id);
  }
});

test("배치 38 병합: 멱등하고 복습·사용자 기록을 보존한다", () => {
  const base = seedState(TODAY);
  const newQuestionIds = new Set(publicQuestions().slice(-262, -242).map((q) => q.id));
  const newCardIds = new Set(publicCards(TODAY).slice(-257, -237).map((c) => c.id));
  const newEssayIds = new Set(publicEssays().slice(-45, -42).map((e) => e.id));
  const old = {
    ...base,
    questions: base.questions.filter((q) => !newQuestionIds.has(q.id)),
    cards: base.cards.filter((c) => !newCardIds.has(c.id)),
    essays: base.essays.filter((e) => !newEssayIds.has(e.id)),
  };
  const first = mergePublicPack(old, TODAY);
  assert.equal(first.addedCards, 20);
  assert.equal(first.addedQuestions, 20);
  assert.equal(first.addedEssays, 3);

  // 복습 진행과 사용자 카드를 얹은 뒤 다시 병합해도 중복·덮어쓰기가 없다
  const progressed = {
    ...first.state,
    cards: first.state.cards.map((c) =>
      c.id === publicCards(TODAY)[93].id ? { ...c, reviews: 3, dueDate: "2027-01-10" } : c),
  };
  const second = mergePublicPack(progressed, TODAY);
  assert.equal(second.addedCards + second.addedQuestions + second.addedEssays, 0);
  const kept = second.state.cards.find((c) => c.id === publicCards(TODAY)[93].id);
  assert.equal(kept.reviews, 3);
  assert.equal(kept.dueDate, "2027-01-10");
  assert.equal(publicPackStatus(second.state).complete, true);
});

test("배치 38 화면: 법령 탭에 과목 분포와 최신 팩 한 번 안내가 있다", () => {
  const law = read("../src/components/LawTab.tsx");
  assert.match(law, /publicPackDistribution/);
  assert.match(law, /과목 분포/);
  assert.match(law, /중간 배치는 건너뛰어도 됩니다/);
});
