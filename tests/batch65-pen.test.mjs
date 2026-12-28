import assert from "node:assert/strict";
import test from "node:test";
import {
  appendStrokePoint,
  clampPageInput,
  DEFAULT_STROKE_COLOR,
  MAX_PAGE_STROKES,
  MAX_STROKE_POINTS_TOTAL,
  MIN_STROKE_POINT_DISTANCE,
  normalizePageStrokes,
  strokeLimitMessage,
  strokeOutlinePath,
  strokePointCount,
  strokePointsToPx,
  strokesOnPage,
  thinStrokePoints,
} from "../src/lib/handwriting.ts";
import {
  handwrittenFileNameMismatch,
  parseHandwrittenDraftMap,
  removeHandwrittenDraft,
  upsertHandwrittenDraft,
} from "../src/lib/draft.ts";
import { seedState } from "../src/lib/seed.ts";
import { exportState, parseImportedState } from "../src/lib/store.ts";

const stroke = (id, page, points, extra = {}) => ({
  id,
  page,
  color: DEFAULT_STROKE_COLOR,
  width: 0.35,
  points,
  ...extra,
});

test("펜 획 솎아내기: 최소 거리 미만 점 제거·좌표 클램프·소수 1자리", () => {
  const points = thinStrokePoints([
    [10, 10, 0.5],
    [10.1, 10.05, 0.6], // 0.2% 미만이라 버려진다
    [10.3, 10, 2], // 압력은 1로 잘린다
    [150, -5], // 좌표는 0-100으로 잘린다
    ["x", 10], // 깨진 점은 버려진다
    [50.04, 49.96, -1], // 소수 1자리 반올림, 압력 0으로 클램프
  ]);
  assert.deepEqual(points, [
    [10, 10, 0.5],
    [10.3, 10, 1],
    [100, 0],
    [50, 50, 0],
  ]);
  assert.equal(MIN_STROKE_POINT_DISTANCE, 0.2);
  // 남은 점끼리는 최소 거리 이상 떨어져 있다.
  for (let i = 1; i < points.length; i++) {
    const d = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    assert.ok(d >= MIN_STROKE_POINT_DISTANCE, `거리 ${d}`);
  }
});

test("그리는 중 점 붙이기: 너무 가까우면 같은 배열을 돌려준다", () => {
  const start = [[10, 10, 0.5]];
  assert.equal(appendStrokePoint(start, [10.1, 10]), start);
  const next = appendStrokePoint(start, [11, 10, 0.8]);
  assert.deepEqual(next, [
    [10, 10, 0.5],
    [11, 10, 0.8],
  ]);
  assert.equal(start.length, 1); // 원본 불변
});

test("펜 획 정규화: 깨진 획 제거·색/굵기/쪽 클램프·중복 id", () => {
  const normalized = normalizePageStrokes([
    stroke("a", 2, [[10, 10], [20, 20, 0.7]]),
    stroke("a", 1, [[30, 30]]), // 중복 id
    stroke("", 1, [[30, 30]]), // id 없음
    stroke("b", 0, [[30, 30]], { color: "red", width: 99 }), // 쪽 1로, 색 기본값, 굵기 2로
    stroke("c", 5000, [[30, 30]], { color: "#AABBCC", width: 0.01 }), // 쪽 999로, 굵기 0.1로
    stroke("d", 1, []), // 점 없음
    stroke("e", 1, "점아님"),
    "획아님",
    null,
  ]);
  assert.deepEqual(
    normalized.map((s) => [s.id, s.page, s.color, s.width]),
    [
      ["a", 2, DEFAULT_STROKE_COLOR, 0.35],
      ["b", 1, DEFAULT_STROKE_COLOR, 2],
      ["c", 999, "#aabbcc", 0.1],
    ],
  );
  assert.equal(normalizePageStrokes(undefined), undefined);
  assert.equal(normalizePageStrokes([]), undefined);
  assert.equal(normalizePageStrokes("획"), undefined);
});

