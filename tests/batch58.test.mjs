import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const d1 = JSON.parse(readFileSync("public/data/gichul1.json", "utf8"));
const d2 = JSON.parse(readFileSync("public/data/gichul2.json", "utf8"));

test("배치 58: 1차 해설 메모 2245문항(배치 60 반영 후), 과목별 최소 100문항", () => {
  const memo = d1.questions.filter((q) => q.explanation.includes("직접 작성 해설 메모"));
  assert.equal(d1.questions.length, 2520);
  assert.equal(memo.length, 2245);
  assert.ok(memo.every((q) => q.explanation.includes("공식 해설 아님")));
  const by = {};
  for (const q of memo) by[q.subject] = (by[q.subject] ?? 0) + 1;
  assert.deepEqual(by, {
    "민법": 510, "경제학원론": 404, "부동산학원론": 412,
    "감정평가관계법규": 514, "회계학": 405,
  });
  // 메모 본문이 비어 있지 않고 중복 메모가 없다
  const bodies = memo.map((q) => q.explanation.split("직접 작성 해설 메모(공식 해설 아님): ")[1]);
  assert.ok(bodies.every((b) => b && b.trim().length >= 20));
  assert.ok(new Set(bodies).size >= 590); // 기존 일반 메모 중복 포함
});

test("배치 58: 2차 156문항 전부 해설 근거 포함, 공식 아님 표시", () => {
  assert.equal(d2.essays.length, 156);
  for (const e of d2.essays) {
    assert.ok(e.modelAnswer.includes("직접 작성 해설 근거(공식 모범답안·채점기준 아님)"), e.id);
    assert.ok(e.modelAnswer.includes("쟁점 전개 순서"), e.id);
    assert.ok(e.modelAnswer.includes("법령 근거"), e.id);
    assert.ok(e.modelAnswer.includes("자주 빠지는 항목"), e.id);
    assert.ok([10,15,20,30,35,40].includes(Math.round(e.rubric.reduce((s, r) => s + r.maxScore, 0))), e.id); // 배치 78 실제 배점
    assert.ok(e.rubric.some((r) => r.axis === "law"), e.id);
    assert.ok(e.rubric.some((r) => r.axis === "ai"), e.id);
  }
});

test("배치 58: 복수·전원 정답과 원본 확인 표시 유지", () => {
  const multi = d1.questions.filter((q) => (q.acceptedAnswers?.length ?? 0) > 1);
  assert.ok(multi.length > 0);
  assert.ok(d1.questions.some((q) => q.needsOriginal));
  assert.ok(d1.questions.every((q) => q.acceptedAnswers.includes(q.answerIndex)));
});
