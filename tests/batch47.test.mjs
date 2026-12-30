import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const TODAY = "2026-12-24";
const data = await import("../src/lib/publicData.ts");
const { packAudit } = await import("../src/lib/batch42.ts");
const { subjectAnswerBias } = await import("../src/lib/batch47.ts");
const { seedState } = await import("../src/lib/seed.ts");

test("배치 47 감사: 팩 224·184·158·33, 얇은 단원·중복·근거 누락 0", () => {
  const audit = packAudit(
    data.publicStatutes(),
    data.publicCards(TODAY),
    data.publicQuestions(),
    data.publicEssays(),
  );
  assert.equal(audit.statutes, 425);
  assert.equal(audit.cards, 436);
  assert.equal(audit.questions, 412);
  assert.equal(audit.essays, 75);
  assert.equal(audit.duplicates, 0);
  assert.equal(audit.missingBasis, 0);
  assert.deepEqual(audit.thinUnits, []);
  assert.deepEqual(audit.answerIndexCounts, [81, 84, 81, 83, 83]);
});

test("배치 47 신규 조문: 용익·담보물권 원문·출처·확인일", () => {
  const ids = [279, 280, 282, 283, 287, 291, 303, 312, 320, 356, 366];
  const fresh = data.publicStatutes().filter(
    (s) => ids.some((n) => s.id === `public-statute-civil-${n}`) || s.id === "public-statute-civil-289-2",
  );
  assert.equal(fresh.length, 12);
  const byId = new Map(fresh.map((s) => [s.id, s]));
  assert.match(byId.get("public-statute-civil-280").body, /30년/);
  assert.match(byId.get("public-statute-civil-303").body, /농경지는 전세권의 목적으로 하지 못한다/);
  assert.match(byId.get("public-statute-civil-366").body, /지상권을 설정한 것으로/);
  for (const s of fresh) {
    assert.equal(s.checkedAt, TODAY);
    assert.match(s.sourceUrl, /^https:\/\/www\.law\.go\.kr/);
  }
  assert.ok(data.PUBLIC_SOURCES.some((s) => s.checkedAt === TODAY && s.title.includes("제279")));
});

test("배치 47 신규 자료: 연습 표시·정답 검산·논술 축 분리·총점 30", () => {
  const freshQ = data.publicQuestions().slice(-268, -254);
  assert.ok(freshQ.every((q) => q.stem.startsWith("[연습용]")));
  assert.ok(freshQ.every((q) => q.answerIndex !== 1), "신규 정답 2번 회피");
  const byId = new Map(freshQ.map((q) => [q.id, q]));
  const answer = (id) => byId.get(id).choices[byId.get(id).answerIndex];
  assert.match(answer("public-q-civil-280"), /30년/);
  assert.match(answer("public-q-civil-312"), /1년으로 한다/);
  assert.match(answer("public-q-law-312"), /상한 10년/);
  for (const essay of data.publicEssays().slice(-45, -42)) {
    assert.ok(essay.title.startsWith("[연습]"), essay.id);
    assert.equal(essay.rubric.reduce((s, r) => s + r.maxScore, 0), 30, essay.id);
    assert.ok(essay.rubric.filter((r) => r.axis === "law").every((r) => r.legalBasis), essay.id);
    assert.ok(essay.rubric.some((r) => r.axis === "ai"), essay.id);
  }
  for (const card of data.publicCards(TODAY).slice(-272, -262)) {
    assert.match(card.back, /확인\)$/, card.front);
  }
  // 중복 교체: 디플레이터·질적특성 동일 수치/주제 문항이 하나씩만 남는다.
  const stems = data.publicQuestions().map((q) => q.stem);
  assert.equal(stems.filter((s) => s.includes("GDP디플레이터")).length, 1);
  assert.equal(stems.filter((s) => s.includes("근본적 질적")).length, 1);
});

test("배치 47 편중 로직: 관계법규 2번 편중을 잡아낸다", () => {
  const rows = subjectAnswerBias(data.publicQuestions());
  const law = rows.find((r) => r.subject === "감정평가관계법규");
  assert.equal(law.topPosition, 2);
  assert.ok(law.topRatio > 0.3, String(law.topRatio)); // 배치 61에서 2번 아닌 보강으로 0.35 아래로 완화
  assert.deepEqual(subjectAnswerBias([{ subject: "x", answerIndex: 9 }]), []);
  const lawTab = readFileSync(new URL("../src/components/LawTab.tsx", import.meta.url), "utf8");
  assert.match(lawTab, /과목별 정답 편중/);
  assert.match(lawTab, /subjectAnswerBias/);
});

test("배치 47 병합: 구버전 상태에서 확장분만 추가·기록 보존·멱등", () => {
  const base = seedState(TODAY);
  const legacy = {
    ...base,
    statutes: base.statutes.filter(
      (s) => !/^public-statute-civil-(279|280|282|283|287|289-2|291|303|312|320|356|366)$/.test(s.id),
    ),
    cards: base.cards
      .filter((c) => !c.id.startsWith("public-card-") || data.publicCards(TODAY).slice(0, 164).some((p) => p.id === c.id))
      .map((c) => (c.id === data.publicCards(TODAY)[163].id ? { ...c, reviews: 3, dueDate: "2027-02-01" } : c)),
    questions: base.questions.slice(0, base.questions.length - 14),
    essays: base.essays.slice(0, base.essays.length - 3),
  };
  assert.equal(data.publicPackStatus(legacy).complete, false);
  const once = data.mergePublicPack(legacy, TODAY);
  assert.equal(once.addedStatutes, 12);
  assert.equal(once.addedCards, 272);
  assert.equal(once.addedQuestions, 14);
  assert.equal(once.addedEssays, 3);
  const kept = once.state.cards.find((c) => c.id === data.publicCards(TODAY)[163].id);
  assert.equal(kept.reviews, 3);
  assert.equal(kept.dueDate, "2027-02-01");
  assert.equal(data.publicPackStatus(once.state).complete, true);
  const twice = data.mergePublicPack(once.state, TODAY);
  assert.equal(twice.addedStatutes + twice.addedCards + twice.addedQuestions + twice.addedEssays, 0);
});
