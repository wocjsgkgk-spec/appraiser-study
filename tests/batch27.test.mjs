import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { parseEssayDraftMap, upsertEssayDraft, parseMockDraft } from "../src/lib/draft.ts";
import { createSaveSerializer, initialRawCandidates } from "../src/lib/idbStore.ts";
import { exportState, parseImportedState, safeSourceUrl } from "../src/lib/store.ts";
import { seedState } from "../src/lib/seed.ts";
import { buildTodayQueue } from "../src/lib/queue.ts";
import { ruleBasedGrade, normalizeAiGrade } from "../src/lib/grading.ts";
import { effectiveItemScore } from "../src/lib/score.ts";
import { createPomodoro, pomodoroCompletion, startPomodoro } from "../src/lib/cockpit.ts";
import { searchAll } from "../src/lib/search.ts";

/* ---------- 초안 문항별 보관 ---------- */

test("초안: 문항을 오가도 서로 덮어쓰지 않는다", () => {
  let map = upsertEssayDraft({}, "e1", "첫 문항 답안", "2026-12-21T10:00:00Z");
  map = upsertEssayDraft(map, "e2", "둘째 문항 답안", "2026-12-21T11:00:00Z");
  assert.equal(map.e1.text, "첫 문항 답안");
  assert.equal(map.e2.text, "둘째 문항 답안");
  map = upsertEssayDraft(map, "e1", "", "2026-12-21T12:00:00Z");
  assert.equal(map.e1, undefined);
  assert.equal(map.e2.text, "둘째 문항 답안");
});

test("초안: 구버전 단일 초안을 보관함으로 마이그레이션", () => {
  const map = parseEssayDraftMap(JSON.stringify({ essayId: "e9", text: "옛 초안", savedAt: "x" }));
  assert.equal(map.e9.text, "옛 초안");
  assert.deepEqual(parseEssayDraftMap("깨진 json"), {});
  assert.deepEqual(parseEssayDraftMap(null), {});
});

test("초안: 키와 essayId가 어긋난 항목은 버린다", () => {
  const map = parseEssayDraftMap(JSON.stringify({
    e1: { essayId: "e2", text: "어긋남", savedAt: "" },
    e3: { essayId: "e3", text: "정상", savedAt: "" },
  }));
  assert.equal(map.e1, undefined);
  assert.equal(map.e3.text, "정상");
});

test("모의 초안: 답안은 출제 문항만, 제한 시간 상한", () => {
  const draft = parseMockDraft(JSON.stringify({
    essayIds: ["a", "a", "b"],
    answers: { a: "답", c: "무관한 답" },
    limitMinutes: 99999,
    savedAt: "",
  }));
  assert.deepEqual(draft.essayIds, ["a", "b"]);
  assert.deepEqual(Object.keys(draft.answers), ["a"]);
  assert.equal(draft.limitMinutes, 600);
});

/* ---------- 저장 직렬화·복구 후보 ---------- */

test("저장 직렬화: 연속 저장은 마지막 값이 최종으로 남는다", async () => {
  const written = [];
  let release;
  const gate = new Promise((r) => { release = r; });
  const save = createSaveSerializer(
    async (json) => { written.push(json); await gate; return true; },
    () => assert.fail("실패 폴백이 불리면 안 된다"),
    () => {},
  );
  save("v1");
  save("v2");
  save("v3");
  release();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(written[written.length - 1], "v3");
  // 순서 역전 없음: 기록된 값은 단조 증가
  const nums = written.map((w) => Number(w.slice(1)));
  assert.deepEqual(nums, [...nums].sort((a, b) => a - b));
});

test("저장 직렬화: 실패하면 폴백에 같은 값을 넘긴다", async () => {
  const failed = [];
  const save = createSaveSerializer(async () => false, (json) => failed.push(json), () => {});
  save("only");
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(failed, ["only"]);
});

