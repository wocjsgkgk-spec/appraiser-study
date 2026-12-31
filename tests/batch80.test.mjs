import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

/**
 * 배치 80 구현 3/3(코드·UI) 회귀 고정.
 * - P1 툼스톤 접두사 구멍: 공식 기출·관련 자격 삭제가 재적용 때 부활.
 * - P2: 동기화 미리보기 병합 모드, 스냅샷 6개+ corrupt 오판,
 *   논술 삭제 시 초안·자필 Blob 고아, AI 실패 경로 토큰 기록,
 *   작성 폼 maxLength와 정규화 상한 일치.
 * - UI: 1차 표 모바일 스크롤 단서·열 축소, PC 입력 폭 캡·문단
 *   measure, 미션 체크박스 히트 40px. 모바일 독·히어로 규칙 동결.
 * - CSP 보고 수집: 지시어 집계만, 본문·주소 저장 없음.
 */

const b48 = await import("../src/lib/batch48.ts");
const b72 = await import("../src/lib/batch72.ts");
const draft = await import("../src/lib/draft.ts");
const csp = await import("../src/lib/cspReport.ts");
const { mergeGichulPack } = await import("../src/lib/gichul.ts");
const { seedState } = await import("../src/lib/seed.ts");
const { parseImportedState, exportState } = await import("../src/lib/store.ts");

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const slot = (id) => ({
  id, createdAt: "2026-12-31T00:00:00Z", label: "교체 전 상태", json: `{"id":"${id}"}`,
});

/* P1 툼스톤 접두사 ---------------------------------------------------- */

test("배치 80 P1: 팩 접두사 전부를 툼스톤 대상으로 인정한다", () => {
  for (const id of [
    "public-card-h-abc",
    "public-statute-civil-133",
    "gichul1-2026-1교시-1",
    "gichul2-2026-감정평가 및 보상법규-1",
    "related-공인노무사-2023-1교시-51",
  ]) {
    assert.equal(b48.isPackItemId(id), true, id);
    assert.deepEqual(b48.addPackTombstone(undefined, id), [id], id);
  }
  // 사용자 항목·비슷한 접두사는 기록하지 않는다.
  for (const id of ["user-1", "gichul-1", "gichul3-1", "relatedx-1", "publicx-1", ""]) {
    assert.equal(b48.isPackItemId(id), false, id);
    assert.equal(b48.addPackTombstone(undefined, id), undefined, id);
  }
});

test("배치 80 P1: 정규화가 공식 기출·관련 자격 툼스톤을 버리지 않는다", () => {
  const state = seedState("2026-12-31");
  const tombstones = [
    "public-card-h-abc",
    "gichul1-2026-1교시-1",
    "gichul2-2026-감정평가 및 보상법규-1",
    "related-공인노무사-2023-1교시-51",
    "user-essay-1",
  ];
  const parsed = parseImportedState(
    exportState({ ...state, packTombstones: tombstones }),
  );
  assert.deepEqual(parsed.packTombstones, tombstones.slice(0, 4));
});

test("배치 80 P1: 삭제한 공식 2차 논술·1차 문제는 팩 재적용 때 되살아나지 않는다", () => {
  const question = {
    id: "gichul1-2026-1교시-1",
    subject: "민법",
    stem: "지문",
    choices: ["1", "2", "3", "4", "5"],
    answerIndex: 0,
    explanation: "",
    source: "official",
    createdAt: "2026-12-31T00:00:00Z",
  };
  const essay = {
    id: "gichul2-2026-감정평가 및 보상법규-1",
    subject: "감정평가 및 보상법규",
    title: "제목",
    prompt: "지문",
    source: "official",
    createdAt: "2026-12-31T00:00:00Z",
    rubric: [{
      id: "r1", name: "쟁점", maxScore: 10, axis: "law", keywords: ["쟁점"],
    }],
  };
  const base = seedState("2026-12-31");
  const deleted = {
    ...base,
    questions: base.questions.filter((q) => q.id !== question.id),
    essays: base.essays.filter((e) => e.id !== essay.id),
    packTombstones: b48.addPackTombstone(
      b48.addPackTombstone(undefined, question.id),
      essay.id,
    ),
  };
  const merged = mergeGichulPack(deleted, [question], [essay]);
  assert.equal(merged.addedQuestions, 0);
  assert.equal(merged.addedEssays, 0);
  assert.ok(!merged.state.questions.some((q) => q.id === question.id));
  assert.ok(!merged.state.essays.some((e) => e.id === essay.id));
});

