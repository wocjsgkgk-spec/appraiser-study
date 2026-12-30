import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// 배치 79 C: globals.css 토큰 캐스케이드 고정 테스트.
// CSS를 직접 파싱해 루트(:root/html) 선택자의 명시도·순서·미디어 조건으로
// 8개 테마 조합의 최종 토큰값을 계산한다. 브라우저 없이 회귀를 잡기 위함이다.
// 조합 정의: 시스템 = data-theme 없음 + OS가 해당 스킴,
//            강제 = data-theme가 해당 스킴 + OS는 반대 스킴(강제가 이기는지 검증).
const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
const stripped = css.replace(/\/\*[\s\S]*?\*\//g, "");

function parseRules(source, media = null, rules = []) {
  let i = 0;
  while (i < source.length) {
    const open = source.indexOf("{", i);
    if (open < 0) break;
    const prelude = source.slice(i, open).trim();
    let depth = 1;
    let j = open + 1;
    while (j < source.length && depth > 0) {
      if (source[j] === "{") depth += 1;
      else if (source[j] === "}") depth -= 1;
      j += 1;
    }
    const body = source.slice(open + 1, j - 1);
    if (prelude.startsWith("@media")) {
      parseRules(body, prelude.slice("@media".length).trim(), rules);
    } else if (!prelude.startsWith("@") && prelude) {
      const decls = [];
      for (const part of body.split(";")) {
        const colon = part.indexOf(":");
        if (colon > 0) decls.push([part.slice(0, colon).trim(), part.slice(colon + 1).trim()]);
      }
      rules.push({ order: rules.length, media, selector: prelude, decls });
    }
    i = j;
  }
  return rules;
}

const rules = parseRules(stripped);

function mediaMatches(media, width, osScheme) {
  if (!media) return true;
  return media.split(",").some((query) => {
    const conditions = [...query.matchAll(/\(([^)]+)\)/g)].map((m) => m[1]);
    const rest = query.replace(/\([^)]+\)/g, "").replace(/\band\b/g, "").trim();
    if (rest) return false; // print 등 비화면 매체는 제외
    return conditions.every((cond) => {
      const [feature, value] = cond.split(":").map((s) => s.trim());
      if (feature === "min-width") return width >= parseFloat(value);
      if (feature === "max-width") return width <= parseFloat(value);
      if (feature === "prefers-color-scheme") return osScheme === value;
      return false; // reduced-motion·forced-colors 등은 토큰 조합에서 끈 상태로 본다
    });
  });
}

const ROOT_SELECTOR =
  /^(:root|html)(\[data-theme="(light|dark)"\]|:not\(\[data-theme="(light|dark)"\]\))?$/;

function rootSpecificity(selector) {
  const m = ROOT_SELECTOR.exec(selector);
  if (!m) return null;
  // :root = 가상클래스(0,1,0), html = 요소(0,0,1),
  // [data-theme]와 :not() 안의 속성 선택자는 각각 (0,1,0)을 더한다.
  const classes = (m[1] === ":root" ? 1 : 0) + (m[2] ? 1 : 0);
  return [0, classes, m[1] === "html" ? 1 : 0];
}

function rootMatches(selector, themeAttr) {
  const m = ROOT_SELECTOR.exec(selector);
  if (!m) return false;
  if (m[3]) return themeAttr === m[3];
  if (m[4]) return themeAttr !== m[4];
  return true;
}

