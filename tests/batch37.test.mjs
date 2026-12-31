import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// 한국시간 날짜 경계 검증: 테스트 실행 환경 시간대와 무관하게 서울 기준으로 본다.
process.env.TZ = "Asia/Seoul";
const { studyBadges, weeklyReportMarkdown } = await import("../src/lib/batch26.ts");
const { summarizeUsage } = await import("../src/lib/usage.ts");
const { choiceOrder } = await import("../src/lib/quiz.ts");
const { parseImportedState } = await import("../src/lib/store.ts");
const { seedState } = await import("../src/lib/seed.ts");
const {
  mergePublicPack, publicCards, publicEssays, publicPackStatus, publicQuestions,
} = await import("../src/lib/publicData.ts");

const TODAY = "2026-12-23";
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("배치 37 날짜 경계: 한국시간 새벽 활동이 전날로 밀리지 않는다", () => {
  const base = seedState(TODAY);
  // 2026-12-23 00:30 KST = 2026-12-22T15:30Z. UTC 날짜로 자르면 전날이 된다.
  const early = "2026-12-22T15:30:00.000Z";
  const state = {
    ...base,
    attempts: Array.from({ length: 20 }, (_, i) => ({
      id: `a${i}`, questionId: base.questions[0].id, subject: "민법",
      selected: 0, correct: true, at: early,
    })),
    answers: [
      { id: "ans1", essayId: base.essays[0].id, text: "답안", createdAt: early },
      { id: "ans2", essayId: base.essays[0].id, text: "답안", createdAt: early },
    ],
    studyLogs: [{ id: "l1", date: TODAY, subject: "민법", minutes: 60 }],
  };
  const badges = studyBadges(state, TODAY);
  assert.equal(badges.find((b) => b.id === "first-week").progress, "20/20문항");
  assert.equal(badges.find((b) => b.id === "essay-week").progress, "2/2답안");
  assert.match(weeklyReportMarkdown(state, TODAY), /1차: 20문항/);
  // 7일 경계: 2026-12-17 00:30 KST는 오늘 기준 6일 전이라 포함, 12-16은 제외.
  const boundary = {
    ...state,
    attempts: [
      { id: "in", questionId: "q", subject: "민법", selected: 0, correct: true, at: "2026-12-16T15:30:00.000Z" },
      { id: "out", questionId: "q", subject: "민법", selected: 0, correct: true, at: "2026-12-15T15:30:00.000Z" },
      { id: "bad", questionId: "q", subject: "민법", selected: 0, correct: true, at: "2026-02-30" },
    ],
  };
  assert.match(weeklyReportMarkdown(boundary, TODAY), /1차: 1문항/);
});

test("배치 37 사용량 집계: 깨진 날짜는 오늘·이번 달에 섞이지 않는다", () => {
  const now = new Date("2026-12-23T00:30:00+09:00");
  const usage = [
    { id: "u1", at: "2026-12-22T15:30:00.000Z", provider: "x", tokensIn: 10, tokensOut: 5 },
    { id: "u2", at: "2026-12-23", provider: "x", tokensIn: 1, tokensOut: 1 },
    { id: "u3", at: "2026-02-30", provider: "x", tokensIn: 999, tokensOut: 999 },
    { id: "u4", at: "깨진값", provider: "x", tokensIn: 999, tokensOut: 999 },
  ];
  const s = summarizeUsage(usage, now, { dailyCallLimit: 100, monthlyTokenLimit: 1000000 });
  assert.equal(s.todayCalls, 2);
  assert.equal(s.monthCalls, 2);
  assert.equal(s.monthTokens, 17);
});

