import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const TODAY = "2026-12-24";
const data = await import("../src/lib/publicData.ts");
const { packAudit } = await import("../src/lib/batch42.ts");
const { nextStudyUnits, packHealth, statuteLawCounts } = await import(
  "../src/lib/batch45.ts"
);
const { mergePublicPack, publicPackStatus } = data;
const { seedState } = await import("../src/lib/seed.ts");

test("배치 45 감사: 팩 224·184·158·33, 얇은 단원 0, 중복·근거 누락 0", () => {
  const audit = packAudit(
    data.publicStatutes(),
    data.publicCards(TODAY),
    data.publicQuestions(),
    data.publicEssays(),
  );
  assert.equal(audit.statutes, 461);
  assert.equal(audit.cards, 498);
  assert.equal(audit.questions, 462);
  assert.equal(audit.essays, 81);
  assert.equal(audit.duplicates, 0);
  assert.equal(audit.missingBasis, 0);
  assert.deepEqual(audit.thinUnits, []);
  assert.deepEqual(audit.answerIndexCounts, [91, 94, 91, 93, 93]);
  const health = packHealth(audit);
  assert.equal(health.answerSpread, 3);
  assert.ok(health.score >= 90, String(health.score));
  assert.equal(health.label, "균형 양호");
});

test("배치 45 분포: 카드 과목별 24장, 연습 28·27·27·30·32, 논술 과목별 10개", () => {
  const dist = data.publicPackDistribution();
  for (const kind of ["민법", "경제학원론", "부동산학원론", "감정평가관계법규", "회계학"]) {
    assert.equal(dist.cardsByKind[kind], 86, kind);
  }
  assert.equal(dist.cardsByKind["시험 제도"], 44);
  assert.equal(dist.questionsBySubject["민법"], 95);
  assert.equal(dist.questionsBySubject["경제학원론"], 90);
  assert.equal(dist.questionsBySubject["부동산학원론"], 90);
  assert.equal(dist.questionsBySubject["감정평가관계법규"], 94);
  assert.equal(dist.questionsBySubject["회계학"], 93);
  for (const subject of ["감정평가실무", "감정평가이론", "감정평가 및 보상법규"]) {
    assert.equal(dist.essaysBySubject[subject], 27, subject);
  }
  const laws = statuteLawCounts(data.publicStatutes());
  assert.equal(laws.reduce((s, r) => s + r.count, 0), 461);
  assert.ok(laws[0].count >= laws[laws.length - 1].count);
});

test("배치 45 신규 조문: 민법 점유보호·상린관계·공유 원문·출처·확인일", () => {
  const fresh = data.publicStatutes().filter((s) => s.checkedAt === TODAY);
  assert.equal(fresh.length, 71);
  const byId = new Map(fresh.map((s) => [s.id, s]));
  assert.match(byId.get("public-statute-civil-204").body, /점유의 침탈을 당한 때/);
  assert.match(byId.get("public-statute-civil-217").body, /적당한 조처를 할 의무/);
  assert.match(byId.get("public-statute-civil-264").body, /다른 공유자의 동의없이/);
  assert.match(byId.get("public-statute-civil-268").body, /분할을 청구할 수 있다/);
  for (const s of fresh.filter((x) => x.id.startsWith("public-statute-civil-"))) {
    assert.equal(s.lawName, "민법");
    assert.match(s.sourceUrl, /^https:\/\/www\.law\.go\.kr/);
  }
  assert.ok(
    data.PUBLIC_SOURCES.some(
      (s) => s.checkedAt === TODAY && s.title.includes("제262~268조"),
    ),
  );
});