test("복구 후보: IDB 먼저, localStorage 폴백, 중복 제거", () => {
  assert.deepEqual(initialRawCandidates("a", "b").map((c) => c.source), ["idb", "local"]);
  assert.deepEqual(initialRawCandidates("a", "a").map((c) => c.source), ["idb"]);
  assert.deepEqual(initialRawCandidates(null, "b").map((c) => c.source), ["local"]);
  assert.deepEqual(initialRawCandidates(null, null), []);
});

/* ---------- 백업 정규화 강화 ---------- */

function mutatedState(mutate) {
  const s = seedState("2026-12-21");
  const raw = JSON.parse(exportState(s));
  mutate(raw);
  return parseImportedState(JSON.stringify(raw));
}

test("정규화: 보기는 정확히 5개, 과목 enum 강제", () => {
  const s = mutatedState((raw) => {
    raw.questions[0].choices = ["하나", "둘"];
    raw.questions[0].subject = "없는과목";
    raw.questions[0].answerIndex = 99;
    raw.questions[0].evilField = "x".repeat(100);
  });
  assert.equal(s.questions[0].choices.length, 5);
  assert.equal(s.questions[0].subject, "민법");
  assert.equal(s.questions[0].answerIndex, 4);
  assert.equal("evilField" in s.questions[0], false);
});

test("정규화: 법령 출처 URL은 http/https만", () => {
  assert.equal(safeSourceUrl("javascript:alert(1)"), "");
  assert.equal(safeSourceUrl("data:text/html,x"), "");
  assert.equal(safeSourceUrl("https://www.law.go.kr/x"), "https://www.law.go.kr/x");
  const s = mutatedState((raw) => { raw.statutes[0].sourceUrl = "javascript:alert(1)"; });
  assert.equal(s.statutes[0].sourceUrl, "");
});

test("정규화: 오답 중복은 틀린 횟수 많은 쪽, 이유는 enum만", () => {
  const s = mutatedState((raw) => {
    raw.wrongNotes = [
      { questionId: "q1", wrongCount: 1, lastWrongAt: "", graduated: false, reason: "개념 부족" },
      { questionId: "q1", wrongCount: 3, lastWrongAt: "", graduated: false, reason: "이상한이유" },
    ];
  });
  assert.equal(s.wrongNotes.length, 1);
  assert.equal(s.wrongNotes[0].wrongCount, 3);
  assert.equal(s.wrongNotes[0].reason, undefined);
});

test("정규화: completions 날짜 키 검증·중복 제거", () => {
  const s = mutatedState((raw) => {
    raw.completions = { "2026-12-21": ["a", "a", "b"], "not-a-date": ["x"], "2026/12/21": ["y"] };
  });
  assert.deepEqual(s.completions, { "2026-12-21": ["a", "b"] });
});

test("정규화: 채점 총점은 항목 합으로 재계산, 첨삭 범위 제한", () => {
  const s = mutatedState((raw) => {
    raw.answers[0].grade = {
      total: 9999, maxTotal: 9999, summary: "", provider: "x", referenceOnly: true, gradedAt: "",
      items: [{ rubricId: "r1", name: "항목", axis: "law", score: 8, maxScore: 10, reason: "", missingKeywords: [] }],
      annotations: [{ paragraphIndex: -50, kind: "missing", axis: "law", text: "첨삭", scoreImpact: -9999 }],
    };
  });
  const grade = s.answers[0].grade;
  assert.equal(grade.total, 8);
  assert.equal(grade.maxTotal, 10);
  assert.equal(grade.annotations[0].paragraphIndex, -1);
  assert.equal(grade.annotations[0].scoreImpact, -100);
});

