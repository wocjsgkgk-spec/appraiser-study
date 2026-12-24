import assert from "node:assert/strict";
import test from "node:test";
import { connectionStatus } from "../src/lib/status.ts";
import {
  hasSyncConflict,
  normalizeSupabaseUrl,
  parseSyncRow,
  validateSyncPayload,
} from "../src/lib/sync.ts";
import { formatLawDate, isValidLawId, parseLawArticles, parseLawSearch } from "../src/lib/law.ts";
import { buildJarvisSummary, summaryToJson, summaryToMarkdown } from "../src/lib/summary.ts";
import { exportState, parseImportedState } from "../src/lib/store.ts";
import { seedState } from "../src/lib/seed.ts";

test("연결 상태: 존재 여부만 반환하고 값은 절대 포함하지 않음", () => {
  const env = {
    APP_PASSWORD: "secret-pw",
    GEMINI_API_KEY: "  ",
    ANTHROPIC_API_KEY: "sk-ant-secret",
    LAW_API_OC: "oc-secret",
    SUPABASE_URL: "https://example.supabase.co",
  };
  const status = connectionStatus(env);
  const serialized = JSON.stringify(status);
  for (const secret of ["secret-pw", "sk-ant-secret", "oc-secret", "example.supabase.co"]) {
    assert.ok(!serialized.includes(secret), `값이 새면 안 됨: ${secret}`);
  }
  assert.equal(status.gateEnabled, true);
  assert.equal(status.aiProvider, "anthropic"); // 공백 키는 미설정, 우선순위 적용
  assert.equal(status.lawConfigured, true);
  assert.equal(status.syncConfigured, false); // 서비스롤 키 없음
  assert.equal(status.items.find((i) => i.key === "GEMINI_API_KEY").configured, false);
  assert.equal(connectionStatus({}).aiProvider, null); // 규칙 기반 폴백
  assert.equal(
    connectionStatus({ SUPABASE_URL: "x", SUPABASE_SERVICE_ROLE_KEY: "y" }).syncConfigured,
    true,
  );
});

test("동기화 페이로드 검증: 정상·형식 오류·충돌 판정·URL 정규화", () => {
  const state = seedState("2026-12-17");
  const ok = validateSyncPayload({ state: JSON.parse(exportState(state)), baseUpdatedAt: "2026-12-17T00:00:00Z" });
  assert.equal(ok.ok, true);
  assert.equal(ok.upload.state.questions.length, state.questions.length);
  assert.equal(ok.upload.force, false);
  assert.equal(validateSyncPayload(null).ok, false);
  assert.equal(validateSyncPayload({}).ok, false);
  assert.equal(validateSyncPayload({ state: { questions: [] } }).ok, false);
  // 깨진 baseUpdatedAt은 null로
  assert.equal(validateSyncPayload({ state: JSON.parse(exportState(state)), baseUpdatedAt: "x" }).upload.baseUpdatedAt, null);

  assert.equal(hasSyncConflict("2026-12-17T01:00:00Z", "2026-12-17T00:00:00Z"), true);
  assert.equal(hasSyncConflict("2026-12-17T00:00:00Z", "2026-12-17T00:00:00.000Z"), false);
  assert.equal(hasSyncConflict(null, "2026-12-17T00:00:00Z"), false);
  assert.equal(hasSyncConflict("2026-12-17T01:00:00Z", null), true); // 배치 48: 기준 시각 없으면 충돌

  assert.equal(normalizeSupabaseUrl("https://x.supabase.co/"), "https://x.supabase.co");
  assert.equal(normalizeSupabaseUrl("javascript:alert(1)"), null);
  assert.equal(normalizeSupabaseUrl(""), null);
  assert.equal(normalizeSupabaseUrl(undefined), null);

  assert.equal(parseSyncRow([]), null);
  const row = parseSyncRow([{ state: JSON.parse(exportState(state)), updated_at: "2026-12-17T00:00:00Z" }]);
  assert.equal(row.updatedAt, "2026-12-17T00:00:00Z");
  assert.throws(() => parseSyncRow([{ state: { nope: 1 }, updated_at: "x" }]));
});