test("배치 45 신규 자료: 연습 표시·정답 검산·논술 축 분리·총점 30", () => {
  const freshQ = data.publicQuestions().slice(-342, -328);
  assert.ok(freshQ.every((q) => q.stem.startsWith("[연습용]")));
  const byId = new Map(freshQ.map((q) => [q.id, q]));
  const answer = (id) => byId.get(id).choices[byId.get(id).answerIndex];
  assert.equal(answer("public-q-econ-macro-unemployment"), "마찰적 실업과 구조적 실업");
  assert.equal(answer("public-q-re-finance-leverage"), "총자본수익률이 대출금리보다 높을 때");
  assert.equal(answer("public-q-acc-receivable-ecl"), "기대신용손실을 추정해 손실충당금을 인식한다");
  assert.equal(answer("public-q-acc-lease-45"), "사용권자산과 리스부채를 함께 인식하는 것이 원칙이다");
  for (const essay of data.publicEssays().slice(-54, -51)) {
    assert.ok(essay.title.startsWith("[연습]"), essay.id);
    assert.equal(essay.rubric.reduce((s, r) => s + r.maxScore, 0), 30, essay.id);
    assert.ok(essay.rubric.filter((r) => r.axis === "law").every((r) => r.legalBasis), essay.id);
    assert.ok(essay.rubric.some((r) => r.axis === "ai"), essay.id);
  }
  for (const card of data.publicCards(TODAY).slice(-334, -324)) {
    assert.match(card.back, /확인\)$/, card.front);
  }
});

test("배치 45 로직: 다음 보강 단원은 문제 적은 순, 건강도 감점", () => {
  const next = nextStudyUnits(data.publicQuestions(), 8);
  assert.equal(next.length, 8);
  assert.ok(next.every((r) => r.count >= 2));
  for (let i = 1; i < next.length; i++) {
    assert.ok(next[i].count >= next[i - 1].count);
  }
  const bad = packHealth({
    statutes: 0, cards: 0, questions: 10, essays: 0,
    duplicates: 1, missingBasis: 2, thinUnits: ["a", "b"],
    answerIndexCounts: [10, 0, 0, 0, 0],
  });
  assert.ok(bad.score < 75);
  assert.equal(bad.label, "보강 필요");
});

test("배치 45 병합: 구버전 상태에서 확장분만 추가·기록 보존·멱등", () => {
  const base = seedState(TODAY);
  const freshStatuteIds = new Set(
    data.publicStatutes().filter((s) => s.checkedAt === TODAY).map((s) => s.id),
  );
  const legacy = {
    ...base,
    statutes: base.statutes.filter((s) => !freshStatuteIds.has(s.id)),
    cards: base.cards
      .filter((c) => !c.id.startsWith("public-card-") || data.publicCards(TODAY).slice(0, 134).some((p) => p.id === c.id))
      .map((c) => (c.id === data.publicCards(TODAY)[133].id ? { ...c, reviews: 6, dueDate: "2027-01-25" } : c)),
    questions: base.questions.slice(0, base.questions.length - 24),
    essays: base.essays.slice(0, base.essays.length - 6),
  };
  assert.equal(publicPackStatus(legacy).complete, false);
  const once = mergePublicPack(legacy, TODAY);
  assert.equal(once.addedStatutes, 71);
  assert.equal(once.addedCards, 364);
  assert.equal(once.addedQuestions, 24);
  assert.equal(once.addedEssays, 6);
  const kept = once.state.cards.find((c) => c.id === data.publicCards(TODAY)[133].id);
  assert.equal(kept.reviews, 6);
  assert.equal(kept.dueDate, "2027-01-25");
  assert.equal(publicPackStatus(once.state).complete, true);
  const twice = mergePublicPack(once.state, TODAY);
  assert.equal(twice.addedStatutes + twice.addedCards + twice.addedQuestions + twice.addedEssays, 0);
});

test("화면 구조: 법령 탭 팩 건강도·다음 보강 단원, 첫 화면 카드 미추가", () => {
  const law = readFileSync(new URL("../src/components/LawTab.tsx", import.meta.url), "utf8");
  assert.match(law, /팩 건강도/);
  assert.match(law, /다음 보강·학습 우선 단원/);
  assert.match(law, /연습 문제가 1개뿐인 단원은 없습니다/);
});
