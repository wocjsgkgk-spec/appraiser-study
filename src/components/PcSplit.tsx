"use client";

// react-resizable-panels 4.28.2 (MIT, bvaughn/react-resizable-panels,
// 의존성 0, React 19 peer 명시) — 출처·라이선스는 docs/NOTICE.md 배치 71.
// PC(≥1180px)에서만 좌우 분할하고, 모바일은 기존 세로 스택을 그대로 둔다.
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Group, Panel, Separator } from "react-resizable-panels";

function subscribePc(onChange: () => void): () => void {
  const mq = window.matchMedia("(min-width: 1180px)");
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function loadLayout(storageKey: string): Record<string, number> | undefined {
  try {
    const raw = localStorage.getItem(`appraiser-split-v1:${storageKey}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Record<string, number>;
    return typeof parsed.left === "number" && typeof parsed.right === "number"
      ? parsed
      : undefined;
  } catch {
    return undefined;
  }
}

export default function PcSplit({
  storageKey,
  left,
  right,
  leftLabel,
  rightLabel,
}: {
  storageKey: string;
  left: ReactNode;
  right: ReactNode;
  leftLabel: string;
  rightLabel: string;
}) {
  const isPc = useSyncExternalStore(
    subscribePc,
    () => window.matchMedia("(min-width: 1180px)").matches,
    () => false,
  );
  const [layout] = useState(() =>
    typeof window === "undefined" ? undefined : loadLayout(storageKey),
  );

  if (!isPc) {
    return (
      <>
        {left}
        {right}
      </>
    );
  }
  return (
    <Group
      orientation="horizontal"
      className="pc-split"
      defaultLayout={layout}
      onLayoutChanged={(next) => {
        try {
          localStorage.setItem(
            `appraiser-split-v1:${storageKey}`,
            JSON.stringify(next),
          );
        } catch {
          /* 저장 실패해도 분할은 동작한다 */
        }
      }}
    >
      <Panel id="left" defaultSize="58%" minSize="30%" aria-label={leftLabel}>
        <div className="pc-split-pane">{left}</div>
      </Panel>
      <Separator className="pc-split-separator" aria-label="좌우 비율 조절" />
      <Panel id="right" defaultSize="42%" minSize="25%" aria-label={rightLabel}>
        <div className="pc-split-pane">{right}</div>
      </Panel>
    </Group>
  );
}
