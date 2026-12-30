import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  applyOriginalFilter,
  buildBackupEnvelope,
  excludeMissingOriginal,
  hashForAction,
  originalGrade,
  parseHashAction,
  unwrapBackup,
} from "../src/lib/batch71.ts";
import {
  activeWrongQuestions,
  applyAttemptToWrongNotes,
  dueWrongQuestions,
} from "../src/lib/quiz.ts";
import { buildTodayQueue } from "../src/lib/queue.ts";
import { exportState, parseImportedState } from "../src/lib/store.ts";
import { mergeSyncDownload } from "../src/lib/batch63.ts";
import { pickMockQuestions } from "../src/lib/exam.ts";
import { seedState } from "../src/lib/seed.ts";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const q = (over = {}) => ({
  id: "q1", subject: "민법", stem: "지문", choices: ["a", "b", "c", "d", "e"],
  answerIndex: 0, explanation: "", source: "official", createdAt: "",
  ...over,
});

test("배치 71: 오답 간격 복습 사다리와 오늘 기한 분리", () => {
  let notes = applyAttemptToWrongNotes([], "q1", false, "2026-12-30T09:00:00", "sure");
  assert.equal(notes[0].dueDate, "2026-12-31");
  assert.equal(notes[0].intervalDays, 1);
  // 확실 정답: 3일 → 7일 → 졸업
  notes = applyAttemptToWrongNotes(notes, "q1", true, "2026-12-31T09:00:00", "sure");
  assert.equal(notes[0].dueDate, "2027-01-03");
  assert.equal(notes[0].graduated, false);
  notes = applyAttemptToWrongNotes(notes, "q1", true, "2027-01-03T09:00:00", "sure");
  assert.equal(notes[0].dueDate, "2027-01-10");
  notes = applyAttemptToWrongNotes(notes, "q1", true, "2027-01-10T09:00:00", "sure");
  assert.equal(notes[0].graduated, true);
  // 다시 틀리면 사다리 처음으로
  notes = applyAttemptToWrongNotes(notes, "q1", false, "2027-01-11T09:00:00", "sure");
  assert.equal(notes[0].intervalDays, 1);
  assert.equal(notes[0].dueDate, "2027-01-12");
  // 애매 정답은 2일 뒤
  const vague = applyAttemptToWrongNotes([], "q2", true, "2026-12-30T09:00:00", "vague");
  assert.equal(vague[0].dueDate, "2027-01-01");
  // 오늘 기한 분리: 기한 전 노트는 큐 카운트에서 빠지고 전체 풀에는 남는다
  const questions = [q(), q({ id: "q2" })];
  const mixed = [...notes, ...vague];
  assert.equal(activeWrongQuestions(questions, mixed).length, 2);
  assert.deepEqual(
    dueWrongQuestions(questions, mixed, "2027-01-01").map((x) => x.id),
    ["q2"],
  );
  // 기한 없는 구버전 노트는 오늘 기한으로 취급
  const legacy = [{ questionId: "q1", wrongCount: 1, lastWrongAt: "", graduated: false }];
  assert.equal(dueWrongQuestions(questions, legacy, "2026-12-30").length, 1);
});

test("배치 71: 카드 유예 정식 필드 마이그레이션과 병합 유지", () => {
  const state = seedState();
  state.cards = [{
    id: "c1", front: "앞", back: "뒤", kind: "용어", intervalDays: 7,
    dueDate: "9999-12-31", reviews: 3, createdAt: "",
  }];
  const restored = parseImportedState(exportState(state));
  assert.equal(restored.cards[0].suspended, true);
  assert.notEqual(restored.cards[0].dueDate, "9999-12-31");
  // 내보내기에도 suspended가 남는다
  assert.match(exportState(restored), /"suspended": true/);
  // 다운로드 병합: 상대 복습이 더 많아도 유예 유지, uncertain OR
  const local = seedState();
  local.cards = [{ ...restored.cards[0], reviews: 1 }];
  local.wrongNotes = [{ questionId: "q1", wrongCount: 1, lastWrongAt: "2026-12-30", graduated: false, uncertain: false, dueDate: "2027-01-05", intervalDays: 7 }];
  const remote = seedState();
  remote.cards = [{ ...restored.cards[0], reviews: 9, suspended: undefined }];
  remote.wrongNotes = [{ questionId: "q1", wrongCount: 1, lastWrongAt: "2026-12-30", graduated: false, uncertain: true, dueDate: "2027-01-01", intervalDays: 1 }];
  const merged = mergeSyncDownload(local, remote, undefined, { propagateDeletions: false });
  assert.equal(merged.cards[0].suspended, true);
  assert.equal(merged.wrongNotes[0].uncertain, true);
  assert.equal(merged.wrongNotes[0].dueDate, "2027-01-01");
});

