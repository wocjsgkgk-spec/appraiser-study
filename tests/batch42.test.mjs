import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { packAudit } from "../src/lib/batch42.ts";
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

test("배치 42 감사: 팩 173·119·108·21, 중복·근거 누락 0", () => {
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
  // 정답 위치: 기존 2번 편중(35개)을 신규분이 키우지 않았다.
  assert.deepEqual(audit.answerIndexCounts, [91, 94, 91, 93, 93]);
  assert.equal(audit.thinUnits.length, 0);
  assert.ok(!audit.thinUnits.includes("감정평가관계법규/국토계획법"));
});

test("배치 42 분포: 카드 과목별 15장, 연습 20·20·20·28·20, 논술 과목별 7개", () => {
  const dist = publicPackDistribution();
  for (const kind of ["민법", "경제학원론", "부동산학원론", "감정평가관계법규", "회계학"]) {
    assert.equal(dist.cardsByKind[kind], 86, kind);
  }
  assert.equal(dist.cardsByKind["시험 제도"], 44);
  assert.equal(dist.questionsBySubject["민법"], 95);
  for (const subject of ["경제학원론", "부동산학원론"]) {
    assert.equal(dist.questionsBySubject[subject], 90, subject);
  }
  assert.equal(dist.questionsBySubject["회계학"], 93);
  assert.equal(dist.questionsBySubject["감정평가관계법규"], 94);
  for (const subject of ["감정평가실무", "감정평가이론", "감정평가 및 보상법규"]) {
    assert.equal(dist.essaysBySubject[subject], 27, subject);
  }
});

test("배치 42 신규 조문: 2026-12-23 원문 대조분 출처·확인일", () => {
  const fresh = publicStatutes().filter((s) => s.checkedAt === "2026-12-23");
  assert.equal(fresh.length, 20);
  const byId = new Map(fresh.map((s) => [s.id, s]));
  assert.match(byId.get("public-statute-civil-105").body, /그 의사에 의한다/);
  assert.match(byId.get("public-statute-civil-162").body, /채권은 10년간/);
  assert.match(byId.get("public-statute-civil-195").body, /그 타인만을 점유자로 한다/);
  assert.match(byId.get("public-statute-plan-56-1").body, /토지 분할\(건축물이 있는 대지의 분할은 제외한다\)/);
  assert.match(byId.get("public-statute-plan-58-1").body, /기반시설의 설치나 그에 필요한 용지의 확보계획이 적절할 것/);
  for (const s of fresh) assert.match(s.sourceUrl, /^https:\/\/www\.law\.go\.kr/);
  assert.ok(PUBLIC_SOURCES.some((s) => s.checkedAt === "2026-12-23" && s.title.includes("제56조")));
});

test("배치 42 신규 자료: 연습 표시·정답 검산·논술 축 분리·총점 30", () => {
  const freshQ = publicQuestions().slice(-368, -354);
  assert.ok(freshQ.every((q) => q.stem.startsWith("[연습용]")));
  assert.ok(freshQ.every((q) => q.answerIndex !== 1 && q.answerIndex !== 2));
  const byId = new Map(freshQ.map((q) => [q.id, q]));
  assert.equal(byId.get("public-q-econ-fisher").choices[byId.get("public-q-econ-fisher").answerIndex], "3%");
  assert.equal(byId.get("public-q-re-ltv").choices[byId.get("public-q-re-ltv").answerIndex], "60%");
  for (const essay of publicEssays().slice(-63, -60)) {
    assert.ok(essay.title.startsWith("[연습]"), essay.id);
    assert.equal(essay.rubric.reduce((s, r) => s + r.maxScore, 0), 30, essay.id);
    assert.ok(essay.rubric.filter((r) => r.axis === "law").every((r) => r.legalBasis), essay.id);
    assert.ok(essay.rubric.some((r) => r.axis === "ai"), essay.id);
  }
  for (const card of publicCards(TODAY).slice(-374, -359)) {
    assert.match(card.back, /확인\)$/, card.front);
  }
});

test("배치 42 병합: 구버전 상태에서 확장분만 추가·기록 보존·멱등", () => {
  const base = seedState(TODAY);
  const freshStatuteIds = new Set(
    publicStatutes().filter((s) => s.checkedAt === "2026-12-23").map((s) => s.id),
  );
  // 배치 43 조문 10개도 2026-12-23 확인분이라 함께 빠진다(병합 추가 20개).
  const legacy = {
    ...base,
    statutes: base.statutes.filter((s) => !freshStatuteIds.has(s.id)),
    cards: base.cards
      .filter((c) => !c.id.startsWith("public-card-") || publicCards(TODAY).slice(0, 104).some((p) => p.id === c.id))
      .map((c) => (c.id === publicCards(TODAY)[103].id ? { ...c, reviews: 4, dueDate: "2027-01-20" } : c)),
    questions: base.questions.slice(0, base.questions.length - 36),
    essays: base.essays.slice(0, base.essays.length - 9),
  };
  assert.equal(publicPackStatus(legacy).complete, false);
  const once = mergePublicPack(legacy, TODAY);
  assert.equal(once.addedStatutes, 20);
  assert.equal(once.addedCards, 394);
  assert.equal(once.addedQuestions, 36);
  assert.equal(once.addedEssays, 9);
  const kept = once.state.cards.find((c) => c.id === publicCards(TODAY)[103].id);
  assert.equal(kept.reviews, 4);
  assert.equal(kept.dueDate, "2027-01-20");
  assert.equal(publicPackStatus(once.state).complete, true);
  const twice = mergePublicPack(once.state, TODAY);
  assert.equal(twice.addedStatutes + twice.addedCards + twice.addedQuestions + twice.addedEssays, 0);
  assert.equal(twice.state.cards.length, once.state.cards.length);
  assert.equal(twice.state.questions.length, once.state.questions.length);
});

test("화면 구조: 법령 탭 팩 카드 안 분포 점검 접이식(카드 추가 없음)", () => {
  const law = readFileSync(new URL("../src/components/LawTab.tsx", import.meta.url), "utf8");
  assert.match(law, /팩 분포 점검 \(얇은 단원·정답 위치\)/);
  assert.match(law, /packAudit/);
  assert.match(law, /다음 자료 수집은 이 단원부터/);
});
