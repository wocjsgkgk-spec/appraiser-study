"use client";

import { splitPopDigits } from "@/lib/batch44";

/**
 * 숫자 팝인(배치 44): 값이 바뀔 때 자리마다 짧게 떠오른다.
 * transitions.dev의 number pop-in 원칙을 앱 CSS로 다시 구현했고,
 * prefers-reduced-motion에서는 전역 규칙으로 애니메이션이 꺼진다.
 * 스크린리더에는 전체 값을 한 번만 읽어 준다.
 */
export default function AnimatedNumber({ value }: { value: string }) {
  return (
    <span className="number-pop" aria-label={value}>
      <span className="sr-only">{value}</span>
      <span aria-hidden="true">
        {splitPopDigits(value).map((part, i) => (
          <span
            key={`${value}-${i}`}
            className={part.digit ? "number-pop-digit" : undefined}
            style={part.digit ? { animationDelay: `${part.delayMs}ms` } : undefined}
          >
            {part.char}
          </span>
        ))}
      </span>
    </span>
  );
}