test("배치 37 보기 순서: 결정적·원래 순서와 다르고 정답 위치가 분산된다", () => {
  const order = choiceOrder("public-q-land-comp-70", 5, 12345);
  assert.deepEqual([...order].sort(), [0, 1, 2, 3, 4]);
  assert.deepEqual(choiceOrder("public-q-land-comp-70", 5, 12345), order);
  assert.notDeepEqual(order, [0, 1, 2, 3, 4]);
  assert.deepEqual(choiceOrder("q", 1, 1), [0]);
  assert.deepEqual(choiceOrder("q", 0, 1), []);
  // 세션이 바뀌면 같은 문제도 순서가 달라지는 경우가 대부분이다.
  const orders = new Set(Array.from({ length: 20 }, (_, i) =>
    choiceOrder("public-q-land-comp-70", 5, i + 1).join(",")));
  assert.ok(orders.size >= 10, `순서 종류 ${orders.size}`);
  // 팩 전체에서 표시 정답 위치가 한 번호에 몰리지 않는다.
  const positions = [0, 0, 0, 0, 0];
  for (const q of publicQuestions()) {
    const o = choiceOrder(q.id, q.choices.length, 777);
    positions[o.indexOf(q.answerIndex)] += 1;
  }
  assert.ok(Math.max(...positions) <= publicQuestions().length * 0.45, positions.join("/"));
  assert.ok(Math.min(...positions) >= 3, positions.join("/"));
});

