import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dueCards } from "../src/lib/cards.ts";
import { parseImportedState } from "../src/lib/store.ts";
import { seedState } from "../src/lib/seed.ts";
import {
  mergePublicPack, publicCards, publicEssays, publicPackStatus, publicQuestions,
} from "../src/lib/publicData.ts";

const TODAY = "2026-12-23";
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("배치 36 카드 순서: 같은 기한이면 종류별로 번갈아, 이른 기한이 먼저", () => {
  const mk = (id, kind, dueDate) => ({
    id, front: id, back: "", kind, intervalDays: 1, dueDate, reviews: 0,
    createdAt: "2026-12-23T00:00:00.000Z",
  });
  const cards = [
    ...Array.from({ length: 10 }, (_, i) => mk(`제도${i}`, "시험 제도", TODAY)),
    mk("경제0", "경제학원론", TODAY),
    mk("회계0", "회계학", TODAY),
    mk("어제", "시험 제도", "2026-12-22"),
    mk("내일", "경제학원론", "2026-12-24"),
  ];
  const due = dueCards(cards, TODAY);
  assert.equal(due[0].id, "어제");
  assert.ok(!due.some((c) => c.id === "내일"));
  // 경제·회계 카드가 시험 제도 10장 뒤로 밀리지 않는다.
  assert.ok(due.findIndex((c) => c.id === "경제0") <= 3);
  assert.ok(due.findIndex((c) => c.id === "회계0") <= 3);
  assert.equal(due.length, 13);
});

test("배치 36 백업 정규화: 비현실적 수치 상한", () => {
  const base = seedState(TODAY);
  const raw = {
    ...base,
    attempts: [{
      id: "a1", questionId: base.questions[0].id, subject: "민법",
      selected: 0, correct: true, at: "2026-12-23T01:00:00.000Z", seconds: 99999999,
    }],
    wrongNotes: [{
      questionId: base.questions[0].id, wrongCount: 99999999,
      lastWrongAt: "2026-12-23", graduated: false, correctStreak: 99999999,
    }],
    mockExams: [{
      id: "m1", at: "2026-12-23", total: 99999999, correct: 99999999, seconds: 99999999,
      bySubject: [{ subject: "민법", total: 99999999, correct: 99999999 }],
    }],
    essayMocks: [{
      id: "e1", at: "2026-12-23", essayIds: [], seconds: 99999999,
      limitSeconds: 99999999, maxScore: 99999999, totalScore: 99999999,
    }],
    calcAttempts: [{
      id: "c1", at: "2026-12-23", kind: "x", totalSteps: 99999999,
      correctSteps: 99999999, firstWrongStep: 99999999,
    }],
    clozeAttempts: [{
      id: "z1", at: "2026-12-23", statuteId: "s", total: 99999999, correct: 99999999,
    }],
    answers: [{
      id: "ans1", essayId: base.essays[0].id, text: "답안", createdAt: "2026-12-23",
      file: { name: "a.pdf", mimeType: "application/pdf", sizeBytes: 99999999999, kind: "pdf", uploadedAt: "2026-12-23" },
      grade: {
        total: 0, maxTotal: 0, summary: "가".repeat(99999), provider: "rule-based",
        referenceOnly: true, gradedAt: "2026-12-23",
        items: [{ rubricId: "r1", name: "항목", axis: "law", score: 5, maxScore: 10, reason: "나".repeat(99999) }],
        annotations: Array.from({ length: 500 }, () => ({
          paragraphIndex: 0, kind: "missing", axis: "ai", text: "첨삭", scoreImpact: 0,
        })),
      },
    }],
  };
  const parsed = parseImportedState(JSON.stringify(raw));
  assert.ok(parsed.attempts[0].seconds <= 86400);
  assert.ok(parsed.wrongNotes[0].wrongCount <= 100000);
  assert.ok(parsed.wrongNotes[0].correctStreak <= 100000);
  assert.ok(parsed.mockExams[0].total <= 10000);
  assert.ok(parsed.mockExams[0].bySubject[0].total <= 10000);
  assert.ok(parsed.essayMocks[0].maxScore <= 10000);
  assert.ok(parsed.calcAttempts[0].totalSteps <= 1000);
  assert.ok(parsed.clozeAttempts[0].total <= 10000);
  assert.ok(parsed.answers[0].file.sizeBytes <= 2000000000);
  assert.ok(parsed.answers[0].grade.annotations.length <= 200);
  assert.ok(parsed.answers[0].grade.summary.length <= 5000);
  assert.ok(parsed.answers[0].grade.items[0].reason.length <= 2000);
});