test("정규화: 답안 임의 필드 제거, 모의고사 정답 수 상한", () => {
  const s = mutatedState((raw) => {
    raw.answers[0].dataUrl = "data:image/png;base64,AAAA";
    raw.answers[0].secretNote = "x";
    raw.mockExams = [{ id: "m1", at: "2026-12-21", total: 10, correct: 99, seconds: 0, bySubject: [{ subject: "없는과목", total: 5, correct: 3 }] }];
  });
  assert.equal("dataUrl" in s.answers[0], false);
  assert.equal("secretNote" in s.answers[0], false);
  assert.equal(s.mockExams[0].correct, 10);
  assert.equal(s.mockExams[0].bySubject[0].subject, "민법");
});

test("백업 왕복: 내보내기→가져오기에서 핵심 데이터 유지", () => {
  const s = seedState("2026-12-21");
  const restored = parseImportedState(exportState(s));
  assert.equal(restored.questions.length, s.questions.length);
  assert.equal(restored.essays.length, s.essays.length);
  assert.equal(restored.cards.length, s.cards.length);
  assert.equal(restored.statutes.length, s.statutes.length);
});

/* ---------- 큐 ---------- */

test("큐: 백업한 적 없고 기록이 있으면 백업 경고", () => {
  const s = seedState("2026-12-21");
  s.attempts = [{ id: "a1", questionId: "q", subject: "민법", selected: 0, correct: true, at: "2026-12-21T09:00:00Z" }];
  delete s.lastBackupAt;
  const queue = buildTodayQueue(s, "2026-12-21", { wrongCount: 0, dueCardCount: 0 });
  assert.ok(queue.some((t) => t.id === "backup-due"));
});

test("큐: 기록이 없으면 백업 경고 없음, 최근 백업이면 없음", () => {
  const s = seedState("2026-12-21");
  s.attempts = []; s.answers = []; s.studyLogs = [];
  delete s.lastBackupAt;
  assert.ok(!buildTodayQueue(s, "2026-12-21", { wrongCount: 0, dueCardCount: 0 })
    .some((t) => t.id === "backup-due"));
  s.attempts = [{ id: "a1", questionId: "q", subject: "민법", selected: 0, correct: true, at: "2026-12-21T09:00:00Z" }];
  s.lastBackupAt = "2026-12-20T09:00:00Z";
  assert.ok(!buildTodayQueue(s, "2026-12-21", { wrongCount: 0, dueCardCount: 0 })
    .some((t) => t.id === "backup-due"));
});

test("큐: 약한 과목은 표본 5문항 이상에서만 지목", () => {
  const s = seedState("2026-12-21");
  s.attempts = [{ id: "a1", questionId: "q", subject: "민법", selected: 1, correct: false, at: "2026-12-21T09:00:00Z" }];
  const queue = buildTodayQueue(s, "2026-12-21", { wrongCount: 0, dueCardCount: 0 });
  const quiz = queue.find((t) => t.id === "quiz-10");
  assert.ok(!quiz.detail.includes("가장 약한"));
});

/* ---------- 채점 원칙 ---------- */

const essayNoBasis = {
  id: "e1", subject: "감정평가 및 보상법규", title: "문항", prompt: "논하시오",
  source: "user", createdAt: "",
  rubric: [
    { id: "r-law", name: "법령 요건", maxScore: 10, axis: "law", keywords: ["손실보상", "공익사업"] },
    { id: "r-ai", name: "논리 전개", maxScore: 10, axis: "ai", keywords: ["결론"] },
  ],
};

test("채점: 근거 없는 법령 축 항목은 확인 필요, 감점 폭 미확정", () => {
  const grade = ruleBasedGrade(essayNoBasis, "손실보상에 대해 검토한다.\n\n결론을 맺는다.");
  const law = grade.items.find((i) => i.rubricId === "r-law");
  assert.equal(law.needsCheck, true);
  const missing = grade.annotations.find((a) => a.kind === "missing" && a.axis === "law");
  assert.equal(missing.needsCheck, true);
  assert.equal(missing.scoreImpact, 0);
});

test("채점: 근거가 있는 법령 축은 확인 필요가 아니다", () => {
  const essay = structuredClone(essayNoBasis);
  essay.rubric[0].legalBasis = "토지보상법 제61조";
  const grade = ruleBasedGrade(essay, "손실보상과 공익사업을 검토한다.\n\n결론.");
  assert.equal(grade.items[0].needsCheck, undefined);
});