test("펜 획 정규화 상한: 획 200개·총점 15,000개", () => {
  const many = Array.from({ length: MAX_PAGE_STROKES + 50 }, (_, i) =>
    stroke(`s${i}`, 1, [[10, 10]]),
  );
  assert.equal(normalizePageStrokes(many).length, MAX_PAGE_STROKES);

  // 한 획에 점을 몰아 넣어도 총점 상한을 넘지 않는다(솎아내기 뒤 기준).
  const dense = [];
  for (let x = 0; x <= 100; x += 0.25) {
    for (let y = 0; y <= 100; y += 0.25) dense.push([x, y]);
  }
  const capped = normalizePageStrokes([stroke("big", 1, dense)]);
  assert.equal(strokePointCount(capped), MAX_STROKE_POINTS_TOTAL);

  // 여러 획 합산으로도 상한을 넘지 않는다.
  const two = normalizePageStrokes([
    stroke("one", 1, dense.slice(0, 40000)),
    stroke("two", 1, dense.slice(40000)),
  ]);
  assert.ok(strokePointCount(two) <= MAX_STROKE_POINTS_TOTAL);
});

test("상한 안내: 조용한 절단 대신 메시지를 돌려준다", () => {
  assert.equal(strokeLimitMessage([], 1), null);
  const full = Array.from({ length: MAX_PAGE_STROKES }, (_, i) =>
    stroke(`s${i}`, 1, [[10, 10]]),
  );
  assert.match(strokeLimitMessage(full, 1), /상한 200개/);
  const pointFull = [
    stroke("big", 1, Array.from({ length: MAX_STROKE_POINTS_TOTAL }, () => [10, 10])),
  ];
  assert.match(strokeLimitMessage(pointFull, 1), /점 상한/);
});

test("쪽 입력 클램프: 알려진 쪽수를 넘지 않는다", () => {
  assert.equal(clampPageInput(999, 3), 3);
  assert.equal(clampPageInput(2, 3), 2);
  assert.equal(clampPageInput(0, 3), 1);
  assert.equal(clampPageInput(-5, 0), 1);
  assert.equal(clampPageInput(5000, 0), 999); // 쪽수 모르면 999까지
  assert.equal(clampPageInput(Number.NaN, 3), 1);
});

test("획 렌더 변환: % 좌표를 실측 px로, 외곽선을 SVG path로", () => {
  assert.deepEqual(strokePointsToPx([[50, 25, 0.8], [0, 100]], 800, 1000), [
    [400, 250, 0.8],
    [0, 1000, 0.5], // 압력 없으면 0.5
  ]);
  assert.equal(
    strokeOutlinePath([[1.24, 2.26], [3, 4], [5, 6]]),
    "M 1.2 2.3 L 3.0 4.0 L 5.0 6.0 Z",
  );
  assert.equal(strokeOutlinePath([]), "");
  assert.deepEqual(
    strokesOnPage([stroke("a", 1, [[1, 1]]), stroke("b", 2, [[1, 1]])], 2).map((s) => s.id),
    ["b"],
  );
});

test("백업 왕복: 펜 획 보존·구버전 기록 호환·본문 필드 제거", () => {
  const s = seedState("2026-12-28");
  const raw = JSON.parse(exportState(s));
  raw.answers = [
    {
      id: "hw-pen",
      essayId: s.essays[0].id,
      text: "자필 답안 텍스트",
      createdAt: "2026-12-28T10:00:00.000Z",
      inputMode: "handwritten",
      file: {
        name: "답안.pdf",
        mimeType: "application/pdf",
        sizeBytes: 12345,
        kind: "pdf",
        pageCount: 2,
        uploadedAt: "2026-12-28T10:00:00.000Z",
        textSource: "manual",
      },
      pageStrokes: [
        stroke("p1", 1, [[10, 10, 0.5], [20.04, 30.06, 0.9]], { width: 0.7 }),
        stroke("p2", 2, [[150, -5]]),
      ],
    },
    // 구버전 기록: 펜 획 필드가 아예 없다.
    { id: "old1", essayId: s.essays[0].id, text: "옛 답안", createdAt: "" },
  ];
  const parsed = parseImportedState(JSON.stringify(raw));
  const hw = parsed.answers.find((a) => a.id === "hw-pen");
  assert.deepEqual(hw.pageStrokes, [
    { id: "p1", page: 1, color: DEFAULT_STROKE_COLOR, width: 0.7, points: [[10, 10, 0.5], [20, 30.1, 0.9]] },
    { id: "p2", page: 2, color: DEFAULT_STROKE_COLOR, width: 0.35, points: [[100, 0]] },
  ]);
  assert.equal(parsed.answers.find((a) => a.id === "old1").pageStrokes, undefined);

  // 내보내기 -> 다시 가져오기 왕복에서도 획이 그대로다.
  const exported = exportState(parsed);
  const roundTripped = parseImportedState(exported);
  assert.deepEqual(
    roundTripped.answers.find((a) => a.id === "hw-pen").pageStrokes,
    hw.pageStrokes,
  );
});