test("법령 조문 파싱: 항·호 중첩, 장 제목 제외, 가지번호, 날짜 변환", () => {
  const data = {
    법령: {
      기본정보: { 법령명_한글: "감정평가 및 감정평가사에 관한 법률", 공포일자: "20240101", 시행일자: "20240701" },
      조문: {
        조문단위: [
          { 조문번호: "0", 조문여부: "전문", 조문내용: "제1장 총칙" },
          {
            조문번호: "2", 조문가지번호: "0", 조문여부: "조문", 조문제목: "정의",
            조문내용: "제2조(정의) 이 법에서 사용하는 용어의 뜻은 다음과 같다.",
            항: [
              { 항번호: "1", 항내용: "① 첫째 항이다.", 호: [{ 호번호: "1", 호내용: "1. 첫째 호" }] },
              { 항번호: "2", 항내용: "② 둘째 항이다." },
            ],
          },
          { 조문번호: "2", 조문가지번호: "2", 조문여부: "조문", 조문제목: "특례", 조문내용: "제2조의2(특례) 본문이다." },
          { 조문여부: "조문", 조문내용: "제5조 본문만 있는 조문" },
          { 조문여부: "조문", 조문내용: "" },
          "깨진 행",
        ],
      },
    },
  };
  const articles = parseLawArticles(data);
  assert.equal(articles.length, 3);
  assert.equal(articles[0].article, "제2조(정의)");
  assert.equal(articles[0].lawName, "감정평가 및 감정평가사에 관한 법률");
  assert.equal(articles[0].promulgatedAt, "2024-01-01");
  assert.equal(articles[0].effectiveAt, "2024-07-01");
  assert.match(articles[0].body, /① 첫째 항이다\./);
  assert.match(articles[0].body, /1\. 첫째 호/);
  assert.equal(articles[1].article, "제2조의2(특례)");
  assert.equal(articles[2].article, "제5조");
  assert.deepEqual(parseLawArticles(null), []);
  assert.deepEqual(parseLawArticles({}), []);
  // 단일 조문단위 객체 형태도 처리
  assert.equal(parseLawArticles({ 법령: { 조문: { 조문단위: { 조문번호: "1", 조문내용: "제1조(목적) 본문" } } } }).length, 1);

  assert.equal(formatLawDate("20240101"), "2024-01-01");
  assert.equal(formatLawDate("2024-01-01"), "2024-01-01");
  assert.equal(formatLawDate(""), "");
  assert.equal(isValidLawId("123456"), true);
  assert.equal(isValidLawId("../etc"), false);
  assert.equal(isValidLawId(""), false);
  // 상세링크가 절대 URL이면 도메인을 중복으로 붙이지 않음
  const hits = parseLawSearch({ LawSearch: { law: [{ 법령명한글: "x법", 법령ID: "1", 법령상세링크: "https://www.law.go.kr/DRF/lawService.do?ID=1" }] } });
  assert.equal(hits[0].sourceUrl, "https://www.law.go.kr/DRF/lawService.do?ID=1");
});

test("자비스 요약: 큐·과락위험·카드·최근 점수, 읽기 전용 표시", () => {
  const state = seedState("2026-12-17");
  state.attempts = [
    { id: "a1", questionId: "q", subject: "회계학", selected: 0, correct: false, at: "2026-12-17T09:00:00" },
    { id: "a2", questionId: "q", subject: "회계학", selected: 0, correct: false, at: "2026-12-17T09:05:00" },
    { id: "a3", questionId: "q", subject: "민법", selected: 0, correct: true, at: "2026-12-17T09:10:00" },
  ];
  state.completions = { "2026-12-17": ["essay-1"] };
  state.mockExams = [{ id: "m1", at: "2026-12-16T10:00:00Z", total: 20, correct: 12, seconds: 600, bySubject: [] }];
  const summary = buildJarvisSummary(state, "2026-12-17", "2026-12-17T12:00:00Z");
  assert.equal(summary.readOnly, true);
  assert.equal(summary.todayQueue.done, 1);
  assert.ok(summary.todayQueue.percent > 0);
  assert.deepEqual(summary.failRiskSubjects.map((r) => r.subject), ["회계학"]);
  assert.equal(summary.recentFirstMocks[0].correct, 12);
  const md = summaryToMarkdown(summary);
  assert.match(md, /읽기 전용 요약/);
  assert.match(md, /과락 위험 과목/);
  assert.match(md, /회계학/);
  const json = JSON.parse(summaryToJson(summary));
  assert.equal(json.schema, "appraiser-study-summary/v1");
  assert.equal(json.readOnly, true);
});

test("가져오기 정규화: 깨진 모의·연습 기록이 숫자로 정리됨", () => {
  const state = seedState("2026-12-17");
  const raw = JSON.parse(exportState(state));
  raw.mockExams = [{ id: "m1", at: "2026-12-16", total: "x", correct: null, seconds: -5, bySubject: [{ subject: "민법", total: "3", correct: 2 }, "깨짐"] }, "깨짐"];
  raw.essayMocks = [{ id: "e1", at: "2026-12-16", essayIds: ["a", 3], seconds: "60", limitSeconds: 3600, totalScore: "80", maxScore: 100 }];
  raw.calcAttempts = [{ id: "c1", at: "2026-12-16", kind: "원가법", correctSteps: "2", totalSteps: 3 }];
  raw.clozeAttempts = [{ id: "z1", at: "2026-12-16", statuteId: "s1", correct: "4", total: 5 }];
  const imported = parseImportedState(JSON.stringify(raw));
  assert.equal(imported.mockExams.length, 1);
  assert.equal(imported.mockExams[0].total, 0);
  assert.equal(imported.mockExams[0].seconds, 0);
  assert.equal(imported.mockExams[0].bySubject.length, 1);
  assert.deepEqual(imported.essayMocks[0].essayIds, ["a"]);
  assert.equal(imported.calcAttempts[0].correctSteps, 0);
  assert.equal(imported.calcAttempts[0].firstWrongStep, -1);
  assert.equal(imported.clozeAttempts[0].correct, 0);
});
