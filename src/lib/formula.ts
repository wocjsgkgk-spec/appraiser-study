// KaTeX 0.19.1 (MIT) — 출처 docs/NOTICE.md
import katex from "katex";

/** 내부 산식 문자열을 KaTeX용 TeX로 바꾼다. 내부 생성 문자열만 넣는다. */
export function formulaToTex(formula: string): string {
  return formula
    .replace(/㎡/g, "\\mathrm{m}^2")
    .replace(/원/g, "\\text{원}")
    .replace(/×/g, "\\times")
    .replace(/÷/g, "\\div")
    .replace(/%/g, "\\%");
}

/** 산식을 수식 HTML로 렌더링한다. 실패하면 빈 문자열을 돌려 원문 표시로 폴백한다. */
export function renderFormula(formula: string): string {
  try {
    return katex.renderToString(formulaToTex(formula), { throwOnError: true, trust: false, strict: "ignore" });
  } catch {
    return "";
  }
}
