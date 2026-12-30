import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { seedState } from "../src/lib/seed.ts";
import {
  PUBLIC_DATA_CHECKED_AT, PUBLIC_SOURCES, mergePublicPack, publicCards,
  publicEssays, publicPackStatus, publicQuestions, publicStatutes,
} from "../src/lib/publicData.ts";

const TODAY = "2026-12-22";

test("배치 32 공개 팩: 조문 163·카드 44·연습 32·논술 8 (배치 33 확장 반영), 중복 없음", () => {
  const statutes = publicStatutes();
  assert.equal(statutes.length, 425);
  assert.equal(new Set(statutes.map((s) => s.id)).size, 425);
  assert.equal(new Set(statutes.map((s) => `${s.lawName}|${s.article}`)).size, 425);
  const cards = publicCards(TODAY);
  assert.equal(cards.length, 436);
  assert.equal(new Set(cards.map((c) => c.id)).size, 436);
  assert.equal(new Set(cards.map((c) => c.front)).size, 436);
  const questions = publicQuestions();
  assert.equal(questions.length, 412);
  assert.equal(new Set(questions.map((q) => q.id)).size, 412);
  const essays = publicEssays();
  assert.equal(essays.length, 75);
  assert.equal(new Set(essays.map((e) => e.id)).size, 75);
  // 1차·2차 같은 비중: 민법 연습과 보상법규 논술이 함께 있다.
  assert.ok(questions.filter((q) => q.subject === "민법").length >= 3);
  assert.ok(essays.some((e) => e.subject === "감정평가 및 보상법규"));
});

test("배치 32 조문: 원문 핵심 문구·출처·확인일 기록", () => {
  const byId = new Map(publicStatutes().map((s) => [s.id, s]));
  assert.match(byId.get("public-statute-rule-7").body, /용도상 불가분의 관계/);
  assert.match(byId.get("public-statute-rule-9").body, /가격조사를 완료한 날짜/);
  assert.match(byId.get("public-statute-land-comp-67").body, /협의 성립 당시의 가격/);
  assert.match(byId.get("public-statute-land-comp-68").body, /감정평가법인등 3인/);
  assert.match(byId.get("public-statute-price-act-9").body, /일반적인 토지거래의 지표/);
  assert.match(byId.get("public-statute-land-plan-38").body, /도시의 무질서한 확산을 방지/);
  assert.equal(byId.get("public-statute-land-plan-38").effectiveAt, "2026-07-01");
  assert.match(byId.get("public-statute-civil-185").body, /임의로 창설하지 못한다/);
  assert.match(byId.get("public-statute-decree-13").body, /제1차 시험: 4만원/);
  assert.match(byId.get("public-statute-appraisal-act-15").body, /다음 회의 시험에 한정/);
  for (const s of publicStatutes()) {
    assert.ok(s.sourceUrl.startsWith("https://"), `${s.id} 출처 URL`);
    assert.ok(s.checkedAt >= "2026-12-21", `${s.id} 확인일`);
    assert.equal(s.needsCheck, false);
    assert.ok(!s.body.includes("[요약"), `${s.id} 요약본 아님`);
  }
  assert.equal(PUBLIC_DATA_CHECKED_AT, TODAY);
  for (const src of PUBLIC_SOURCES) assert.ok(src.url.startsWith("https://"));
  // 출처 목록 key 중복 방지: 제목+URL 조합이 유일하다.
  assert.equal(
    new Set(PUBLIC_SOURCES.map((s) => `${s.title}-${s.url}`)).size,
    PUBLIC_SOURCES.length,
  );
});

test("배치 32 연습·논술: [연습용] 표시와 정답 범위", () => {
  for (const q of publicQuestions()) {
    assert.ok(q.stem.includes("[연습용]"), q.id);
    assert.ok(q.explanation.includes("직접 작성한 연습 문제"), q.id);
    assert.equal(q.choices.length, 5, q.id);
    assert.ok(q.answerIndex >= 0 && q.answerIndex < 5, q.id);
  }
  for (const e of publicEssays()) {
    assert.ok(e.title.includes("[연습]"), e.id);
    assert.ok(e.prompt.includes("직접 작성한 연습 문항"), e.id);
    assert.ok(e.rubric.some((r) => r.axis === "law" && r.legalBasis), e.id);
  }
});

test("배치 32 병합: 구버전(배치 30) 상태에서 확장분만 추가·기록 보존·멱등", () => {
  const base = seedState(TODAY);
  const newIds = new Set([
    "public-statute-rule-7", "public-statute-land-comp-67",
    "public-statute-price-act-10", "public-statute-civil-185",
  ]);
  const legacy = {
    ...base,
    statutes: base.statutes.filter((s) => !newIds.has(s.id)),
    cards: base.cards
      .filter((c) => publicCards(TODAY).slice(0, 16).some((p) => p.id === c.id) || !c.id.startsWith("public-card-"))
      .map((c) => (c.id === publicCards(TODAY)[0].id ? { ...c, reviews: 7, dueDate: "2027-02-01" } : c)),
    questions: base.questions.filter((q) => q.id !== "public-q-comp-67"),
    essays: base.essays.filter((e) => e.id !== "public-essay-comp-principles"),
  };
  // 상태 표시가 연습·논술 누락을 잡는다(배치 32 결함 수정).
  const before = publicPackStatus(legacy);
  assert.equal(before.complete, false);
  assert.equal(before.questionsTotal, 412);
  assert.equal(before.essaysTotal, 75);

  const once = mergePublicPack(legacy, TODAY);
  assert.equal(once.addedStatutes, 4);
  assert.equal(once.addedCards, 420);
  assert.equal(once.addedQuestions, 1);
  assert.equal(once.addedEssays, 1);
  const card = once.state.cards.find((c) => c.id === publicCards(TODAY)[0].id);
  assert.equal(card.reviews, 7);
  assert.equal(card.dueDate, "2027-02-01");
  assert.equal(publicPackStatus(once.state).complete, true);

  const twice = mergePublicPack(once.state, TODAY);
  assert.equal(
    twice.addedStatutes + twice.updatedStatutes + twice.addedCards +
      twice.addedQuestions + twice.addedEssays,
    0,
  );
  assert.equal(twice.state.statutes.length, once.state.statutes.length);
  assert.equal(twice.state.cards.length, once.state.cards.length);
  assert.equal(twice.state.questions.length, once.state.questions.length);
  assert.equal(twice.state.essays.length, once.state.essays.length);
});

test("배치 32 화면: 법령 탭 팩 상태에 연습·논술 포함, 첫 화면 카드 추가 없음", () => {
  const law = readFileSync(new URL("../src/components/LawTab.tsx", import.meta.url), "utf8");
  assert.match(law, /pack\.questions/);
  assert.match(law, /pack\.essays/);
  assert.match(law, /src\.title.*src\.url/);
  const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
  assert.ok(!page.includes("publicData"), "첫 화면에 공개 자료 카드를 쌓지 않는다");
});
