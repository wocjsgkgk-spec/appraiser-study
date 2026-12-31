import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { packAudit } from "../src/lib/batch42.ts";
import { answerPositionExtremes, thinUnitsBySubject } from "../src/lib/batch43.ts";
import {
  PUBLIC_SOURCES,
  mergePublicPack,
  publicCards,
  publicEssays,
  publicPackDistribution,
  publicPackStatus,
  publicQuestions,
  publicStatutes,
} from "../src/lib/publicData.ts";
import { seedState } from "../src/lib/seed.ts";

const TODAY = "2026-12-23";

test("배치 43 감사: 팩 202·154·120·24, 중복·근거 누락 0, 얇은 단원 축소", () => {
  const audit = packAudit(
    publicStatutes(),
    publicCards(TODAY),
    publicQuestions(),
    publicEssays(),
  );
  assert.equal(audit.statutes, 461);
  assert.equal(audit.cards, 498);
  assert.equal(audit.questions, 462);
  assert.equal(audit.essays, 81);
  assert.equal(audit.duplicates, 0);
  assert.equal(audit.missingBasis, 0);
  assert.deepEqual(audit.answerIndexCounts, [91, 94, 91, 93, 93]);
  // 배치 42 얇은 단원 20곳 중 헌법·기본개념·승수·시장실패·부동산 특성·
  // 3방식·공시지가기준법·개념체계·충당부채·현금흐름표를 메웠다.
  assert.equal(audit.thinUnits.length, 0);
  for (const filled of ["헌법", "승수", "시장실패", "충당부채", "현금흐름표"]) {
    assert.ok(!audit.thinUnits.some((u) => u.endsWith(`/${filled}`)), filled);
  }
});

test("배치 43 분포: 카드 과목별 18장, 연습 22·23·23·29·23, 논술 과목별 8개", () => {
  const dist = publicPackDistribution();
  for (const kind of ["민법", "경제학원론", "부동산학원론", "감정평가관계법규", "회계학"]) {
    assert.equal(dist.cardsByKind[kind], 86, kind);
  }
  assert.equal(dist.cardsByKind["시험 제도"], 44);
  assert.equal(dist.questionsBySubject["민법"], 95);
  assert.equal(dist.questionsBySubject["감정평가관계법규"], 94);
  for (const subject of ["경제학원론", "부동산학원론"]) {
    assert.equal(dist.questionsBySubject[subject], 90, subject);
  }
  assert.equal(dist.questionsBySubject["회계학"], 93);
  for (const subject of ["감정평가실무", "감정평가이론", "감정평가 및 보상법규"]) {
    assert.equal(dist.essaysBySubject[subject], 27, subject);
  }
});

test("배치 43 신규 조문: 2026-12-23 원문 대조분 출처·확인일", () => {
  const fresh = publicStatutes().filter(
    (s) => s.checkedAt === "2026-12-23" && s.id.startsWith("public-statute-civil-1"),
  );
  const byId = new Map(publicStatutes().map((s) => [s.id, s]));
  for (const n of [189, 190, 191, 193, 196, 198, 199, 201, 202, 203]) {
    const s = byId.get(`public-statute-civil-${n}`);
    assert.ok(s, `민법 제${n}조`);
    assert.equal(s.checkedAt, "2026-12-23");
    assert.match(s.sourceUrl, /^https:\/\/www\.law\.go\.kr/);
  }
  assert.match(byId.get("public-statute-civil-189").body, /인도받은 것으로 본다/);
  assert.match(byId.get("public-statute-civil-191").body, /점유권에 관하여는 전2항의 규정을 적용하지 아니한다/);
  assert.match(byId.get("public-statute-civil-201").body, /선의의 점유자는 점유물의 과실을 취득한다/);
  assert.ok(fresh.length >= 10);
  assert.ok(PUBLIC_SOURCES.some((s) => s.checkedAt === "2026-12-23" && s.title.includes("제189")));
});

