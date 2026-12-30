import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const b65 = await import("../src/lib/batch65.ts");
const b63 = await import("../src/lib/batch63.ts");
const { seedState } = await import("../src/lib/seed.ts");
const TODAY = "2026-12-28";

/** 수동으로 시간을 흘리는 가짜 타이머. */
function fakeTimers() {
  let now = 0;
  let seq = 0;
  const timers = new Map();
  return {
    api: {
      setTimeout: (cb, ms) => {
        seq += 1;
        timers.set(seq, { cb, at: now + ms });
        return seq;
      },
      clearTimeout: (id) => timers.delete(id),
    },
    advance(ms) {
      now += ms;
      for (const [id, t] of [...timers]) {
        if (t.at <= now) {
          timers.delete(id);
          t.cb();
        }
      }
    },
  };
}

test("배치 65 P1-1: 저장 디바운스는 trailing으로 모아 한 번만 저장한다", () => {
  assert.ok(b65.SAVE_DEBOUNCE_MS >= 300 && b65.SAVE_DEBOUNCE_MS <= 500);
  const timers = fakeTimers();
  const saved = [];
  const saver = b65.createDebouncedSaver((v) => saved.push(v), b65.SAVE_DEBOUNCE_MS, timers.api);
  saver.schedule("v1");
  timers.advance(200);
  saver.schedule("v2"); // 입력이 이어지면 타이머가 다시 시작된다
  timers.advance(200);
  assert.deepEqual(saved, []);
  assert.equal(saver.hasPending(), true);
  timers.advance(b65.SAVE_DEBOUNCE_MS);
  assert.deepEqual(saved, ["v2"]); // 마지막 값만 한 번 저장
  assert.equal(saver.hasPending(), false);
});

test("배치 65 P1-1: flush는 즉시 저장하고 cancel은 예약분을 버린다", () => {
  const timers = fakeTimers();
  const saved = [];
  const saver = b65.createDebouncedSaver((v) => saved.push(v), 400, timers.api);
  saver.schedule("a");
  saver.flush(); // visibilitychange hidden / pagehide 경로
  assert.deepEqual(saved, ["a"]);
  timers.advance(1000);
  assert.deepEqual(saved, ["a"]); // 타이머가 남아 다시 저장하지 않는다

  saver.schedule("b");
  saver.cancel(); // 다른 탭 ping / reloadLatest 경로
  assert.equal(saver.hasPending(), false);
  timers.advance(1000);
  assert.deepEqual(saved, ["a"]);

  saver.schedule("c", { immediate: true }); // 교체 작업 경로
  assert.deepEqual(saved, ["a", "c"]);
  saver.flush(); // 예약분 없으면 아무 일도 없다
  assert.deepEqual(saved, ["a", "c"]);
});

test("배치 65 P0-2: reload 세대 가드는 변경 시 재시도, 상한 초과 시 중단", () => {
  assert.equal(b65.reloadGuardDecision(5, 5, 0), "apply");
  assert.equal(b65.reloadGuardDecision(5, 6, 0), "retry");
  assert.equal(b65.reloadGuardDecision(5, 6, 1), "retry");
  assert.equal(b65.reloadGuardDecision(5, 6, 2), "abort");
  assert.equal(b65.RELOAD_MAX_ATTEMPTS, 3);
});

test("배치 65 P1-2: 팩 지문 병합은 로컬 우선, 원격 전용 지문은 유지", () => {
  assert.deepEqual(
    b65.mergePackFingerprints({ a: "local-new", b: "local" }, { a: "remote-old", c: "remote" }),
    { a: "local-new", b: "local", c: "remote" },
  );
  assert.deepEqual(b65.mergePackFingerprints(undefined, { a: "r" }), { a: "r" });
  assert.deepEqual(b65.mergePackFingerprints({ a: "l" }, undefined), { a: "l" });

  // mergeSyncDownload 통합: 옛 원격 지문이 로컬 최신 지문을 덮지 않는다
  const local = { ...seedState(TODAY), packFingerprints: { q1: "fp-new" } };
  const remote = { ...seedState(TODAY), packFingerprints: { q1: "fp-old", q2: "fp-remote" } };
  const merged = b63.mergeSyncDownload(local, remote);
  assert.equal(merged.packFingerprints.q1, "fp-new");
  assert.equal(merged.packFingerprints.q2, "fp-remote");
});

