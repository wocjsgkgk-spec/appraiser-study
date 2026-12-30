import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  authBlock, authMisconfigured, checkPassword, gateState, isAuthed, sessionToken,
} from "../src/lib/auth.ts";
import {
  draftWriteDecision, mergeSnapshotSlotsForSave, modelDraftMeaningful,
  orderSnapshotCandidates, parseModelDraft, pickParseableSnapshot,
  shouldClearDraftAfterGrade, snapshotContentKey,
} from "../src/lib/batch74.ts";
import { buildBackupEnvelope } from "../src/lib/batch71.ts";
import { syncWriteMode } from "../src/lib/sync.ts";
import { applyAttemptToWrongNotes } from "../src/lib/quiz.ts";
import { smartSession } from "../src/lib/batch23.ts";
import { reviewForecast } from "../src/lib/batch24.ts";
import { focusPlan } from "../src/lib/focus.ts";
import { cardsToTsv } from "../src/lib/store.ts";
import { parseQuestionsCsv, questionsToCsv } from "../src/lib/csv.ts";
import { parseFirstMockDraft, resumableMockQuestions } from "../src/lib/batch30.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("1 인증 fail-closed: 비밀번호 없으면 503, 로컬 플래그는 비프로덕션에서만", () => {
  assert.equal(gateState({}), "misconfigured");
  assert.equal(gateState({ NODE_ENV: "production" }), "misconfigured");
  assert.equal(gateState({ VERCEL: "1", APP_ALLOW_NO_PASSWORD: "1" }), "misconfigured");
  assert.equal(gateState({ NODE_ENV: "production", APP_ALLOW_NO_PASSWORD: "1" }), "misconfigured");
  assert.equal(gateState({ NODE_ENV: "development", APP_ALLOW_NO_PASSWORD: "1" }), "local-open");
  assert.equal(gateState({ NODE_ENV: "development" }), "misconfigured");
  assert.equal(gateState({ APP_PASSWORD: "x" }), "password");
  assert.equal(authMisconfigured({}), true);
  assert.equal(authBlock(undefined, {}).status, 503);
  assert.equal(authBlock(undefined, { NODE_ENV: "development", APP_ALLOW_NO_PASSWORD: "1" }), null);
  assert.equal(authBlock(undefined, { APP_PASSWORD: "pw" }).status, 401);
  assert.equal(checkPassword("anything", {}), false);
  assert.equal(checkPassword("", {}), false);
  assert.equal(isAuthed(undefined, {}), false);
  const env = { APP_PASSWORD: "pw74" };
  assert.equal(isAuthed(sessionToken(env), env), true);
  assert.equal(isAuthed("wrong", env), false);
  for (const route of ["law", "grade", "tutor", "status", "sync"]) {
    assert.match(read(`src/app/api/${route}/route.ts`), /authBlock\(/, route);
  }
  assert.match(read("src/app/api/auth/route.ts"), /status: misconfigured \? 503 : 200/);
});

test("2·3 IndexedDB 오류 구분과 foreign-save 무한 재시도 차단 배선", () => {
  const idb = read("src/lib/idbStore.ts");
  assert.match(idb, /status: "empty" \| "error" \| "value"|"empty"[\s\S]*"error"[\s\S]*"value"/);
  assert.match(idb, /loadStateFromIdbResult/);
  const page = read("src/app/page.tsx");
  assert.match(page, /idbResult\.status === "error"/);
  assert.match(page, /샘플 데이터로 시작하지 않고 멈췄습니다/);
  assert.match(page, /foreignSaveRef\.current = false;\s*\n\s*setForeignSave\(false\);\s*\n\s*if \(stateRef\.current\) getSaveDebounced\(\)\.schedule/);
});