test("채점: AI 응답도 근거 없으면 확인 필요, 점수 범위 제한", () => {
  const grade = normalizeAiGrade(
    { items: [{ rubricId: "r-law", score: 99, reason: "x" }], annotations: [], summary: "" },
    essayNoBasis, "test",
  );
  assert.equal(grade.items[0].score, 10);
  assert.equal(grade.items[0].needsCheck, true);
});

test("점수: 원점수도 배점 범위로 제한", () => {
  assert.equal(effectiveItemScore({ score: 99, maxScore: 10 }), 10);
  assert.equal(effectiveItemScore({ score: -5, maxScore: 10 }), 0);
  assert.equal(effectiveItemScore({ score: Number.NaN, maxScore: 10 }), 0);
});

/* ---------- 포모도로 만료 ---------- */

test("포모도로: 종료 직후 감지하면 종료일 기준으로 기록", () => {
  const start = new Date("2026-12-21T23:50:00").getTime();
  const timer = startPomodoro(createPomodoro(25, "민법"), start);
  const done = pomodoroCompletion(timer, start + 26 * 60 * 1000);
  assert.equal(done.action, "log");
  // 자정을 넘겨 종료됐으면 종료일(다음 날) 기준
  assert.equal(done.logDateKey, "2026-12-22");
});

test("포모도로: 오래 지난 세션은 기록 없이 만료", () => {
  const start = new Date("2026-12-20T10:00:00").getTime();
  const timer = startPomodoro(createPomodoro(25, "민법"), start);
  assert.equal(pomodoroCompletion(timer, start + 24 * 3600 * 1000).action, "expire");
  assert.equal(pomodoroCompletion(timer, start + 10 * 60 * 1000).action, "none");
});

/* ---------- 검색 ---------- */

test("검색: 같은 제목의 다른 항목도 모두 나온다", () => {
  const s = seedState("2026-12-21");
  s.cards = [
    { id: "c1", front: "손실보상 요건", back: "가", kind: "일반", intervalDays: 1, dueDate: "2026-12-21", reviews: 0, createdAt: "" },
    { id: "c2", front: "손실보상 요건", back: "나", kind: "일반", intervalDays: 1, dueDate: "2026-12-21", reviews: 0, createdAt: "" },
  ];
  const hits = searchAll(s, "손실보상 요건").filter((h) => h.kind === "암기 카드");
  assert.equal(hits.length, 2);
});

/* ---------- 레이아웃 회귀 (첫 화면 위계) ---------- */

test("첫 화면: 큐가 접이식 그룹보다 먼저, 탭은 지연 로딩", () => {
  const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
  assert.ok(page.indexOf("오늘 큐") < page.indexOf("today-group"));
  assert.ok(page.indexOf("study-hero") < page.indexOf("오늘 큐"));
  assert.match(page, /dynamic\(\(\) => import\("@\/components\/QuizTab"\)/);
  assert.match(page, /skip-link/);
  assert.match(page, /createSaveSerializer/);
});

test("테마: 강제 라이트·다크 변수 전체 정의", () => {
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  // 배치 79: 강제 라이트 본체는 첫 :root[data-theme="light"] 블록이다.
  // 뒤쪽 동명 블록은 골드/경계선·PC 중립 팔레트 보정이라 본체로 오인하면 안 된다.
  const light = css.slice(css.indexOf(':root[data-theme="light"]{'));
  assert.match(light.slice(0, 900), /--bg:#f6f1e7/);
  assert.match(light.slice(0, 900), /--text:#1a211c/);
  const dark = css.slice(css.indexOf(':root[data-theme="dark"]{', css.indexOf("배치 27")));
  assert.match(dark.slice(0, 900), /--bg:#111713/);
  assert.match(css, /\.today-group>summary/);
});
