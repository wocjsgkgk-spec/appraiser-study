// marked 18.4.2 (MIT, https://github.com/markedjs/marked) 토큰만 사용한다.
// HTML 문자열을 만들지 않고 블록 구조로 바꿔 React가 텍스트로 렌더링하므로 XSS가 없다.
import { marked } from "marked";

export interface MdBlock { kind: "heading"|"paragraph"|"list"|"quote"|"code"|"table"; level?: number; text: string; items?: string[]; header?: string[]; rows?: string[][]; }

function inlineText(tokens: unknown): string {
  if (!Array.isArray(tokens)) return "";
  return tokens.map((t) => {
    const tok = t as { text?: string; tokens?: unknown; type?: string };
    if (tok.type === "html") return tok.text ?? ""; // 태그도 문자 그대로 보여준다
    if (tok.tokens) return inlineText(tok.tokens);
    return tok.text ?? "";
  }).join("");
}

export function markdownBlocks(src: string): MdBlock[] {
  if (!src.trim()) return [];
  const tokens = marked.lexer(src.slice(0, 20000));
  const blocks: MdBlock[] = [];
  for (const t of tokens as unknown as Record<string, unknown>[]) {
    if (t.type === "heading") blocks.push({kind:"heading", level: Math.min(6, Number(t.depth)||3), text: inlineText(t.tokens)});
    else if (t.type === "paragraph") blocks.push({kind:"paragraph", text: inlineText(t.tokens)});
    else if (t.type === "list") {
      const items = (t.items as Record<string,unknown>[] ?? []).map((it)=>inlineText(it.tokens) || String(it.text??""));
      blocks.push({kind:"list", text:"", items});
    }
    else if (t.type === "blockquote") blocks.push({kind:"quote", text: inlineText(t.tokens) || String(t.text??"")});
    else if (t.type === "code") blocks.push({kind:"code", text: String(t.text??"")});
    else if (t.type === "table") {
      // 배치 68: marked 표 토큰을 버리면 해설·메모의 표가 화면에서 사라진다.
      const cell = (c: unknown) => inlineText((c as Record<string,unknown>)?.tokens);
      const header = (t.header as unknown[] ?? []).map(cell);
      const rows = (t.rows as unknown[][] ?? []).map((r) => r.map(cell));
      blocks.push({kind:"table", text:"", header, rows});
    }
    else if (t.type === "html") blocks.push({kind:"paragraph", text: String(t.text??"")});
  }
  return blocks.filter(b=>b.text.trim() || (b.items?.length) || (b.header?.length));
}