test("배치 37 보기 섞기 배선: 기록은 원래 보기 번호로 저장된다", () => {
  const quiz = read("../src/components/QuizTab.tsx");
  assert.match(quiz, /choiceOrder\(current\.id/);
  assert.match(quiz, /onClick=\{\(\) => pick\(original\)\}/);
  assert.match(quiz, /보기 순서 섞기/);
  const stats = read("../src/components/StatsTab.tsx");
  assert.match(stats, /choiceOrder\(q\.id, q\.choices\.length, mockSeed\)/);
  assert.match(stats, /\[id\]: original/); // 배치 78 메모 목록 콜백
  // 이어풀기 초안은 시작 시각 씨앗으로 같은 순서를 복원한다.
  assert.match(stats, /savedDraft\.startedAt % 1000003/);
});

test("배치 37 백업 정규화: 항목 개수 상한·깨진 시각 필터", () => {
  const base = seedState(TODAY);
  const raw = {
    ...base,
    essays: [{
      id: "e1", subject: "감정평가이론", title: "문항", prompt: "지문",
      source: "user", createdAt: TODAY,
      rubric: Array.from({ length: 300 }, (_, i) => ({
        id: `r${i}`, name: "항목", maxScore: 1, axis: "ai", keywords: [],
      })),
    }],
    answers: [{
      id: "ans1", essayId: "e1", text: "답안", createdAt: TODAY,
      pageMemos: Array.from({ length: 900 }, (_, i) => ({
        id: `m${i}`, page: 1, x: 10, y: 10, kind: "suggestion",
        text: "메모", createdAt: TODAY,
      })),
      grade: {
        total: 0, maxTotal: 0, summary: "", provider: "rule-based",
        referenceOnly: true, gradedAt: TODAY,
        items: Array.from({ length: 300 }, (_, i) => ({
          rubricId: `r${i}`, name: "항목", axis: "law", score: 1, maxScore: 1, reason: "",
        })),
        annotations: [],
      },
    }],
    mockExams: [
      { id: "m-ok", at: TODAY, total: 20, correct: 10, seconds: 60, bySubject: [] },
      { id: "m-bad", at: "깨진값", total: 20, correct: 10, seconds: 60, bySubject: [] },
    ],
    essayMocks: [{
      id: "em1", at: TODAY, seconds: 60, limitSeconds: 6000, maxScore: 100, totalScore: 50,
      essayIds: [...Array.from({ length: 50 }, (_, i) => `essay-${i}`), "essay-0", 42],
    }, {
      id: "em-bad", at: "2026-02-30", essayIds: [], seconds: 0,
      limitSeconds: 0, maxScore: 0, totalScore: 0,
    }],
    calcAttempts: [
      { id: "c-ok", at: TODAY, kind: "가".repeat(500), totalSteps: 3, correctSteps: 2, firstWrongStep: -1 },
      { id: "c-bad", at: "깨진값", kind: "x", totalSteps: 3, correctSteps: 2, firstWrongStep: -1 },
    ],
    clozeAttempts: [
      { id: "z-ok", at: TODAY, statuteId: "s", total: 5, correct: 3 },
      { id: "z-bad", at: "깨진값", statuteId: "s", total: 5, correct: 3 },
    ],
  };
  const parsed = parseImportedState(JSON.stringify(raw));
  assert.equal(parsed.essays[0].rubric.length, 100);
  assert.equal(parsed.answers[0].pageMemos.length, 500);
  assert.equal(parsed.answers[0].grade.items.length, 100);
  assert.deepEqual(parsed.mockExams.map((m) => m.id), ["m-ok"]);
  assert.deepEqual(parsed.essayMocks.map((m) => m.id), ["em1"]);
  assert.ok(parsed.essayMocks[0].essayIds.length <= 20);
  assert.equal(new Set(parsed.essayMocks[0].essayIds).size, parsed.essayMocks[0].essayIds.length);
  assert.deepEqual(parsed.calcAttempts.map((c) => c.id), ["c-ok"]);
  assert.ok(parsed.calcAttempts[0].kind.length <= 50);
  assert.deepEqual(parsed.clozeAttempts.map((c) => c.id), ["z-ok"]);
});

test("배치 37 공개 팩: 과목 균형 확장·멱등·기록 보존", () => {
  const questions = publicQuestions();
  const cards = publicCards(TODAY);
  assert.equal(questions.length, 462);
  assert.equal(cards.length, 498);
  assert.equal(publicEssays().length, 81);
  const bySubject = {};
  for (const q of questions) bySubject[q.subject] = (bySubject[q.subject] ?? 0) + 1;
  assert.deepEqual(bySubject, {
    "감정평가관계법규": 94, "민법": 95, "경제학원론": 90, "부동산학원론": 90, "회계학": 93,
  });
  const byKind = {};
  for (const c of cards) byKind[c.kind] = (byKind[c.kind] ?? 0) + 1;
  assert.equal(byKind["민법"], 86);
  assert.equal(byKind["감정평가관계법규"], 86);
  // 새 문제는 정답 위치가 분산돼 있다(1·5번 포함).
  const fresh = questions.slice(-368, -360);
  assert.ok(fresh.some((q) => q.answerIndex === 0));
  assert.ok(fresh.some((q) => q.answerIndex === 4));
  for (const q of fresh) assert.match(q.stem, /\[연습용\]/);

  // 배치 36 상태(새 자료 없음)에서 병합하면 8·4개가 추가되고 재실행해도 같다.
  const base = seedState(TODAY);
  const old = {
    ...base,
    questions: base.questions.filter((q) => !fresh.some((f) => f.id === q.id)),
    cards: base.cards.filter((c) => !cards.slice(-393, -389).some((f) => f.id === c.id)),
    attempts: [{
      id: "a1", questionId: base.questions[0].id, subject: "민법",
      selected: 1, correct: true, at: `${TODAY}T01:00:00.000Z`,
    }],
  };
  const merged = mergePublicPack(old, TODAY);
  assert.equal(merged.addedQuestions, 8);
  assert.equal(merged.addedCards, 4);
  assert.equal(merged.state.attempts.length, 1);
  const again = mergePublicPack(merged.state, TODAY);
  assert.equal(again.addedQuestions, 0);
  assert.equal(again.addedCards, 0);
  assert.equal(again.state.questions.length, merged.state.questions.length);
  assert.equal(again.state.cards.length, merged.state.cards.length);
  assert.equal(publicPackStatus(merged.state).complete, true);
});

test("배치 37 터치 대상: summary·체크박스 높이 확보", () => {
  const css = read("../src/app/globals.css");
  assert.match(css, /summary\{min-height:44px/);
  assert.match(css, /input\[type="checkbox"\],input\[type="radio"\]\{width:24px;height:24px/);
  assert.match(css, /\.queue-item input\[type="checkbox"\]\{width:28px;height:28px\}/);
});
