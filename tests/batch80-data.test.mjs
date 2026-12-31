import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const d1 = JSON.parse(readFileSync(new URL("../public/data/gichul1.json", import.meta.url), "utf8"));
const byId = new Map(d1.questions.map((q) => [q.id, q]));

// 배치80 1/3: 2024·2025년 표 문항 36문항(그림 2문항 제외) + 전면대체 4문항 해제
const RELEASED = [
  "gichul1-2024-1교시-61",
  ...[43, 44, 48, 52, 57, 58, 59, 61, 62, 63, 70, 71, 72, 73, 75, 76].map((n) => `gichul1-2024-2교시-${n}`),
  ...[55, 96, 116].map((n) => `gichul1-2025-1교시-${n}`),
  ...[43, 45, 47, 50, 53, 58, 60, 61, 63, 67, 71, 72, 73, 74, 78, 79].map((n) => `gichul1-2025-2교시-${n}`),
  "gichul1-2014-1교시-55",
  "gichul1-2019-1교시-43",
  "gichul1-2019-1교시-55",
  "gichul1-2019-1교시-57",
];
// 해제 전 최종정답 고정(변경 금지)
const ANSWER_INDEX = {
  "gichul1-2024-1교시-61": 3, "gichul1-2024-2교시-43": 3, "gichul1-2024-2교시-44": 1,
  "gichul1-2024-2교시-48": 1, "gichul1-2024-2교시-52": 3, "gichul1-2024-2교시-57": 4,
  "gichul1-2024-2교시-58": 2, "gichul1-2024-2교시-59": 0, "gichul1-2024-2교시-61": 0,
  "gichul1-2024-2교시-62": 0, "gichul1-2024-2교시-63": 2, "gichul1-2024-2교시-70": 3,
  "gichul1-2024-2교시-71": 2, "gichul1-2024-2교시-72": 3, "gichul1-2024-2교시-73": 0,
  "gichul1-2024-2교시-75": 2, "gichul1-2024-2교시-76": 4, "gichul1-2025-1교시-55": 4,
  "gichul1-2025-1교시-96": 0, "gichul1-2025-1교시-116": 2, "gichul1-2025-2교시-43": 1,
  "gichul1-2025-2교시-45": 0, "gichul1-2025-2교시-47": 2, "gichul1-2025-2교시-50": 2,
  "gichul1-2025-2교시-53": 3, "gichul1-2025-2교시-58": 2, "gichul1-2025-2교시-60": 4,
  "gichul1-2025-2교시-61": 1, "gichul1-2025-2교시-63": 0, "gichul1-2025-2교시-67": 3,
  "gichul1-2025-2교시-71": 0, "gichul1-2025-2교시-72": 4, "gichul1-2025-2교시-73": 1,
  "gichul1-2025-2교시-74": 2, "gichul1-2025-2교시-78": 1, "gichul1-2025-2교시-79": 1,
  "gichul1-2014-1교시-55": 0, "gichul1-2019-1교시-43": 2, "gichul1-2019-1교시-55": 4,
  "gichul1-2019-1교시-57": 1,
};
const TABLE_IDS = RELEASED.filter(
  (id) => !["gichul1-2019-1교시-43", "gichul1-2019-1교시-55", "gichul1-2019-1교시-57"].includes(id),
);

test("배치80 데이터: 총 2520 유지, checkedAt 갱신, 해설없음 275→235→159(배치81)", () => {
  assert.equal(d1.checkedAt, "2026-12-31");
  assert.equal(d1.questions.length, 2520);
  assert.equal(new Set(d1.questions.map((q) => q.id)).size, 2520);
  const noMemo = d1.questions.filter((q) => !q.explanation.includes("직접 작성 해설 메모"));
  assert.equal(noMemo.length, 159);
  assert.equal(d1.questions.filter((q) => q.needsOriginal).length, 169);
});

