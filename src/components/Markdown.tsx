"use client";
// marked 토큰 기반 안전 마크다운 표시 (HTML 주입 없음)
import { markdownBlocks } from "@/lib/markdown";
export default function Markdown({ text }: { text: string }) {
  const blocks = markdownBlocks(text);
  if (!blocks.length) return null;
  return <div className="markdown">{blocks.map((b,i)=>{
    if (b.kind==="heading") return <h4 key={i}>{b.text}</h4>;
    if (b.kind==="list") return <ul key={i}>{b.items?.map((it,j)=><li key={j}>{it}</li>)}</ul>;
    if (b.kind==="quote") return <blockquote key={i}>{b.text}</blockquote>;
    if (b.kind==="code") return <pre key={i}>{b.text}</pre>;
    if (b.kind==="table") return (
      <div key={i} className="table-scroll"><table>
        <thead><tr>{b.header?.map((h,j)=><th key={j}>{h}</th>)}</tr></thead>
        <tbody>{b.rows?.map((r,j)=><tr key={j}>{r.map((c,k)=><td key={k}>{c}</td>)}</tr>)}</tbody>
      </table></div>
    );
    return <p key={i}>{b.text}</p>;
  })}</div>;
}