test("자필 초안 보관: 전사·메모·획 왕복, 파일 본문은 담기지 않는다", () => {
  const draft = {
    essayId: "essay-1",
    transcript: "Ⅰ. 서론\n쟁점을 검토한다",
    memos: [
      { id: "m1", page: 1, x: 10, y: 20, kind: "missing", text: "쟁점 누락", createdAt: "" },
    ],
    strokes: [stroke("p1", 1, [[10, 10, 0.5], [30, 40]])],
    fileName: "답안.pdf",
    savedAt: "2026-12-28T10:00:00.000Z",
    // 파일 본문으로 보이는 필드는 정규화에서 버려져야 한다.
    fileBody: "SECRET_BODY",
    dataUrl: "data:application/pdf;base64,SECRET_BODY",
  };
  const map = upsertHandwrittenDraft({}, draft);
  const serialized = JSON.stringify(map);
  assert.equal(serialized.includes("SECRET_BODY"), false);
  const restored = parseHandwrittenDraftMap(serialized)["essay-1"];
  assert.equal(restored.transcript, draft.transcript);
  assert.equal(restored.memos.length, 1);
  assert.deepEqual(restored.strokes, draft.strokes);
  assert.equal(restored.fileName, "답안.pdf");

  // 문항별로 따로 보관되고 서로 덮어쓰지 않는다.
  const map2 = upsertHandwrittenDraft(map, { ...draft, essayId: "essay-2", transcript: "다른 문항" });
  assert.equal(Object.keys(map2).length, 2);
  assert.equal(map2["essay-1"].transcript, draft.transcript);

  // 내용이 비면 초안이 지워진다.
  const cleared = upsertHandwrittenDraft(map2, {
    essayId: "essay-1",
    transcript: "  ",
    memos: [],
    strokes: [],
    savedAt: "2026-12-28T11:00:00.000Z",
  });
  assert.equal(cleared["essay-1"], undefined);
  assert.ok(cleared["essay-2"]);

  // 채점 완료·초기화용 제거.
  assert.deepEqual(removeHandwrittenDraft(cleared, "essay-2"), {});

  // 깨진 보관함은 빈 보관함으로 읽힌다.
  assert.deepEqual(parseHandwrittenDraftMap("깨진 JSON"), {});
  assert.deepEqual(parseHandwrittenDraftMap(null), {});
  assert.deepEqual(
    parseHandwrittenDraftMap(JSON.stringify({ x: { essayId: "y", transcript: "불일치" } })),
    {},
  );
});

test("자필 초안 획 상한: 보관할 때도 정규화 상한을 적용한다", () => {
  const many = Array.from({ length: MAX_PAGE_STROKES + 10 }, (_, i) =>
    stroke(`s${i}`, 1, [[10, 10]]),
  );
  const map = upsertHandwrittenDraft({}, {
    essayId: "essay-1",
    transcript: "",
    memos: [],
    strokes: many,
    savedAt: "2026-12-28T10:00:00.000Z",
  });
  assert.equal(map["essay-1"].strokes.length, MAX_PAGE_STROKES);
});

test("파일명 불일치 판정: 양쪽 이름이 있을 때만 경고한다", () => {
  assert.equal(handwrittenFileNameMismatch("답안.pdf", "다른답안.pdf"), true);
  assert.equal(handwrittenFileNameMismatch("답안.pdf", "답안.pdf"), false);
  assert.equal(handwrittenFileNameMismatch("답안.pdf", " 답안.pdf "), false);
  assert.equal(handwrittenFileNameMismatch(undefined, "답안.pdf"), false);
  assert.equal(handwrittenFileNameMismatch("답안.pdf", undefined), false);
  assert.equal(handwrittenFileNameMismatch("", ""), false);
});