test("배치80 해제 40문항: 자리표시 부재, 표 전사, 해설 메모와 정답 표기 일치", () => {
  assert.equal(RELEASED.length, 40);
  const dist = {};
  for (const id of RELEASED) {
    const q = byId.get(id);
    assert.ok(q, id);
    dist[`${q.year} ${q.subject}`] = (dist[`${q.year} ${q.subject}`] ?? 0) + 1;
    assert.equal(q.needsOriginal, false, id);
    assert.equal(q.answerIndex, ANSWER_INDEX[id], `${id} 정답 변경`);
    assert.ok(q.acceptedAnswers.includes(q.answerIndex), id);
    const text = [q.stem, ...q.choices].join("\n");
    for (const placeholder of ["[원문참조]", "[원본 확인]", "[수식·표 문항]", "□"]) {
      assert.ok(!text.includes(placeholder), `${id} 자리표시 ${placeholder}`);
    }
    assert.equal(q.choices.length, 5, id);
    assert.ok(q.choices.every((c) => c.trim().length > 0), id);
    assert.ok(q.explanation.includes("직접 작성 해설 메모(공식 해설 아님)"), id);
    assert.ok(q.sourceMemo.includes("2026-12-31"), id);
    if (id === "gichul1-2024-2교시-61") {
      assert.deepEqual(q.acceptedAnswers, [0, 1, 2, 3, 4], id);
      assert.ok(q.explanation.includes("최종정답은 전원 정답 인정입니다."), id);
    } else {
      assert.ok(q.explanation.endsWith(`최종정답은 ${q.answerIndex + 1}번입니다.`), id);
    }
  }
  assert.deepEqual(dist, {
    "2024 경제학원론": 1, "2024 회계학": 16,
    "2025 경제학원론": 1, "2025 부동산학원론": 2, "2025 회계학": 16,
    "2014 경제학원론": 1, "2019 경제학원론": 3,
  });
  for (const id of TABLE_IDS) {
    assert.ok(byId.get(id).stem.includes("|---"), `${id} 마크다운 표`);
  }
});

test("배치80 전사 핵심 수치 대조(원본 표)", () => {
  const stem = (id) => byId.get(id).stem;
  assert.ok(stem("gichul1-2024-1교시-61").includes("| 2023년 | 100 | 15 | 100 | 40 |"));
  assert.ok(stem("gichul1-2024-2교시-43").includes("| 제품 A | ₩1,000 | ₩900 | ₩950 | - |"));
  assert.ok(stem("gichul1-2024-2교시-52").includes("2.4018"));
  assert.ok(stem("gichul1-2024-2교시-61").includes("1,300"));
  assert.ok(stem("gichul1-2025-1교시-55").includes("| R | (20, 30) | (25, 0) |"));
  assert.ok(stem("gichul1-2025-1교시-116").includes("92,800"));
  assert.ok(stem("gichul1-2025-2교시-58").includes("106.7%"));
  assert.ok(stem("gichul1-2025-2교시-73").includes("8,500단위"));
  assert.ok(stem("gichul1-2014-1교시-55").includes("A국 -5억 달러, B국 -5억 달러"));
  assert.deepEqual(byId.get("gichul1-2019-1교시-43").choices,
    ["2Px < 3Py", "2Px > 3Py", "3Px < 2Py", "3Px > 2Py", "Px < Py"]);
  assert.ok(stem("gichul1-2019-1교시-55").includes("C1(q1)=q1^2, C2(q2)=2q2"));
  assert.equal(byId.get("gichul1-2019-1교시-57").choices[1], "εA = 1, εB > 1");
});

test("배치80 미해제: 그림 2문항과 2018 전면대체 1문항은 원본확인 유지", () => {
  for (const id of ["gichul1-2024-1교시-41", "gichul1-2024-1교시-43", "gichul1-2018-1교시-53"]) {
    assert.equal(byId.get(id).needsOriginal, true, id);
  }
  // 2024·2025년 잔여 원본확인은 그림 2문항뿐
  const rest = d1.questions.filter((q) => q.needsOriginal && (q.year === 2024 || q.year === 2025));
  assert.deepEqual(rest.map((q) => q.id).sort(),
    ["gichul1-2024-1교시-41", "gichul1-2024-1교시-43"]);
});
