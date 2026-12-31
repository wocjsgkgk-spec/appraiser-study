import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { seedState } from "../src/lib/seed.ts";
import {
  PUBLIC_SOURCES, mergePublicPack, publicCards, publicEssays,
  publicPackStatus, publicQuestions, publicStatutes,
} from "../src/lib/publicData.ts";

const TODAY = "2026-12-22";

test("배치 34 균형: 조문 163·카드 74·연습 69·논술 12, 과목별 분포(배치 37 확장 반영)", () => {
  assert.equal(publicStatutes().length, 461);
  const cards = publicCards(TODAY);
  assert.equal(cards.length, 498);
  assert.equal(new Set(cards.map((c) => c.front)).size, 498);
  // 기존 44장 순서(id) 유지, 신규 18장은 과목 종류로 구분
  assert.match(cards[43].front, /점유취득시효/);
  for (const kind of ["경제학원론", "부동산학원론", "회계학"]) {
    assert.equal(cards.filter((c) => c.kind === kind).length, 86, kind);
  }
  const questions = publicQuestions();
  assert.equal(questions.length, 462);
  assert.equal(questions.filter((q) => q.subject === "민법").length, 95);
  assert.equal(questions.filter((q) => q.subject === "경제학원론").length, 90);
  assert.equal(questions.filter((q) => q.subject === "부동산학원론").length, 90);
  assert.equal(questions.filter((q) => q.subject === "회계학").length, 93);
  assert.equal(questions.filter((q) => q.subject === "감정평가관계법규").length, 94);
  const essays = publicEssays();
  assert.equal(essays.length, 81);
  assert.equal(essays.filter((e) => e.subject === "감정평가실무").length, 27);
  assert.equal(essays.filter((e) => e.subject === "감정평가이론").length, 27);
  assert.equal(essays.filter((e) => e.subject === "감정평가 및 보상법규").length, 27);
});

test("배치 34 신규 자료: 연습 표시·정답 검산·출처", () => {
  const fresh = publicQuestions().filter((q) =>
    ["경제학원론", "부동산학원론", "회계학"].includes(q.subject));
  assert.equal(fresh.length, 273);
  for (const q of fresh) {
    assert.ok(q.stem.includes("[연습용]"), q.id);
    assert.ok(q.explanation.includes("직접 작성한 연습 문제"), q.id);
    assert.equal(new Set(q.choices).size, 5, q.id);
  }
  const byId = new Map(fresh.map((q) => [q.id, q]));
  assert.equal(byId.get("public-q-econ-multiplier").choices[byId.get("public-q-econ-multiplier").answerIndex], "400");
  assert.equal(byId.get("public-q-re-income").choices[byId.get("public-q-re-income").answerIndex], "12억 원");
  assert.equal(byId.get("public-q-acc-depreciation").choices[byId.get("public-q-acc-depreciation").answerIndex], "200만 원");
  for (const e of publicEssays().slice(-12)) {
    assert.ok(e.title.includes("[연습]"), e.id);
    assert.equal(e.rubric.reduce((sum, r) => sum + r.maxScore, 0), 30, e.id);
    assert.ok(e.rubric.some((r) => r.axis === "law" && r.legalBasis), e.id);
  }
  for (const src of PUBLIC_SOURCES) assert.ok(src.url.startsWith("https://"), src.title);
  assert.ok(PUBLIC_SOURCES.some((s) => s.url.includes("eiec.kdi.re.kr")));
  assert.ok(PUBLIC_SOURCES.some((s) => s.url.includes("kasb.or.kr")));
  const cards = publicCards(TODAY).slice(44, 62);
  for (const c of cards) assert.ok(c.back.includes("직접 작성한 개념 카드"), c.front);
});

test("배치 34 병합: 배치 33 상태에서 확장분만 추가·기록 보존·멱등", () => {
  const base = seedState(TODAY);
  const legacy = {
    ...base,
    cards: base.cards
      .filter((c) => !c.id.startsWith("public-card-") ||
        publicCards(TODAY).slice(0, 44).some((p) => p.id === c.id))
      .map((c) => (c.id === publicCards(TODAY)[1].id ? { ...c, reviews: 5, dueDate: "2027-01-15" } : c)),
    questions: base.questions.filter((q) => !q.id.startsWith("public-q-econ-") &&
      !q.id.startsWith("public-q-re-") && !q.id.startsWith("public-q-acc-")),
    essays: base.essays.filter((e) => !e.id.startsWith("public-essay-practice-") &&
      e.id !== "public-essay-theory-value-factors"),
  };
  assert.equal(publicPackStatus(legacy).complete, false);
  const once = mergePublicPack(legacy, TODAY);
  assert.equal(once.addedCards, 454);
  assert.equal(once.addedQuestions, 136);
  assert.equal(once.addedEssays, 13);
  const card = once.state.cards.find((c) => c.id === publicCards(TODAY)[1].id);
  assert.equal(card.reviews, 5);
  assert.equal(card.dueDate, "2027-01-15");
  assert.equal(publicPackStatus(once.state).complete, true);
  const twice = mergePublicPack(once.state, TODAY);
  assert.equal(
    twice.addedStatutes + twice.updatedStatutes + twice.addedCards +
      twice.addedQuestions + twice.addedEssays, 0);
});

test("배치 34 화면: 첫 화면 카드 추가 없음", () => {
  const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
  assert.ok(!page.includes("publicData"));
});