/* P2 동기화 미리보기 -------------------------------------------------- */

test("배치 80 P2: 동기화 다운로드 미리보기가 적용과 같은 병합 모드다", () => {
  const backup = read("src/components/BackupTab.tsx");
  // 조상 없음: 미리보기와 적용 모두 base 기준·삭제 전파 없음.
  assert.match(
    backup,
    /const preview = ancestor\s*\? mergeSyncDownload\(base, remote, ancestor\)\s*: mergeSyncDownload\(base, remote, base, \{ propagateDeletions: false \}\);/,
  );
  assert.match(
    backup,
    /mergeSyncDownload\(latest, remote, base, \{ propagateDeletions: false \}\)/,
  );
});

/* P2 스냅샷 6개+ ------------------------------------------------------- */

test("배치 80 P2: 유효 슬롯 6개 이상은 corrupt가 아니라 상한으로 자른다", () => {
  const six = b72.parseSnapshotSlotsStrict(
    JSON.stringify(["s1", "s2", "s3", "s4", "s5", "s6"].map(slot)),
  );
  assert.equal(six.status, "ok");
  assert.deepEqual(six.slots.map((s) => s.id), ["s1", "s2", "s3", "s4", "s5"]);

  const many = b72.parseSnapshotSlotsStrict(
    JSON.stringify(Array.from({ length: 20 }, (_, i) => slot(`s${i}`))),
  );
  assert.equal(many.status, "ok");
  assert.equal(many.slots.length, b72.MAX_SNAPSHOTS);

  // 상한 뒤쪽에 깨진 항목이 있어도 손상으로 판정한다(검증은 전 항목).
  const brokenTail = b72.parseSnapshotSlotsStrict(
    JSON.stringify([...["s1", "s2", "s3", "s4", "s5", "s6"].map(slot), { id: "x" }]),
  );
  assert.equal(brokenTail.status, "corrupt");
  assert.equal(brokenTail.slots.length, b72.MAX_SNAPSHOTS);
});

/* P2 논술 삭제 고아 정리 ----------------------------------------------- */

test("배치 80 P2: 컴퓨터 작성 초안 제거와 삭제 표시가 동작한다", () => {
  const map = {
    a: { essayId: "a", text: "답안", savedAt: "2026-12-31T00:00:00Z" },
    b: { essayId: "b", text: "다른 답안", savedAt: "2026-12-31T00:00:00Z" },
  };
  assert.deepEqual(Object.keys(draft.removeEssayDraft(map, "a")), ["b"]);
  assert.equal(draft.removeEssayDraft(map, "없는문항"), map);
  assert.deepEqual(Object.keys(map), ["a", "b"]); // 원본 불변

  draft.markEssayDraftDiscarded("gichul2-삭제문항");
  assert.equal(draft.isEssayDraftDiscarded("gichul2-삭제문항"), true);
  draft.clearEssayDraftDiscarded("gichul2-삭제문항");
  assert.equal(draft.isEssayDraftDiscarded("gichul2-삭제문항"), false);
});