function splitSelectorList(list) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < list.length; i += 1) {
    if (list[i] === "(") depth += 1;
    else if (list[i] === ")") depth -= 1;
    else if (list[i] === "," && depth === 0) {
      parts.push(list.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(list.slice(start));
  return parts.map((s) => s.trim()).filter(Boolean);
}

function finalTokens({ width, osScheme, themeAttr }) {
  const candidates = [];
  for (const rule of rules) {
    if (!mediaMatches(rule.media, width, osScheme)) continue;
    for (const selector of splitSelectorList(rule.selector)) {
      if (!rootMatches(selector, themeAttr)) continue;
      candidates.push({ spec: rootSpecificity(selector), order: rule.order, decls: rule.decls });
    }
  }
  candidates.sort((a, b) => {
    for (let k = 0; k < 3; k += 1) if (a.spec[k] !== b.spec[k]) return a.spec[k] - b.spec[k];
    return a.order - b.order;
  });
  const tokens = {};
  for (const { decls } of candidates) {
    for (const [prop, value] of decls) {
      if (prop.startsWith("--") || prop === "color-scheme") tokens[prop] = value;
    }
  }
  // --border: var(--line) 같은 별칭은 루트에서 해석된다.
  const resolve = (value, seen = new Set()) =>
    value.replace(/var\(\s*(--[a-zA-Z0-9-]+)\s*\)/g, (_, name) => {
      if (seen.has(name) || !(name in tokens)) return `var(${name})`;
      seen.add(name);
      return resolve(tokens[name], seen);
    });
  for (const key of Object.keys(tokens)) tokens[key] = resolve(tokens[key]);
  return tokens;
}

const COMBOS = [];
for (const mode of ["system", "forced"]) {
  for (const scheme of ["light", "dark"]) {
    for (const width of [390, 1440]) {
      COMBOS.push({
        name: `${mode}-${scheme}-${width}`,
        mode,
        scheme,
        width,
        osScheme: mode === "system" ? scheme : scheme === "light" ? "dark" : "light",
        themeAttr: mode === "system" ? null : scheme,
      });
    }
  }
}

// 의도한 최종 팔레트. 시스템/강제가 같은 스킴·폭에서 반드시 일치해야 한다.
const LIGHT_MOBILE = {
  "color-scheme": "light",
  "--bg": "#f6f1e7", "--surface": "#fffdf8", "--surface-muted": "#f3ecdd",
  "--text": "#1a211c", "--muted": "#5f6d63",
  "--line": "#d8cbae", "--line-strong": "#b8a67e",
  "--accent": "#0e6b4f", "--accent-soft": "#dcefe4",
  "--gold": "#8a5f0a", "--gold-soft": "#f7ead0", "--gold-line": "#e3c98a",
  "--info": "#0e6b4f", "--info-soft": "#dcefe4",
  "--good": "#1c6b3c", "--danger": "#b3261e", "--warn": "#8a5a00",
  "--focus-ring": "0 0 0 3px rgba(14,107,79,.32)",
  "--border": "#d8cbae", "--focus": "#8a5f0a",
};
const LIGHT_PC = {
  ...LIGHT_MOBILE,
  "--bg": "#eef0ec", "--surface": "#ffffff", "--surface-muted": "#f2f4f0",
  "--line": "#d3dad0", "--line-strong": "#a9b6a4", "--border": "#d3dad0",
};
const DARK = {
  "color-scheme": "dark",
  "--bg": "#111713", "--surface": "#1b241e", "--surface-muted": "#18211b",
  "--text": "#eef2ea", "--muted": "#9fb0a0",
  "--line": "#314237", "--line-strong": "#46594b",
  "--accent": "#57c79b", "--accent-soft": "#173528",
  "--gold": "#e3b959", "--gold-soft": "#38300f", "--gold-line": "#6f5c22",
  "--info": "#57c79b", "--info-soft": "#173528",
  "--good": "#6fd598", "--danger": "#ff9d94", "--warn": "#f0c169",
  "--focus-ring": "0 0 0 3px rgba(87,199,155,.4)",
  "--border": "#314237", "--focus": "#e3b959",
};

test("배치79 CSS: 8개 테마 조합 최종 토큰값 고정", () => {
  for (const combo of COMBOS) {
    const tokens = finalTokens(combo);
    const expected = combo.scheme === "dark" ? DARK : combo.width >= 1180 ? LIGHT_PC : LIGHT_MOBILE;
    for (const [prop, value] of Object.entries(expected)) {
      assert.equal(tokens[prop], value, `${combo.name} ${prop}`);
    }
  }
});

test("배치79 CSS: 시스템과 강제의 최종 토큰이 스킴·폭별로 일치", () => {
  for (const scheme of ["light", "dark"]) {
    for (const width of [390, 1440]) {
      const system = finalTokens(COMBOS.find((c) => c.name === `system-${scheme}-${width}`));
      const forced = finalTokens(COMBOS.find((c) => c.name === `forced-${scheme}-${width}`));
      assert.deepEqual(forced, system, `${scheme}-${width}`);
    }
  }
});

test("배치79 CSS: 폴백 없는 var() 사용처는 모두 정의된 토큰", () => {
  const defined = new Set();
  for (const rule of rules) {
    for (const [prop] of rule.decls) if (prop.startsWith("--")) defined.add(prop);
  }
  const missing = [];
  for (const m of stripped.matchAll(/var\(\s*(--[a-zA-Z0-9-]+)\s*(\))?/g)) {
    if (m[2] === ")" && !defined.has(m[1])) missing.push(m[1]);
  }
  assert.deepEqual([...new Set(missing)], []);
});

test("배치79 CSS: 주요 터치 대상 최소 높이·폭 40px 규칙 존재", () => {
  // 마지막으로 선언된 값을 기준으로 본다(뒤 규칙이 앞 규칙을 덮는 구조).
  const lastDecl = (selectorText, prop) => {
    let value = null;
    for (const rule of rules) {
      if (rule.media) continue;
      if (!splitSelectorList(rule.selector).includes(selectorText)) continue;
      for (const [p, v] of rule.decls) if (p === prop) value = v;
    }
    return value;
  };
  const px = (v) => (v && v.endsWith("px") ? parseFloat(v) : NaN);
  assert.ok(px(lastDecl(".focus-list .ghost", "min-height")) >= 40, "today 하러가기");
  assert.ok(px(lastDecl(".card li>button.ghost", "min-height")) >= 40, "카드 목록 버튼");
  assert.ok(px(lastDecl(".card p>a", "min-height")) >= 40, "카드 문단 링크(law)");
  assert.ok(px(lastDecl(".card li>a", "min-height")) >= 40, "카드 목록 링크(law)");
  assert.ok(px(lastDecl("details li>a", "min-height")) >= 40, "접이식 목록 링크(law)");
  assert.ok(px(lastDecl(".focus-timer-close", "min-height")) >= 40, "타이머 닫기");
  assert.ok(
    px(lastDecl(".focus-timer.mode-edge .focus-timer-pill", "min-width")) >= 40,
    "타이머 가장자리 탭 폭",
  );
});
