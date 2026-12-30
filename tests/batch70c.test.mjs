import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  dueCards,
  editCard,
  isSuspendedCard,
  suspendCard,
  unsuspendCard,
} from "../src/lib/cards.ts";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

const card = (over = {}) => ({
  id: "c1",
  front: "앞면",
  back: "뒷면",
  kind: "법규 조문",
  intervalDays: 7,
  dueDate: "2026-12-30",
  reviews: 5,
  lastRating: "known",
  createdAt: "2026-12-01T00:00:00.000Z",
  fsrs: { stability: 12.5, difficulty: 5.5, state: 2, lapses: 1, lastReview: "2026-12-23T00:00:00.000Z" },
  ...over,
});

test("배치 70c: 유예 카드는 복습 큐에서 빠지고 해제하면 오늘 돌아온다", () => {
  const today = "2026-12-30";
  const suspended = suspendCard(card());
  assert.equal(isSuspendedCard(suspended), true);
  // 배치 71: 정식 suspended 필드로 표시하고 기한은 건드리지 않는다
  assert.equal(suspended.suspended, true);
  assert.equal(suspended.dueDate, "2026-12-30");
  // 간격·FSRS·복습 횟수는 유예해도 그대로다
  assert.equal(suspended.intervalDays, 7);
  assert.deepEqual(suspended.fsrs, card().fsrs);
  assert.equal(suspended.reviews, 5);
  // dueCards가 유예 카드를 제외한다(기한이 지났어도)
  assert.deepEqual(dueCards([suspended], today), []);
  assert.equal(dueCards([card(), suspended], today).length, 1);
  // 해제하면 오늘 기한으로 큐에 복귀하고 FSRS는 유지된다
  const restored = unsuspendCard(suspended, today);
  assert.equal(isSuspendedCard(restored), false);
  assert.equal(restored.dueDate, today);
  assert.deepEqual(restored.fsrs, card().fsrs);
  assert.equal(dueCards([restored], today).length, 1);
  // 이미 유예/비유예 상태에서는 멱등하다
  assert.equal(suspendCard(suspended), suspended);
  assert.equal(unsuspendCard(card(), today).dueDate, "2026-12-30");
});

test("배치 70c: 카드 인라인 편집은 내용만 바꾸고 FSRS 상태를 유지한다", () => {
  const edited = editCard(card(), { front: " 새 앞면 ", back: "새 뒷면", kind: "용어 정의" });
  assert.equal(edited.front, "새 앞면");
  assert.equal(edited.back, "새 뒷면");
  assert.equal(edited.kind, "용어 정의");
  assert.deepEqual(edited.fsrs, card().fsrs);
  assert.equal(edited.intervalDays, 7);
  assert.equal(edited.dueDate, "2026-12-30");
  assert.equal(edited.reviews, 5);
  // 유예 카드 편집해도 유예가 풀리지 않는다
  const editedSuspended = editCard(suspendCard(card()), { front: "앞", back: "뒤", kind: "법규 조문" });
  assert.equal(isSuspendedCard(editedSuspended), true);
  // 빈 값은 저장 거부(null)
  assert.equal(editCard(card(), { front: "  ", back: "뒤", kind: "법규 조문" }), null);
  assert.equal(editCard(card(), { front: "앞", back: "", kind: "법규 조문" }), null);
  assert.equal(editCard(card(), { front: "앞", back: "뒤", kind: " " }), null);
});

test("배치 70c: 1차 모의 리뷰·네비게이터·미답 경고·풀 안내·전체화면", () => {
  const stats = read("../src/components/StatsTab.tsx");
  // 제출 후 문항별 리뷰: 내 답·정답·해설, 틀린 문항만 보기 토글
  assert.match(stats, /모의고사 리뷰/);
  assert.match(stats, /틀린 문항만 보기/);
  assert.match(stats, /내 답:/);
  assert.match(stats, /정답:/);
  assert.match(stats, /해설:/);
  assert.match(stats, /wrongOnly && correct\) return null/);
  // 문항 네비게이터: 답한 문항 표시 + 이동
  assert.match(stats, /모의고사 문항 이동/);
  assert.match(stats, /mock-q-\$\{q\.id\}/);
  assert.match(stats, /답함.*미답|미답.*답함/);
  // 미답 경고: 수동 제출만 확인, 자동 제출은 우회
  assert.match(stats, /아직 답하지 않은 문항이 \$\{unanswered\}개/);
  assert.match(stats, /submitExam\(true\)/);
  assert.match(stats, /onClick=\{\(\) => submitExam\(\)\}/);
  // 풀 안내가 실제 구성(관련 제외, 연습 포함)과 일치
  assert.match(stats, /관련 자격 기출 \{mockPool\.related\}문항과 표·수식이 비어 있는 원본확인 \{mockPool\.missing\}문항은 출제에서 제외/);
  assert.match(stats, /직접 작성 연습 \{mockPool\.sample\}/);
  assert.match(stats, /disabled=\{mockPool\.total === 0\}/);
  // 네이티브 Fullscreen API, 미지원 시 버튼 숨김
  assert.match(stats, /requestFullscreen/);
  assert.match(stats, /fullscreenEnabled/);
  assert.match(stats, /\{fullscreenSupported && \(/);
  // attempts에 문제 출처 스냅샷 기록
  assert.match(stats, /source: q\.source/);
});

test("배치 70c: 카드 편집·유예 UI", () => {
  const cards = read("../src/components/CardsTab.tsx");
  assert.match(cards, /editCard\(c, editForm\)/);
  assert.match(cards, /toggleSuspend/);
  assert.match(cards, /유예 해제/);
  assert.match(cards, /isSuspendedCard\(c\)/);
  // 유예 기한 센티넬 날짜를 그대로 보여주지 않는다
  assert.match(cards, /suspended \? "유예 중" : c\.dueDate/);
});

test("배치 70c: 계산·빈칸 채점 무효화와 재채점 중복 방지", () => {
  const calc = read("../src/components/CalcTab.tsx");
  const law = read("../src/components/LawTab.tsx");
  for (const src of [calc, law]) {
    // 채점 뒤 입력 변경 시 grade 표시 제거 + 안내
    assert.match(src, /if \(grade\) \{ setGrade\(null\); setGradeCleared\(true\); \}/);
    assert.match(src, /입력을 바꿔 채점 결과를 지웠습니다/);
    // 같은 문제·같은 답 서명 집합으로 중복 적재 방지, 답 변경 시 새 기록 안내
    assert.match(src, /recordedRef\.current\.has\(signature\)/);
    assert.match(src, /같은 답으로 이미 기록했습니다/);
    assert.match(src, /답이 바뀌어 새 기록으로 남겼습니다/);
  }
  // 빈칸은 조문·시드·빈칸 수까지 서명에 포함한다
  assert.match(law, /statute\.id\}\|\$\{seed\}\|\$\{blankCount\}/);
});

test("배치 70c: 히트맵 표 대안과 과목 진행바 progressbar 통일", () => {
  const stats = read("../src/components/StatsTab.tsx");
  assert.match(stats, /날짜별 활동 건수 표로 보기/);
  assert.match(stats, /<th scope="col">날짜<\/th><th scope="col">활동 건수<\/th>/);
  // 1차 과목별 정답률 바도 다른 성적 바와 같은 progressbar 역할
  assert.match(stats, /role="progressbar" aria-valuenow=\{s\.accuracy \?\? 0\}/);
  assert.match(stats, /aria-label=\{`\$\{s\.subject\} 정답률`\}/);
});