test("배치 71: 빈 설정 객체가 서버 설정을 막지 않는다", () => {
  const local = seedState();
  local.examDates = { first: undefined, second: undefined };
  const remote = seedState();
  remote.examDates = { first: "2027-04-03", second: "2027-07-03" };
  const merged = mergeSyncDownload(local, remote, undefined, { propagateDeletions: false });
  assert.equal(merged.examDates.first, "2027-04-03");
});

test("배치 71: 백업 봉투에 초안 포함, 구버전 백업 호환", () => {
  const state = seedState();
  const envelope = buildBackupEnvelope(
    exportState(state),
    {
      "appraiser-study-essay-draft-v1": JSON.stringify({ e1: { essayId: "e1", text: "초안", savedAt: "" } }),
      "unknown-key": JSON.stringify({ x: 1 }),
      "appraiser-calc-draft-v1": "깨진JSON",
    },
    "2026-12-30T00:00:00.000Z",
  );
  const { drafts } = unwrapBackup(envelope);
  assert.deepEqual(Object.keys(drafts), ["appraiser-study-essay-draft-v1"]);
  // 봉투 백업도 상태로 읽힌다
  const restored = parseImportedState(envelope);
  assert.equal(restored.questions.length, state.questions.length);
  // 구버전 백업(상태만)도 그대로 읽히고 초안은 없다
  const legacy = unwrapBackup(exportState(state));
  assert.deepEqual(legacy.drafts, {});
  assert.equal(parseImportedState(exportState(state)).cards.length, state.cards.length);
});

test("배치 71: 원본확인 등급·필터·모의 제외", () => {
  const missing = q({ id: "m", needsOriginal: true, stem: "표 [원문참조] 참조" });
  const box = q({ id: "b", needsOriginal: true, stem: "수식 □ 값은" });
  const transcribed = q({ id: "t", needsOriginal: true, stem: "전사된 지문" });
  const normal = q({ id: "n" });
  assert.equal(originalGrade(missing), "missing");
  assert.equal(originalGrade(box), "missing");
  assert.equal(originalGrade(transcribed), "transcribed");
  assert.equal(originalGrade(normal), "none");
  const pool = [missing, box, transcribed, normal];
  assert.equal(applyOriginalFilter(pool, "missingOnly").length, 2);
  assert.equal(applyOriginalFilter(pool, "only").length, 3);
  assert.equal(applyOriginalFilter(pool, "exclude").length, 1);
  assert.deepEqual(excludeMissingOriginal(pool).map((x) => x.id), ["t", "n"]);
  // 모의 출제에서 표·수식 누락 문항 제외
  const many = Array.from({ length: 30 }, (_, i) =>
    q({ id: `m${i}`, needsOriginal: true, stem: "[원문참조]" }));
  const picked = pickMockQuestions([...many, normal], 20, 1);
  assert.deepEqual(picked.map((x) => x.id), ["n"]);
});

test("배치 71: 액션 딥링크와 큐 목적지 모드", () => {
  assert.deepEqual(parseHashAction("#quiz?mode=wrong"), { tab: "quiz", mode: "wrong" });
  assert.deepEqual(parseHashAction("#quiz?mode=민법"), { tab: "quiz", mode: "민법" });
  assert.deepEqual(parseHashAction("#quiz?mode=해킹"), { tab: "quiz" });
  assert.deepEqual(parseHashAction("#cards"), { tab: "cards" });
  assert.equal(hashForAction({ tab: "quiz", mode: "wrong" }), "#quiz?mode=wrong");
  const state = seedState();
  const queue = buildTodayQueue(state, "2026-12-30", { wrongCount: 3, dueCardCount: 0 });
  const wrongTask = queue.find((t) => t.id === "wrong-review");
  assert.equal(wrongTask.quizMode, "wrong");
  assert.match(wrongTask.detail, /오늘 복습 기한/);
});

test("배치 71: PC 분할 벤더링과 화면 연결", () => {
  const split = read("../src/components/PcSplit.tsx");
  assert.match(split, /react-resizable-panels/);
  assert.match(split, /min-width: 1180px/);
  const pkg = JSON.parse(read("../package.json"));
  assert.equal(pkg.dependencies["react-resizable-panels"], "4.28.2");
  const tutor = read("../src/components/TutorTab.tsx");
  assert.match(tutor, /PcSplit/);
  const backup = read("../src/components/BackupTab.tsx");
  assert.match(backup, /buildBackupEnvelope/);
  assert.match(backup, /syncBytes/);
  const page = read("../src/app/page.tsx");
  assert.match(page, /goTask/);
  assert.match(page, /dueWrongQuestions/);
});