test("배치 65 P0-1: 동기화 다운로드는 await 중 변경까지 반영해 재병합한다", async () => {
  const clickState = seedState(TODAY);
  const remote = { ...seedState(TODAY), packFingerprints: { shared: "fp-old" } };
  // fetch·확인 창을 기다리는 동안 이 기기에 팩 문항과 지문이 생긴 상황
  const packQuestion = {
    id: "official-during-wait", subject: "민법", stem: "기다리는 동안 들어온 기출",
    choices: ["1", "2", "3", "4", "5"], answerIndex: 0, explanation: "",
    source: "official", createdAt: TODAY,
  };
  const latest = {
    ...clickState,
    questions: [...clickState.questions, packQuestion],
    packFingerprints: { shared: "fp-new", "official-during-wait": "fp-pack" },
  };
  await new Promise((r) => setTimeout(r, 1)); // await 구간 시뮬레이션
  const plan = b65.planReplace(clickState, latest, (l) => b63.mergeSyncDownload(l, remote));
  assert.equal(plan.changedDuringWait, true);
  assert.equal(plan.snapshotSource, latest); // 스냅샷은 적용 시점 최신 기준
  assert.ok(plan.next.questions.some((q) => q.id === "official-during-wait"));
  assert.equal(plan.next.packFingerprints.shared, "fp-new");

  // 바뀐 게 없으면 changedDuringWait는 거짓이다
  const quiet = b65.planReplace(clickState, clickState, (l) => l);
  assert.equal(quiet.changedDuringWait, false);
  assert.equal(quiet.snapshotSource, clickState);
});

test("배치 65 P0-1: 가져오기·복원 스냅샷은 적용 시점 최신 상태를 보관한다", () => {
  const clickState = seedState(TODAY);
  const imported = seedState(TODAY);
  const latest = {
    ...clickState,
    attempts: [
      ...clickState.attempts,
      { id: "during-wait", questionId: "q", subject: "민법", selected: 0, correct: true, at: `${TODAY}T10:00:00Z` },
    ],
  };
  const plan = b65.planReplace(clickState, latest, () => imported);
  assert.equal(plan.next, imported); // 교체 자체는 가져온 본이 기준
  assert.ok(plan.snapshotSource.attempts.some((a) => a.id === "during-wait")); // 기록은 보관본에 남는다
  assert.equal(plan.changedDuringWait, true);
});

test("배치 65: 저장 실패 안내는 폴백 착시 없이 정직하다", () => {
  assert.match(b65.STORAGE_FAILURE_MESSAGE, /localStorage에도 공간이 부족해 폴백 저장도 하지 못했습니다/);
  assert.match(b65.STORAGE_FAILURE_MESSAGE, /JSON을 내보내/);
  assert.match(b65.STORAGE_FAILURE_MESSAGE, /사라질 수 있습니다/);
});

test("배치 65: page·BackupTab 배선(디바운스 flush·취소·재병합·안내)", () => {
  const page = readFileSync("src/app/page.tsx", "utf8");
  assert.match(page, /createDebouncedSaver/);
  assert.match(page, /visibilitychange", flushOnHidden/);
  assert.match(page, /pagehide", flushOnPageHide/);
  assert.match(page, /mergeSyncDownload\(local, parsed, baseStateRef\.current/);
  assert.match(page, /reloadGuardDecision/);
  assert.match(page, /getState=\{getState\}/);
  // 세대 확정은 flush 콜백 안에서 한다(applyUpdate에서 세지 않는다)
  const flushBody = page.slice(page.indexOf("const flushSave"), page.indexOf("const saveDebouncedRef"));
  assert.match(flushBody, /generationRef\.current \+= 1/);
  assert.match(flushBody, /JSON\.stringify\(next\)/);
  const applyBody = page.slice(page.indexOf("const applyUpdate"), page.indexOf("const reloadLatest"));
  assert.doesNotMatch(applyBody, /JSON\.stringify|generationRef\.current \+= 1/);

  const backup = readFileSync("src/components/BackupTab.tsx", "utf8");
  assert.match(backup, /replaceWithSnapshot/);
  assert.match(backup, /planReplace\(base, latest, build\)/);
  assert.match(backup, /mergeSyncDownload\(latest, remote, base, \{ propagateDeletions: false \}\)/); // 적용 시점 재병합(배치 69: 삭제 전파 끔)
  assert.doesNotMatch(backup, /mergeSyncDownload\(state,/); // 클릭 시점 병합 제거
  assert.match(backup, /위 건수는 확인 시점 기준입니다/);
  assert.match(backup, /공개 자료 팩 가져오기·업데이트/); // 다운로드 후 팩 재적용 안내
  assert.match(backup, /\{ immediate: true \}/); // 교체 작업 즉시 저장
});

test("배치 65: html-to-image 버전 고정(package.json·lock 동기화)", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  assert.equal(pkg.dependencies["html-to-image"], "1.11.13");
  const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
  assert.equal(lock.packages[""].dependencies["html-to-image"], "1.11.13");
  assert.equal(lock.packages["node_modules/html-to-image"].version, "1.11.13");
});
