// 답안 개정 비교: kpdecker/jsdiff 9.0.0 (BSD-3-Clause) diffWords 사용. 출처 docs/NOTICE.md
import { diffWords } from "diff";

export interface RevisionPart {
  text: string;
  kind: "same" | "added" | "removed";
}

export function revisionParts(previous: string, current: string): RevisionPart[] {
  return diffWords(previous, current).map((part) => ({
    text: part.value,
    kind: part.added ? "added" : part.removed ? "removed" : "same",
  }));
}

export function revisionStats(previous: string, current: string): { addedChars: number; removedChars: number } {
  let addedChars = 0;
  let removedChars = 0;
  for (const part of revisionParts(previous, current)) {
    const n = part.text.replace(/\s/g, "").length;
    if (part.kind === "added") addedChars += n;
    if (part.kind === "removed") removedChars += n;
  }
  return { addedChars, removedChars };
}
