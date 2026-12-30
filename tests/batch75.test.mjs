import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { isAuthed, sessionDays, sessionExpiry, sessionToken } from "../src/lib/auth.ts";
import { emptyAiGuard, kstDayKey, recordAiTokens, reserveAiCall } from "../src/lib/aiGuard.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const env = { APP_PASSWORD: "test-password" };

test("1 세션 토큰 서버 만료: 발급·만료·조작 거부", () => {
  const now = Date.UTC(2026, 11, 30);
  const token = sessionToken(env, now);
  assert.match(token, /^v2\.\d+\.[0-9a-f]{64}$/);
  assert.equal(sessionExpiry(token, env), Math.floor(now / 1000) + 30 * 86400);
  assert.equal(isAuthed(token, env), true);
  // 만료된 토큰(31일 전 발급)은 거부
  const old = sessionToken(env, Date.now() - 31 * 86400_000);
  assert.equal(isAuthed(old, env), false);
  // 구 고정 해시 형식·서명 조작·먼 미래 조작 거부
  assert.equal(isAuthed("a".repeat(64), env), false);
  const far = sessionToken({ ...env, APP_SESSION_DAYS: "90" }, Date.now() + 365 * 86400_000);
  assert.equal(isAuthed(far, env), false);
  assert.equal(sessionDays({ APP_SESSION_DAYS: "7" }), 7);
  assert.equal(sessionDays({ APP_SESSION_DAYS: "999" }), 90);
  assert.equal(sessionDays({ APP_SESSION_DAYS: "x" }), 30);
});

test("2 AI 서버 가드: 일 호출·토큰 한도와 날짜 교체", () => {
  const limits = { dailyCallLimit: 2, monthlyTokenLimit: 100 };
  const t0 = Date.UTC(2026, 11, 30, 1, 0); // KST 10:00
  let s = emptyAiGuard(t0);
  assert.equal(kstDayKey(t0), "2026-12-30");
  let r = reserveAiCall(s, t0, limits); assert.equal(r.ok, true); s = r.state;
  r = reserveAiCall(s, t0, limits); assert.equal(r.ok, true); s = r.state;
  r = reserveAiCall(s, t0, limits); assert.equal(r.ok, false); assert.match(r.reason, /한도/);
  // 다음 날(KST)에는 새로 시작
  r = reserveAiCall(s, t0 + 86400_000, limits); assert.equal(r.ok, true);
  // 토큰 한도
  s = recordAiTokens(emptyAiGuard(t0), t0, 150);
  r = reserveAiCall(s, t0, limits); assert.equal(r.ok, false);
});

test("3 라우트 배선: 가드·출력 상한·보안 헤더·로그아웃", () => {
  const grade = read("src/app/api/grade/route.ts");
  const tutor = read("src/app/api/tutor/route.ts");
  assert.match(grade, /serverAiGuard\(usageLimits\(\)\)/);
  assert.match(tutor, /serverAiGuard\(usageLimits\(\)\)/);
  assert.match(grade, /keywords\.length > 50/);
  const ai = read("src/lib/aiCall.ts");
  assert.equal((ai.match(/AI_MAX_OUTPUT_TOKENS/g) ?? []).length >= 5, true);
  const cfg = read("next.config.mjs");
  assert.match(cfg, /X-Frame-Options/);
  assert.match(cfg, /X-Content-Type-Options/);
  const auth = read("src/app/api/auth/route.ts");
  assert.match(auth, /export async function DELETE/);
  assert.match(auth, /sessionDays\(\)/);
});

test("4 PC 정렬 수정과 계산 입력, 모바일 규칙 유지", () => {
  const css = read("src/app/globals.css");
  assert.match(css, /main\[data-tab="quiz"\] \.tab-section,[\s\S]*?margin-inline:0 auto/);
  assert.match(css, /\.card>p,\.tab-section>p\{max-width:92ch\}/);
  const calc = read("src/components/CalcTab.tsx");
  assert.match(calc, /type="text"\s*\n\s*inputMode="decimal"/);
  const backup = read("src/components/BackupTab.tsx");
  assert.match(backup, /이 기기에서 로그아웃/);
  assert.match(backup, /제공자 콘솔의 예산 상한/);
});