test("배치 36 자료 균형: 카드 74·연습 69·논술 12, 빈 종류 채움(배치 37 확장 반영)", () => {
  const cards = publicCards(TODAY);
  assert.equal(cards.length, 436);
  // 기존 62장 순서(id) 유지, 신규 8장은 민법·관계법규 종류
  assert.match(cards[61].front, /현금흐름표/);
  assert.equal(cards.filter((c) => c.kind === "민법").length, 76);
  assert.equal(cards.filter((c) => c.kind === "감정평가관계법규").length, 76);
  for (const c of cards.slice(62, 74)) {
    assert.ok(c.back.includes("원문, 2026-12-22 확인"), c.front);
  }
  const questions = publicQuestions();
  assert.equal(questions.length, 412);
  assert.equal(questions.filter((q) => q.subject === "민법").length, 85);
  assert.equal(questions.filter((q) => q.subject === "경제학원론").length, 80);
  assert.equal(questions.filter((q) => q.subject === "부동산학원론").length, 80);
  assert.equal(questions.filter((q) => q.subject === "회계학").length, 83);
  const byId = new Map(questions.map((q) => [q.id, q]));
  assert.equal(byId.get("public-q-econ-real-rate").choices[byId.get("public-q-econ-real-rate").answerIndex], "3%");
  for (const q of questions.slice(-304, -296)) {
    assert.ok(q.stem.includes("[연습용]"), q.id);
    assert.equal(new Set(q.choices).size, 5, q.id);
  }
  const essays = publicEssays();
  assert.equal(essays.length, 75);
  for (const subject of ["감정평가실무", "감정평가이론", "감정평가 및 보상법규"]) {
    assert.equal(essays.filter((e) => e.subject === subject).length, 25, subject);
  }
  const proc = essays.find((e) => e.id === "public-essay-practice-procedure");
  assert.equal(proc.rubric.reduce((sum, r) => sum + r.maxScore, 0), 30);
  assert.ok(proc.rubric.filter((r) => r.axis === "law").every((r) => r.legalBasis));
});

test("배치 36 병합: 배치 34 상태에서 확장분만 추가·기록 보존·멱등", () => {
  const base = seedState(TODAY);
  const legacy = {
    ...base,
    cards: base.cards
      .filter((c) => !c.id.startsWith("public-card-") ||
        publicCards(TODAY).slice(0, 62).some((p) => p.id === c.id))
      .map((c) => (c.id === publicCards(TODAY)[61].id ? { ...c, reviews: 7, dueDate: "2027-02-01" } : c)),
    questions: base.questions.filter((q) => ![
      "public-q-civil-100", "public-q-civil-188", "public-q-econ-demand-shift",
      "public-q-econ-real-rate", "public-q-re-hbu", "public-q-re-market",
      "public-q-acc-fifo", "public-q-acc-capex",
    ].includes(q.id)),
    essays: base.essays.filter((e) => e.id !== "public-essay-practice-procedure"),
  };
  assert.equal(publicPackStatus(legacy).complete, false);
  const once = mergePublicPack(legacy, TODAY);
  assert.equal(once.addedCards, 374);
  assert.equal(once.addedQuestions, 8);
  assert.equal(once.addedEssays, 1);
  const kept = once.state.cards.find((c) => c.id === publicCards(TODAY)[61].id);
  assert.equal(kept.reviews, 7);
  assert.equal(kept.dueDate, "2027-02-01");
  assert.equal(publicPackStatus(once.state).complete, true);
  const twice = mergePublicPack(once.state, TODAY);
  assert.equal(
    twice.addedStatutes + twice.updatedStatutes + twice.addedCards +
      twice.addedQuestions + twice.addedEssays, 0);
});

test("배치 36 화면: 카드 목록 접기·2차 업로드 우선·레이더 라벨", () => {
  const cardsTab = read("../src/components/CardsTab.tsx");
  assert.ok(cardsTab.includes("카드 목록"));
  assert.ok(cardsTab.includes("<details"));
  assert.ok(cardsTab.includes("더 보기"));
  assert.ok(cardsTab.includes("카드 검색"));
  const essayTab = read("../src/components/EssayTab.tsx");
  // 모의고사가 문항 선택·업로드 흐름 아래에 있다.
  assert.ok(essayTab.indexOf("논술 문항 선택") < essayTab.indexOf("<EssayMock"));
  assert.ok(essayTab.includes("채점기준표 보기"));
  assert.ok(essayTab.includes('useState<AnswerInputMode>("handwritten")'));
  const radar = read("../src/components/WeaknessRadar.tsx");
  assert.ok(radar.includes("LABEL_RADIUS = 118"));
  assert.ok(radar.includes('replace("감정평가 및 ", "")'));
  const css = read("../src/app/globals.css");
  assert.ok(css.includes("details li > a"));
  // 첫 화면 카드 추가 없음
  const page = read("../src/app/page.tsx");
  assert.ok(!page.includes("publicData"));
});
