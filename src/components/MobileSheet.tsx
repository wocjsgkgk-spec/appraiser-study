"use client";
// emilkowalski/vaul 1.1.2 (MIT) — 출처 docs/NOTICE.md
import { Drawer } from "vaul";
import type { ReactNode } from "react";

/** 모바일 하단 시트: 검색 결과·첨삭 상세를 아래에서 끌어올려 본다. */
export default function MobileSheet({
  triggerLabel, title, children,
}: { triggerLabel: string; title: string; children: ReactNode }) {
  return (
    <Drawer.Root>
      <Drawer.Trigger asChild>
        <button className="ghost" type="button">{triggerLabel}</button>
      </Drawer.Trigger>
      <Drawer.Portal>
        <Drawer.Overlay className="sheet-overlay" />
        <Drawer.Content className="sheet-content" aria-describedby={undefined}>
          <Drawer.Handle />
          <Drawer.Title className="sheet-title">{title}</Drawer.Title>
          <div className="sheet-body">{children}</div>
          <Drawer.Close asChild>
            <button className="primary" type="button">닫기</button>
          </Drawer.Close>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