test("배치 80 P2: 논술 삭제가 초안·자필 Blob까지 지우고 늦은 저장을 막는다", () => {
  const essayTab = read("src/components/EssayTab.tsx");
  assert.match(essayTab, /markEssayDraftDiscarded\(deletedId\)/);
  assert.match(essayTab, /removeEssayDraft\(/);
  assert.match(essayTab, /removeHandwrittenDraft\(/);
  assert.match(essayTab, /deleteHandwrittenFiles\(deletedId\)/);
  // 답안 기록은 남긴다는 기존 약속은 유지한다.
  assert.doesNotMatch(essayTab, /answers: s\.answers\.filter/);

  const panel = read("src/components/HandwrittenPanel.tsx");
  // 언마운트 초안 저장과 늦게 끝난 Blob 저장이 삭제 문항을 되살리지 않는다.
  assert.match(panel, /if \(isEssayDraftDiscarded\(essayId\)\) return;/);
  assert.match(panel, /gen !== fileGenRef\.current \|\| isEssayDraftDiscarded\(essayId\)/);
  assert.match(panel, /clearEssayDraftDiscarded\(essayId\)/);
});

/* P2 AI 실패 경로 토큰 -------------------------------------------------- */

test("배치 80 P2: AI 전부 실패해도 시도한 유료 토큰을 오류에 실어 던진다", async () => {
  const aiCall = await import("../src/lib/aiCall.ts");
  const savedEnv = { ...process.env };
  const savedFetch = globalThis.fetch;
  try {
    for (const key of [
      "LOCAL_AI_BASE_URL", "LOCAL_AI_MODEL", "OPENAI_API_KEY",
    ]) delete process.env[key];
    process.env.GEMINI_API_KEY = "test-key";
    process.env.ANTHROPIC_API_KEY = "test-key";
    // 두 제공자 모두 빈 응답(토큰은 과금됨)으로 실패하는 상황.
    globalThis.fetch = async (url) => {
      if (String(url).includes("generativelanguage")) {
        return Response.json({
          candidates: [{ content: { parts: [{ text: "" }] } }],
          usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 5 },
        });
      }
      return Response.json({
        content: [{ type: "text", text: "  " }],
        usage: { input_tokens: 200, output_tokens: 7 },
      });
    };
    await assert.rejects(
      aiCall.callAi("프롬프트", false),
      (e) => {
        assert.ok(e instanceof aiCall.AiCallError);
        assert.equal(e.attemptedTokensIn, 300);
        assert.equal(e.attemptedTokensOut, 12);
        assert.equal(e.paidAttempted, true);
        return true;
      },
    );
  } finally {
    globalThis.fetch = savedFetch;
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) delete process.env[key];
    }
    Object.assign(process.env, savedEnv);
  }
});

test("배치 80 P2: 채점·튜터 라우트가 실패 경로에서도 토큰을 기록한다", () => {
  for (const route of ["src/app/api/grade/route.ts", "src/app/api/tutor/route.ts"]) {
    const src = read(route);
    assert.match(src, /e instanceof AiCallError/, route);
    assert.match(
      src,
      /serverAiRecordTokens\(e\.attemptedTokensIn \+ e\.attemptedTokensOut\)/,
      route,
    );
    assert.match(src, /if \(!e\.paidAttempted\) serverAiRefundCall\(\);/, route);
  }
});

/* P2 작성 폼 maxLength -------------------------------------------------- */