test("4 채점 중 수정한 초안은 지우지 않는다", () => {
  assert.equal(shouldClearDraftAfterGrade("답안", "답안"), true);
  assert.equal(shouldClearDraftAfterGrade("답안", "답안 수정"), false);
  assert.equal(shouldClearDraftAfterGrade("답안", ""), false);
  assert.match(read("src/components/EssayTab.tsx"), /shouldClearDraftAfterGrade\(text, currentDraftText\)/);
  assert.match(read("src/components/EssayMock.tsx"), /editedDuringGrading/);
});

test("5 동기화 첫 업로드는 insert-only", () => {
  assert.equal(syncWriteMode(false, null), "insert-only");
  assert.equal(syncWriteMode(false, "2026-12-30T00:00:00Z"), "conditional-patch");
  assert.equal(syncWriteMode(true, null), "force-upsert");
  const route = read("src/app/api/sync/route.ts");
  assert.match(route, /mode === "insert-only" && res\.status === 409/);
  assert.doesNotMatch(route.split("insert-only")[1].split("force")[0] ?? "", /merge-duplicates/);
});

test("6 모범답안 초안: fields·meaningful·복원 경고·다른 문항 배너 배선", () => {
  const draft = { fields: { text: "새 답안", base: "옛 답안" }, savedAt: "t1", editingId: "e1" };
  assert.deepEqual(parseModelDraft(draft), { text: "새 답안", base: "옛 답안", editingId: "e1", savedAt: "t1" });
  assert.equal(parseModelDraft({ fields: { text: "x" }, savedAt: "t" }), null);
  assert.equal(modelDraftMeaningful("a", "a"), false);
  assert.equal(modelDraftMeaningful("b", "a"), true);
  const tab = read("src/components/EssayTab.tsx");
  assert.match(tab, /saveFormDraftGuarded\(\s*\n?\s*"model", \{ text, base \}/);
  assert.match(tab, /otherModelDraftId/);
  assert.match(tab, /초안을 시작한 뒤 저장된 모범답안이 바뀌었습니다/);
  assert.match(tab, /applyEssaySwitch\(searchTarget\.id\)/);
});

test("7 다중 탭 초안 가드와 마운트 skip-first, 모의 재읽기", () => {
  assert.equal(draftWriteDecision({
    baseSavedAt: "2026-12-30T01:00:00Z", storedSavedAt: "2026-12-30T02:00:00Z",
    storedContent: "다른 탭", nextContent: "내 입력",
  }), "conflict");
  assert.equal(draftWriteDecision({
    baseSavedAt: "2026-12-30T02:00:00Z", storedSavedAt: "2026-12-30T01:00:00Z",
    storedContent: "옛것", nextContent: "내 입력",
  }), "write");
  assert.equal(draftWriteDecision({
    baseSavedAt: "", storedSavedAt: "2026-12-30T02:00:00Z",
    storedContent: "같은", nextContent: "같은",
  }), "write");
  const hook = read("src/components/useFormDraft.tsx");
  assert.match(hook, /skipFirstRef/);
  assert.match(hook, /다른 탭 초안 불러오기/);
  assert.match(read("src/components/CalcTab.tsx"), /skipFirstDraftSaveRef/);
  assert.match(read("src/components/EssayMock.tsx"), /freshDraft = parseMockDraft\(localStorage\.getItem/);
  for (const tab of ["QuizTab", "CardsTab", "LawTab", "EssayTab"]) {
    assert.match(read(`src/components/${tab}.tsx`), /useFormDraftSaver/, tab);
  }
});

test("8 스냅샷: 후보 순서·중복 해시·파싱 폴백·슬롯 합집합 병합", () => {
  const env1 = buildBackupEnvelope(JSON.stringify({ a: 1 }), {}, "2026-12-30T01:00:00Z");
  const env1Later = buildBackupEnvelope(JSON.stringify({ a: 1 }), {}, "2026-12-30T03:00:00Z");
  const env2 = buildBackupEnvelope(JSON.stringify({ a: 2 }), {}, "2026-12-30T02:00:00Z");
  // exportedAt만 다르면 같은 내용으로 본다.
  assert.equal(snapshotContentKey(env1), snapshotContentKey(env1Later));
  assert.notEqual(snapshotContentKey(env1), snapshotContentKey(env2));
  const ordered = orderSnapshotCandidates([
    { id: "legacy", source: "idb-single", capturedAt: "", label: "", json: env2 },
    { id: "local", source: "local", capturedAt: "2026-12-30T01:00:00Z", label: "", json: env1 },
    { id: "slot", source: "slots", capturedAt: "2026-12-30T03:00:00Z", label: "", json: env1Later },
  ]);
  assert.deepEqual(ordered.map((c) => c.id), ["slot", "legacy"]);
  const picked = pickParseableSnapshot([
    { id: "broken", source: "slots", capturedAt: "2026-12-30T04:00:00Z", label: "", json: "{깨짐" },
    { id: "ok", source: "local", capturedAt: "2026-12-30T01:00:00Z", label: "", json: env2 },
  ], (json) => JSON.parse(json));
  assert.equal(picked.candidate.id, "ok");
  const merged = mergeSnapshotSlotsForSave(
    [{ id: "other-tab", createdAt: "2026-12-30T02:00:00Z", label: "", json: env2 }],
    { id: "mine", createdAt: "2026-12-30T03:00:00Z", label: "", json: env1 },
  );
  assert.deepEqual(merged.map((s) => s.id), ["mine", "other-tab"]);
  const backup = read("src/components/BackupTab.tsx");
  assert.match(backup, /Promise<SnapshotSaveResult>/);
  assert.match(backup, /latestSnapshot\?\.ok/);
  assert.match(backup, /snapshotCandidates\.map/);
});

test("9 오답 기한은 현지 날짜 기준", () => {
  // UTC 15:30 = 한국시간 다음 날 00:30. 현지 날짜+1일이 기한이어야 한다.
  const at = "2026-12-30T15:30:00.000Z";
  const local = new Date(at);
  const expected = new Date(local.getFullYear(), local.getMonth(), local.getDate() + 1);
  const key = `${expected.getFullYear()}-${String(expected.getMonth() + 1).padStart(2, "0")}-${String(expected.getDate()).padStart(2, "0")}`;
  const notes = applyAttemptToWrongNotes([], "q1", false, at);
  assert.equal(notes[0].dueDate, key);
});

test("10 자필 자동 복원 중 입력 보호와 늦은 원본 저장 세대 검사 배선", () => {
  const panel = read("src/components/HandwrittenPanel.tsx");
  assert.match(panel, /typedDuringAccept/);
  assert.match(panel, /gen !== fileGenRef\.current[\s\S]*deleteHandwrittenFiles\(essayId\)/);
});

test("11·13 퀴즈 검색 필터 초기화와 법령 고정 바 위치", () => {
  assert.match(read("src/components/QuizTab.tsx"), /setOriginalFilter\("all"\)/);
  const css = read("src/app/globals.css");
  assert.match(css, /\.law-search-sticky\{top:86px\}/);
  assert.match(css, /@media \(max-width:720px\)\{\s*\n\s*\.law-search-sticky\{top:69px\}/);
  assert.match(css, /\.nav-hint\{word-break:keep-all\}/);
});

test("12 1차 모의 누적 경과 초 저장·복원", () => {
  const draft = parseFirstMockDraft(JSON.stringify({
    questionIds: ["q1"], answers: { q1: 1 }, limitMinutes: 40,
    startedAt: Date.now() - 3600_000, savedAt: new Date().toISOString(),
    elapsedSeconds: 754,
  }));
  assert.equal(draft.elapsedSeconds, 754);
  const stats = read("src/components/StatsTab.tsx");
  assert.match(stats, /elapsedSeconds: seconds/);
  assert.match(stats, /savedDraft\.elapsedSeconds \?\? legacyElapsed/);
});

const baseState = (over) => ({
  questions: [], essays: [], answers: [], attempts: [], cards: [],
  statutes: [], wrongNotes: [], usage: [], completions: {}, ...over,
});

test("14 유예 카드 스마트세션·예보 제외, 집중 과제 오답 수 기준 통일", () => {
  const card = (id, over) => ({
    id, front: id, back: "b", kind: "k", intervalDays: 1,
    dueDate: "2026-12-30", reviews: 0, createdAt: "", ...over,
  });
  const state = baseState({
    cards: [card("due"), card("suspended", { suspended: true })],
    questions: [
      { id: "q1", subject: "민법", stem: "s", choices: [], answerIndex: 0, explanation: "", source: "official", createdAt: "" },
      { id: "q2", subject: "민법", stem: "s", choices: [], answerIndex: 0, explanation: "", source: "related", createdAt: "" },
    ],
    wrongNotes: [
      { questionId: "q1", wrongCount: 1, lastWrongAt: "", graduated: false },
      { questionId: "q2", wrongCount: 1, lastWrongAt: "", graduated: false },
      { questionId: "deleted", wrongCount: 1, lastWrongAt: "", graduated: false },
    ],
  });
  const steps = smartSession(state, "2026-12-30");
  assert.match(steps.find((s) => s.id === "s-cards").title, /복습 카드 1장/);
  assert.equal(reviewForecast(state, "2026-12-30")[0].count, 1);
  const focus = focusPlan(state, "2026-12-30");
  assert.ok(focus.some((f) => f.title.includes("졸업 전 오답 1문항")));
});

test("15·17 집중 타이머 결정적 id와 uid 사용 배선", () => {
  const timer = read("src/components/FocusTimer.tsx");
  assert.match(timer, /`pomodoro-\$\{timer\.endsAt\}`/);
  assert.match(timer, /some\(\(l\) => l\.id === log\.id\)/);
  assert.doesNotMatch(read("src/components/TutorTab.tsx"), /usage-\$\{Date\.now\(\)\}/);
  assert.doesNotMatch(read("src/components/TodayExtras.tsx"), /note-\$\{Date\.now\(\)\}/);
});

test("16 카드 TSV 수식 주입 방지", () => {
  const tsv = cardsToTsv([
    { front: "=SUM(A1:A2)", back: "+cmd", kind: "@kind" },
    { front: "정상", back: "-1", kind: "법규" },
  ]);
  assert.match(tsv, /^'=SUM/);
  assert.match(tsv, /'\+cmd/);
  assert.match(tsv, /'@kind/);
  assert.match(tsv, /'-1/);
});

test("18 법령 팩 적용은 update 완료 뒤 메시지·busy 정리", () => {
  const law = read("src/components/LawTab.tsx");
  assert.equal((law.match(/await update\(\(s\) => \{/g) ?? []).length, 2);
});

test("19 모의 리뷰 배지·이어풀기 missing 제외·CSV needsOriginal", () => {
  const questions = [
    { id: "ok", needsOriginal: true, stem: "전사된 지문", choices: ["a", "b"] },
    { id: "missing", needsOriginal: true, stem: "[원문참조] 표", choices: ["a", "b"] },
    { id: "plain", stem: "일반", choices: ["a", "b"] },
  ];
  const draft = { questionIds: ["ok", "missing", "plain"], answers: {}, limitMinutes: 0, startedAt: 1, savedAt: "" };
  assert.deepEqual(resumableMockQuestions(draft, questions).map((q) => q.id), ["ok", "plain"]);
  assert.match(read("src/components/StatsTab.tsx"), /originalGradeLabel\(originalGrade\(q\)\)/);
  const q = {
    id: "q1", subject: "민법", stem: "지문", choices: ["1", "2", "3", "4", "5"],
    answerIndex: 0, explanation: "", source: "official", createdAt: "",
    needsOriginal: true,
  };
  const csv = questionsToCsv([q]);
  assert.match(csv, /needsOriginal/);
  const parsed = parseQuestionsCsv(csv, () => "new-id", "2026-12-30T00:00:00Z");
  assert.equal(parsed.items[0].needsOriginal, true);
});
