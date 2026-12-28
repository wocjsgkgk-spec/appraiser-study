import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { HEADER_ICONS, contrastRatio, studyStages } from "../src/lib/batch40.ts";

test("오늘 단계 레일: 준비·실행·마무리 상태 전이", () => {
  assert.deepEqual(studyStages(0, 0).map((s) => s.state), ["active", "todo", "todo"]);
  assert.deepEqual(studyStages(0, 6, "암기 카드 복습").map((s) => s.state), ["done", "active", "todo"]);
  assert.match(studyStages(0, 6, "암기 카드 복습")[1].detail, /암기 카드 복습/);
  assert.deepEqual(studyStages(3, 6).map((s) => s.state), ["done", "active", "todo"]);
  assert.deepEqual(studyStages(6, 6).map((s) => s.state), ["done", "done", "active"]);
  assert.deepEqual(studyStages(99, 6).map((s) => s.state), ["done", "done", "active"]);
});

test("대비율: 본문·보조 텍스트가 4.5:1 이상", () => {
  assert.ok(contrastRatio("#1a211c", "#fffdf8") >= 4.5);
  assert.ok(contrastRatio("#5f6d63", "#fffdf8") >= 4.5);
  assert.ok(contrastRatio("#ffffff", "#0e6b4f") >= 4.5);
  assert.ok(contrastRatio("#eef2ea", "#1b241e") >= 4.5);
  assert.equal(contrastRatio("bad", "#ffffff"), 0);
});

test("헤더 아이콘은 lucide SVG이고 이모지 글리프를 쓰지 않는다(배치 63)", () => {
  for (const d of Object.values(HEADER_ICONS)) assert.match(d, /^M/);
  const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(page, /🌙|☀️|▤|▦|◐/);
  assert.match(page, /study-stages/);
  const palette = readFileSync(new URL("../src/components/CommandPalette.tsx", import.meta.url), "utf8");
  assert.match(palette, /from "lucide-react"/);
  assert.match(page, /from "lucide-react"/);
});

test("모션 축소·포커스·모바일 큐 CSS가 있다", () => {
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.match(css, /\.study-stage\.active/);
  assert.match(css, /\.queue-item\{flex-wrap:nowrap/);
});