test("배치 43 신규 자료: 연습 표시·정답 분산·논술 축 분리·총점 30", () => {
  const freshQ = publicQuestions().slice(-354, -342);
  assert.ok(freshQ.every((q) => q.stem.startsWith("[연습용]")));
  assert.ok(freshQ.every((q) => q.answerIndex !== 1 && q.answerIndex !== 2));
  for (const essay of publicEssays().slice(-60, -57)) {
    assert.ok(essay.title.startsWith("[연습]"), essay.id);
    assert.equal(essay.rubric.reduce((s, r) => s + r.maxScore, 0), 30, essay.id);
    assert.ok(essay.rubric.filter((r) => r.axis === "law").every((r) => r.legalBasis), essay.id);
    assert.ok(essay.rubric.some((r) => r.axis === "ai"), essay.id);
  }
  for (const card of publicCards(TODAY).slice(-359, -344)) {
    assert.match(card.back, /확인\)$/, card.front);
  }
});

test("배치 43 병합: 구버전 상태에서 확장분만 추가·기록 보존·멱등", () => {
  const base = seedState(TODAY);
  const freshStatuteIds = new Set(
    [189, 190, 191, 193, 196, 198, 199, 201, 202, 203].map(
      (n) => `public-statute-civil-${n}`,
    ),
  );
  const legacy = {
    ...base,
    statutes: base.statutes.filter((s) => !freshStatuteIds.has(s.id)),
    cards: base.cards
      .filter((c) => !c.id.startsWith("public-card-") || publicCards(TODAY).slice(0, 119).some((p) => p.id === c.id))
      .map((c) => (c.id === publicCards(TODAY)[118].id ? { ...c, reviews: 3, dueDate: "2027-01-15" } : c)),
    questions: base.questions.slice(0, base.questions.length - 22),
    essays: base.essays.slice(0, base.essays.length - 6),
  };
  assert.equal(publicPackStatus(legacy).complete, false);
  const once = mergePublicPack(legacy, TODAY);
  assert.equal(once.addedStatutes, 10);
  assert.equal(once.addedCards, 379);
  assert.equal(once.addedQuestions, 22);
  assert.equal(once.addedEssays, 6);
  const kept = once.state.cards.find((c) => c.id === publicCards(TODAY)[118].id);
  assert.equal(kept.reviews, 3);
  assert.equal(kept.dueDate, "2027-01-15");
  assert.equal(publicPackStatus(once.state).complete, true);
  const twice = mergePublicPack(once.state, TODAY);
  assert.equal(twice.addedStatutes + twice.addedCards + twice.addedQuestions + twice.addedEssays, 0);
});

test("배치 43 로직: 얇은 단원 과목별 묶기·정답 위치 극값", () => {
  const groups = thinUnitsBySubject([
    "경제학원론/거시경제",
    "회계학/리스",
    "회계학/자본",
    "민법",
  ]);
  assert.deepEqual(groups, [
    { subject: "경제학원론", units: ["거시경제"] },
    { subject: "회계학", units: ["리스", "자본"] },
    { subject: "민법", units: ["민법"] },
  ]);
  assert.deepEqual(answerPositionExtremes([27, 36, 27, 29, 25]), {
    most: 2,
    mostCount: 36,
    least: 5,
    leastCount: 25,
  });
});

test("화면 구조: 타이머 탭 축소·레이더 압축·사용량 접이식·문항 제목", () => {
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  assert.match(css, /배치 43: 유휴 타이머 탭/);
  assert.match(css, /\.radar-svg\{max-width:228px\}/);
  const backup = readFileSync(new URL("../src/components/BackupTab.tsx", import.meta.url), "utf8");
  assert.match(backup, /<span>AI 채점 사용량<\/span>/);
  const essay = readFileSync(new URL("../src/components/EssayTab.tsx", import.meta.url), "utf8");
  assert.match(essay, /title=\{essay \?/);
  const law = readFileSync(new URL("../src/components/LawTab.tsx", import.meta.url), "utf8");
  assert.match(law, /thinUnitsBySubject/);
  assert.match(law, /answerPositionExtremes/);
});