test("배치 80 P2: 작성 폼 maxLength가 정규화 상한과 일치한다", () => {
  const expectations = [
    // [파일, 정규식, 정규화 상한 근거]
    ["src/components/QuizTab.tsx", /id="quiz-form-stem" rows=\{3\} maxLength=\{10000\}/],
    ["src/components/QuizTab.tsx", /quiz-form-choice-\$\{i\}`\}\s+maxLength=\{2000\}/],
    ["src/components/QuizTab.tsx", /id="quiz-form-explanation" rows=\{2\} maxLength=\{10000\}/],
    ["src/components/QuizTab.tsx", /단원<input maxLength=\{50\}/],
    ["src/components/CardsTab.tsx", /id="card-form-front" rows=\{2\} maxLength=\{5000\}/],
    ["src/components/CardsTab.tsx", /id="card-form-back" rows=\{2\} maxLength=\{10000\}/],
    ["src/components/CardsTab.tsx", /card-edit-front-\$\{c\.id\}`\} rows=\{2\} maxLength=\{5000\}/],
    ["src/components/CardsTab.tsx", /card-edit-back-\$\{c\.id\}`\} rows=\{2\} maxLength=\{10000\}/],
    ["src/components/LawTab.tsx", /id="law-form-name" maxLength=\{200\}/],
    ["src/components/LawTab.tsx", /id="law-form-article" maxLength=\{200\}/],
    ["src/components/LawTab.tsx", /id="law-form-body" rows=\{4\} maxLength=\{50000\}/],
    ["src/components/LawTab.tsx", /id="law-form-source"[^>]*maxLength=\{500\}/],
    ["src/components/EssayTab.tsx", /id="essay-form-title" maxLength=\{500\}/],
    ["src/components/EssayTab.tsx", /id="essay-form-prompt" rows=\{3\} maxLength=\{20000\}/],
    ["src/components/EssayTab.tsx", /id="essay-form-model" rows=\{4\} maxLength=\{50000\}/],
    ["src/components/EssayTab.tsx", /rubric-name-\$\{i\}`\}\s+maxLength=\{100\}/],
    ["src/components/EssayTab.tsx", /rubric-basis-\$\{i\}`\}\s+maxLength=\{500\}/],
    ["src/components/EssayTab.tsx", /id="essay-model-draft" rows=\{6\} maxLength=\{50000\}/],
    ["src/components/EssayTab.tsx", /rows=\{12\}\s+maxLength=\{100000\}/],
    ["src/components/TodayExtras.tsx", /maxLength=\{2000\}/],
    ["src/components/StatsTab.tsx", /maxLength=\{50\} placeholder="TOEIC 등"/],
    ["src/components/StatsTab.tsx", /메모 <input style=\{\{ width: 160 \}\} maxLength=\{200\}/],
    ["src/components/HandwrittenPanel.tsx", /id="hw-memo-text"\s+rows=\{2\}\s+maxLength=\{1000\}/],
    ["src/components/HandwrittenPanel.tsx", /rows=\{10\}\s+maxLength=\{100000\}/],
    ["src/components/EssayMock.tsx", /rows=\{14\}\s+maxLength=\{100000\}/],
  ];
  for (const [file, pattern] of expectations) {
    assert.match(read(file), pattern, `${file} ${pattern}`);
  }
  // 키워드 입력은 쉼표 구분이라 50개×100자+쉼표 49자 상한이다.
  assert.match(read("src/components/EssayTab.tsx"), /rubric-keywords-\$\{i\}`\}\s+maxLength=\{5049\}/);
});

/* UI ------------------------------------------------------------------- */

