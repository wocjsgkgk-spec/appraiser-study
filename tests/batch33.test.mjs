import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { seedState } from "../src/lib/seed.ts";
import {
  PUBLIC_DATA_CHECKED_AT, PUBLIC_SOURCES, mergePublicPack, publicCards,
  publicEssays, publicPackStatus, publicQuestions, publicStatutes,
} from "../src/lib/publicData.ts";

const TODAY = "2026-12-22";

test("배치 33 공개 팩: 조문 163·카드 44·연습 32·논술 8, 중복 없음", () => {
  const statutes = publicStatutes();
  assert.equal(statutes.length, 461);
  assert.equal(new Set(statutes.map((s) => s.id)).size, 461);
  assert.equal(new Set(statutes.map((s) => `${s.lawName}|${s.article}`)).size, 461);
  const cards = publicCards(TODAY);
  assert.equal(cards.length, 498);
  assert.equal(new Set(cards.map((c) => c.id)).size, 498);
  assert.equal(new Set(cards.map((c) => c.front)).size, 498);
  // 배치 79: 카드 id는 앞면 해시 안정 ID라 순서가 바뀌어도 복습 기록이 어긋나지 않는다.
  assert.match(cards[0].id, /^public-card-h-[0-9a-f]{16}$/);
  assert.match(cards[29].front, /물권법정주의/);
  assert.match(cards[30].front, /관련부처/);
  const questions = publicQuestions();
  assert.equal(questions.length, 462);
  assert.equal(new Set(questions.map((q) => q.id)).size, 462);
  assert.ok(questions.filter((q) => q.subject === "민법").length >= 6);
  const essays = publicEssays();
  assert.equal(essays.length, 81);
  assert.equal(new Set(essays.map((e) => e.id)).size, 81);
  assert.ok(essays.some((e) => e.subject === "감정평가실무"));
  assert.ok(essays.some((e) => e.subject === "감정평가 및 보상법규"));
});

test("배치 33 조문: 미수록 핵심 조문 원문·출처·확인일", () => {
  const byId = new Map(publicStatutes().map((s) => [s.id, s]));
  assert.match(byId.get("public-statute-rule-24").body, /수정재무상태표/);
  assert.match(byId.get("public-statute-rule-19").body, /광업재단을 감정평가할 때에 수익환원법/);
  assert.match(byId.get("public-statute-appraisal-act-12").body, /복권되지 아니한 사람/);
  assert.match(byId.get("public-statute-appraisal-act-16").body, /5년간 시험에 응시할 수 없다/);
  assert.match(byId.get("public-statute-land-comp-23").body, /1년이 되는 날의 다음 날/);
  assert.match(byId.get("public-statute-land-comp-91").body, /10년 이내/);
  assert.match(byId.get("public-statute-price-act-8").body, /토지가격비준표/);
  assert.match(byId.get("public-statute-land-plan-78-1").body, /1천500퍼센트 이하/);
  assert.match(byId.get("public-statute-civil-104").body, /궁박, 경솔 또는 무경험/);
  assert.match(byId.get("public-statute-civil-245").body, /20년간 소유의 의사로/);
  assert.match(byId.get("public-statute-constitution-37").body, /본질적인 내용을 침해할 수 없다/);
  assert.match(byId.get("public-statute-decree-15").body, /4주/);
  for (const s of publicStatutes()) {
    assert.ok(s.sourceUrl.startsWith("https://"), `${s.id} 출처 URL`);
    assert.ok(s.checkedAt >= "2026-12-21", `${s.id} 확인일`);
    assert.equal(s.needsCheck, false);
    assert.ok(!s.body.includes("[요약"), `${s.id} 요약본 아님`);
    assert.ok(s.body.length > 10, `${s.id} 본문`);
  }
  assert.equal(PUBLIC_DATA_CHECKED_AT, TODAY);
  for (const src of PUBLIC_SOURCES) {
    assert.ok(src.url.startsWith("https://"), src.title);
    assert.ok(["2026-12-21", TODAY, "2026-12-23", "2026-12-24", "2026-12-25"].includes(src.checkedAt), src.title);
  }
  assert.ok(PUBLIC_SOURCES.some((s) => s.note.includes("1644-8000")));
});

