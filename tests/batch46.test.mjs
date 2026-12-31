import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const TODAY = "2026-12-24";
const data = await import("../src/lib/publicData.ts");
const { packAudit } = await import("../src/lib/batch42.ts");
const { checkedAtCounts, latestCheckedAt } = await import("../src/lib/batch46.ts");
const { seedState } = await import("../src/lib/seed.ts");

test("배치 46 감사: 팩 224·184·158·33, 얇은 단원·중복·근거 누락 0", () => {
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
});

test("배치 46 최신성: 팩 제목 확인일은 실제 최신 확인일", () => {
  assert.equal(latestCheckedAt(data.publicStatutes(), data.PUBLIC_SOURCES), "2026-12-31");
  assert.deepEqual(checkedAtCounts(data.publicStatutes()), [
    { checkedAt: "2026-12-21", count: 12 },
    { checkedAt: "2026-12-22", count: 151 },
    { checkedAt: "2026-12-23", count: 20 },
    { checkedAt: "2026-12-24", count: 71 },
    { checkedAt: "2026-12-25", count: 132 },
    { checkedAt: "2026-12-30", count: 39 },
    { checkedAt: "2026-12-31", count: 36 },
  ]);
  assert.equal(latestCheckedAt([{ checkedAt: "깨짐" }, {}]), "");
  assert.deepEqual(checkedAtCounts([{ checkedAt: "2026-1-1" }, {}]), []);
  const law = readFileSync(new URL("../src/components/LawTab.tsx", import.meta.url), "utf8");
  assert.match(law, /최신 확인 \{latestCheckedAt/);
  assert.match(law, /조문 확인일별/);
  assert.doesNotMatch(law, /PUBLIC_DATA_CHECKED_AT\} 확인/);
});

test("배치 46 신규 조문: 민법 제269~278조 원문·출처·확인일", () => {
  const fresh = data.publicStatutes().filter((s) => /^public-statute-civil-2(69|7\d|78)$/.test(s.id));
  assert.equal(fresh.length, 11);
  const byId = new Map(fresh.map((s) => [s.id, s]));
  assert.match(byId.get("public-statute-civil-269").body, /법원에 그 분할을 청구/);
  assert.match(byId.get("public-statute-civil-272").body, /합유자 전원의 동의/);
  assert.match(byId.get("public-statute-civil-273").body, /분할을 청구하지 못한다/);
  assert.match(byId.get("public-statute-civil-276").body, /사원총회의 결의/);
  assert.match(byId.get("public-statute-civil-278").body, /소유권 이외의 재산권에 준용/);
  for (const s of fresh) {
    assert.equal(s.checkedAt, TODAY);
    assert.match(s.sourceUrl, /^https:\/\/www\.law\.go\.kr/);
  }
  assert.ok(data.PUBLIC_SOURCES.some((s) => s.checkedAt === TODAY && s.title.includes("제269~278조")));
});

test("배치 46 신규 자료: 연습 표시·정답 검산·논술 축 분리·총점 30", () => {
  const freshQ = data.publicQuestions().slice(-328, -318);
  assert.ok(freshQ.every((q) => q.stem.startsWith("[연습용]")));
  assert.ok(freshQ.every((q) => q.answerIndex !== 1), "신규 정답 2번 회피");
  const byId = new Map(freshQ.map((q) => [q.id, q]));
  const answer = (id) => byId.get(id).choices[byId.get(id).answerIndex];
  assert.equal(answer("public-q-civil-272"), "합유자 전원의 동의");
  assert.equal(answer("public-q-econ-gdp-deflator"), "5"); // 배치 47에서 승수 문항으로 교체
  assert.equal(answer("public-q-acc-balance-sheet-46"), "자산=부채+자본");
  for (const essay of data.publicEssays().slice(-54, -51)) {
    assert.ok(essay.title.startsWith("[연습]"), essay.id);
    assert.equal(essay.rubric.reduce((s, r) => s + r.maxScore, 0), 30, essay.id);
    assert.ok(essay.rubric.filter((r) => r.axis === "law").every((r) => r.legalBasis), essay.id);
    assert.ok(essay.rubric.some((r) => r.axis === "ai"), essay.id);
  }
  for (const card of data.publicCards(TODAY).slice(-324, -314)) {
    assert.match(card.back, /확인\)$/, card.front);
  }
});

test("배치 46 병합: 구버전 상태에서 확장분만 추가·기록 보존·멱등", () => {
  const base = seedState(TODAY);
  const legacy = {
    ...base,
    statutes: base.statutes.filter((s) => !/^public-statute-civil-2(69|7\d|78)$/.test(s.id) && !/^public-statute-civil-(279|280|282|283|287|289-2|291|303|312|320|356|366)$/.test(s.id)),
    cards: base.cards
      .filter((c) => !c.id.startsWith("public-card-") || data.publicCards(TODAY).slice(0, 154).some((p) => p.id === c.id))
      .map((c) => (c.id === data.publicCards(TODAY)[153].id ? { ...c, reviews: 4, dueDate: "2027-02-01" } : c)),
    questions: base.questions.slice(0, base.questions.length - 22),
    essays: base.essays.slice(0, base.essays.length - 6),
  };
  assert.equal(data.publicPackStatus(legacy).complete, false);
  const once = data.mergePublicPack(legacy, TODAY);
  assert.equal(once.addedStatutes, 22);
  assert.equal(once.addedCards, 344);
  assert.equal(once.addedQuestions, 22);
  assert.equal(once.addedEssays, 6);
  const kept = once.state.cards.find((c) => c.id === data.publicCards(TODAY)[153].id);
  assert.equal(kept.reviews, 4);
  assert.equal(kept.dueDate, "2027-02-01");
  assert.equal(data.publicPackStatus(once.state).complete, true);
  const twice = data.mergePublicPack(once.state, TODAY);
  assert.equal(twice.addedStatutes + twice.addedCards + twice.addedQuestions + twice.addedEssays, 0);
});

test("화면 구조: 백업 행동 우선·QR 접기, 체크 라벨·집중 과제 행", () => {
  const backup = readFileSync(new URL("../src/components/BackupTab.tsx", import.meta.url), "utf8");
  assert.ok(backup.indexOf("백업 ZIP 한 번에 내보내기") < backup.indexOf("휴대폰으로 앱 열기 (QR)"));
  assert.match(backup, /className="app-qr"/);
  assert.match(backup, /size=\{72\}/);
  const essay = readFileSync(new URL("../src/components/EssayTab.tsx", import.meta.url), "utf8");
  const mock = readFileSync(new URL("../src/components/EssayMock.tsx", import.meta.url), "utf8");
  assert.match(essay, /className="check-label"/);
  assert.match(mock, /className="check-label"/);
  const stats = readFileSync(new URL("../src/components/StatsTab.tsx", import.meta.url), "utf8");
  assert.match(stats, /focus-item-main/);
  assert.match(stats, /focus-go/);
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.check-label\{[^}]*min-height:44px/);
  assert.match(css, /\.focus-list \.focus-go\{[^}]*min-height:44px/);
});