test("배치 80 UI: 1차 표 스크롤 래퍼·모바일 단서·열 축소(표 전용)", () => {
  const quiz = read("src/components/QuizTab.tsx");
  assert.equal(quiz.match(/quiz-table-scroll/g).length, 2);
  assert.equal(quiz.match(/table-scroll-hint/g).length, 2);
  assert.match(quiz, /aria-label="과목별 정답률 표"/);
  assert.match(quiz, /aria-label="단원별 정답률 표"/);

  const css = read("src/app/globals.css");
  const batch80 = css.slice(css.indexOf("배치 80 UI"));
  assert.match(batch80, /\.quiz-table-scroll\{overflow-x:auto/);
  assert.match(batch80, /\.quiz-stats-table th,\.quiz-stats-table td\{white-space:nowrap\}/);
  assert.match(batch80, /@media \(max-width:720px\)\{[^}]*\.table-scroll-hint\{display:block/);
  assert.match(batch80, /\.quiz-stats-table th,\.quiz-stats-table td\{padding:6px 8px\}/);
  // 모바일 독·히어로 규칙은 동결: 배치 80 구간에서 건드리지 않는다.
  assert.doesNotMatch(batch80, /nav\.tabs|study-hero|mobile-dock|\.dock/);
});

test("배치 80 UI: PC 입력 폭 캡·문단 measure·미션 체크박스 히트 40px", () => {
  const css = read("src/app/globals.css");
  const batch80 = css.slice(css.indexOf("배치 80 UI"));
  assert.match(batch80, /@media \(min-width:1180px\)/);
  assert.match(batch80, /main input\[type="text"\][\s\S]*?max-width:560px/);
  assert.match(batch80, /main textarea\{max-width:860px\}/);
  assert.match(batch80, /\.card>p,\.tab-section>p,\.markdown p\{max-width:80ch\}/);
  assert.match(batch80, /\.mission-check\{[\s\S]*?width:40px;height:40px/);

  const missions = read("src/components/DailyMissions.tsx");
  assert.match(missions, /<label className="mission-check">/);
});

/* CSP 보고 수집 --------------------------------------------------------- */

test("배치 80 CSP: 보고에서 지시어만 뽑고 주소·본문은 읽지 않는다", () => {
  // 구 report-uri 형식
  assert.deepEqual(
    csp.parseCspReportDirectives({
      "csp-report": {
        "effective-directive": "script-src",
        "violated-directive": "script-src 'self'",
        "document-uri": "https://example.invalid/private?x=1",
        "blocked-uri": "https://tracker.invalid/a.js",
      },
    }),
    ["script-src"],
  );
  // Reporting API 형식
  assert.deepEqual(
    csp.parseCspReportDirectives([
      { type: "csp-violation", body: { effectiveDirective: "img-src", blockedURL: "data:..." } },
      { type: "csp-violation", body: { effectiveDirective: "connect-src" } },
      { type: "deprecation", body: { effectiveDirective: "script-src" } },
    ]),
    ["img-src", "connect-src"],
  );
  // 허용 목록 밖·깨진 입력은 버린다(로그 오염 방지).
  assert.deepEqual(csp.parseCspReportDirectives({ "csp-report": { "effective-directive": "evil-src" } }), []);
  assert.deepEqual(csp.parseCspReportDirectives(null), []);
  assert.deepEqual(csp.parseCspReportDirectives("문자열"), []);
  assert.deepEqual(csp.parseCspReportDirectives([{ type: "csp-violation", body: null }]), []);
});

test("배치 80 CSP: 집계는 건수만 쌓고 로그는 분당 1회로 제한한다", () => {
  const agg = csp.createCspReportAggregator(60_000);
  const first = agg.add(["script-src", "script-src"], 1_000);
  assert.equal(first.shouldLog, true);
  assert.deepEqual(first.aggregate, { total: 2, counts: { "script-src": 2 } });
  const second = agg.add(["img-src"], 2_000);
  assert.equal(second.shouldLog, false);
  assert.equal(second.aggregate.total, 3);
  const third = agg.add(["img-src"], 61_000);
  assert.equal(third.shouldLog, true);
  assert.deepEqual(third.aggregate.counts, { "script-src": 2, "img-src": 2 });
});

test("배치 80 CSP: 엔드포인트는 본문·주소를 저장하지 않고 204로 답한다", () => {
  const route = read("src/app/api/csp-report/route.ts");
  assert.match(route, /export async function POST/);
  assert.match(route, /MAX_CSP_REPORT_BYTES/);
  assert.match(route, /status: 204/);
  assert.match(route, /csp-report-aggregate/);
  // 주소·UA·IP를 읽는 코드가 없어야 한다.
  assert.doesNotMatch(route, /blocked|document-uri|user-agent|x-forwarded-for|referer/i);
  const lib = read("src/lib/cspReport.ts");
  assert.doesNotMatch(lib, /blockedURL|documentURL|originalPolicy/);
});