test("배치 33 연습·논술: [연습용] 표시와 정답 범위", () => {
  for (const q of publicQuestions()) {
    assert.ok(q.stem.includes("[연습용]"), q.id);
    assert.ok(q.explanation.includes("직접 작성한 연습 문제"), q.id);
    assert.equal(q.choices.length, 5, q.id);
    assert.equal(new Set(q.choices).size, 5, `${q.id} 보기 중복 없음`);
    assert.ok(q.answerIndex >= 0 && q.answerIndex < 5, q.id);
  }
  for (const e of publicEssays()) {
    assert.ok(e.title.includes("[연습]"), e.id);
    assert.ok(e.prompt.includes("직접 작성한 연습 문항"), e.id);
    assert.ok(e.rubric.some((r) => r.axis === "law" && r.legalBasis), e.id);
    assert.equal(e.rubric.reduce((sum, r) => sum + r.maxScore, 0), 30, e.id);
  }
});

test("배치 33 병합: 구버전(배치 32) 상태에서 확장분만 추가·기록 보존·멱등", () => {
  const base = seedState(TODAY);
  const legacy = {
    ...base,
    statutes: base.statutes.filter((s) => ![
      "public-statute-rule-24", "public-statute-appraisal-act-12",
      "public-statute-land-comp-91", "public-statute-civil-245",
    ].includes(s.id)),
    cards: base.cards
      .filter((c) => !c.id.startsWith("public-card-") ||
        publicCards(TODAY).slice(0, 30).some((p) => p.id === c.id))
      .map((c) => (c.id === publicCards(TODAY)[0].id ? { ...c, reviews: 9, dueDate: "2027-03-01" } : c)),
    questions: base.questions.filter((q) => q.id !== "public-q-comp-91"),
    essays: base.essays.filter((e) => e.id !== "public-essay-comp-procedure"),
  };
  const before = publicPackStatus(legacy);
  assert.equal(before.complete, false);
  assert.equal(before.statutesTotal, 461);
  assert.equal(before.cardsTotal, 498);

  const once = mergePublicPack(legacy, TODAY);
  assert.equal(once.addedStatutes, 4);
  assert.equal(once.addedCards, 468);
  assert.equal(once.addedQuestions, 1);
  assert.equal(once.addedEssays, 1);
  const card = once.state.cards.find((c) => c.id === publicCards(TODAY)[0].id);
  assert.equal(card.reviews, 9);
  assert.equal(card.dueDate, "2027-03-01");
  assert.equal(publicPackStatus(once.state).complete, true);

  const twice = mergePublicPack(once.state, TODAY);
  assert.equal(
    twice.addedStatutes + twice.updatedStatutes + twice.addedCards +
      twice.addedQuestions + twice.addedEssays,
    0,
  );
  assert.equal(twice.state.statutes.length, once.state.statutes.length);
  assert.equal(twice.state.cards.length, once.state.cards.length);
});

test("배치 33 결함 수정: 앞면·조문명을 다듬어도 팩 상태가 미완성으로 남지 않는다", () => {
  const base = seedState(TODAY);
  const edited = {
    ...base,
    statutes: base.statutes.map((s) =>
      s.id === "public-statute-rule-24" ? { ...s, article: "제24조(내 메모)" } : s),
    cards: base.cards.map((c) =>
      c.id === publicCards(TODAY)[43].id ? { ...c, front: "내가 고친 앞면" } : c),
  };
  assert.equal(publicPackStatus(edited).complete, true);
  // 병합해도 중복 카드·조문이 생기지 않는다.
  const merged = mergePublicPack(edited, TODAY);
  assert.equal(merged.addedCards, 0);
  assert.equal(merged.state.cards.length, edited.cards.length);
  assert.equal(merged.state.statutes.length, edited.statutes.length);
});

test("배치 33 화면: 첫 화면 카드 추가 없음", () => {
  const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
  assert.ok(!page.includes("publicData"), "첫 화면에 공개 자료 카드를 쌓지 않는다");
});
