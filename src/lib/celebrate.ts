// catdad/canvas-confetti 1.9.4 (ISC) — 출처 docs/NOTICE.md

/** 모션 감소 설정이면 축하 효과를 끈다. */
export function shouldCelebrate(reducedMotion: boolean, hidden: boolean): boolean {
  return !reducedMotion && !hidden;
}

/** 오늘 큐 완료 등 작은 보상 효과. 지연 로딩이라 초기 번들을 무겁게 하지 않는다. */
export async function celebrate(): Promise<void> {
  if (typeof window === "undefined") return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!shouldCelebrate(reduced, document.hidden)) return;
  const confetti = (await import("canvas-confetti")).default;
  confetti({ particleCount: 70, spread: 65, origin: { y: 0.75 }, disableForReducedMotion: true });
}
