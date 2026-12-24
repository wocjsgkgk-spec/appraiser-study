"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { PALETTE_ACTIONS, filterPalette, moveIndex, type PaletteItem } from "@/lib/batch23";
import { searchAll } from "@/lib/search";
import type { AppState } from "@/lib/types";
import { HEADER_ICONS } from "@/lib/batch40";

/** 전역 커맨드 팔레트: Ctrl/⌘+K, 방향키·Enter·Esc, 탭 이동+통합 검색+테마 */
export default function CommandPalette({
  state, go, onTheme, goHit,
}: {
  state: AppState;
  go: (tab: string) => void;
  onTheme: () => void;
  goHit?: (hit: { tab: string; id: string; kind: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
        setQuery("");
        setIndex(0);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (open) { wasOpenRef.current = true; inputRef.current?.focus(); }
    else if (wasOpenRef.current) {
      // 배치 48: 닫으면 열었던 버튼으로 포커스를 되돌린다.
      wasOpenRef.current = false;
      triggerRef.current?.focus();
    }
  }, [open]);

  const items: PaletteItem[] = useMemo(() => {
    const actions = filterPalette(PALETTE_ACTIONS, query);
    const hits = query.trim()
      ? searchAll(state, query, 8).map((h, i) => ({
          id: `hit-${i}-${h.id}`, label: h.title, detail: `${h.kind} · ${h.detail}`, tab: h.tab,
          targetId: h.id, targetKind: h.kind,
        }))
      : [];
    return [...actions, ...hits];
  }, [query, state]);

  if (!open) {
    return (
      <button type="button" ref={triggerRef} className="palette-trigger" onClick={() => setOpen(true)}
        aria-label="커맨드 팔레트 열기 (Ctrl K)">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" focusable="false"><path d={HEADER_ICONS.search} /></svg>
        <span className="header-btn-label">빠른 이동·검색</span><kbd aria-hidden="true">⌘K</kbd>
      </button>
    );
  }
  const pick = (item: PaletteItem | undefined) => {
    if (!item) return;
    setOpen(false);
    if (item.action === "theme") onTheme();
    else if (item.tab && item.targetId && goHit) {
      goHit({ tab: item.tab, id: item.targetId, kind: item.targetKind ?? "" });
    } else if (item.tab) go(item.tab);
  };
  return (
    <div className="palette-backdrop" role="presentation" onClick={() => setOpen(false)}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="커맨드 팔레트"
        onClick={(e) => e.stopPropagation()}>
        <input ref={inputRef} value={query} placeholder="탭, 문제, 조문, 카드 검색 (초성 가능)"
          aria-label="커맨드 팔레트 검색"
          onChange={(e) => { setQuery(e.target.value); setIndex(0); }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
            else if (e.key === "ArrowDown") { e.preventDefault(); setIndex((i) => moveIndex(i, 1, items.length)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setIndex((i) => moveIndex(i, -1, items.length)); }
            else if (e.key === "Enter") pick(items[index]);
          }} />
        <ul className="palette-list" role="listbox" aria-label="결과">
          {items.length === 0 && <li className="muted palette-empty">결과가 없습니다.</li>}
          {items.map((item, i) => (
            <li key={item.id}>
              <button type="button" role="option" aria-selected={i === index}
                className={i === index ? "palette-item active" : "palette-item"}
                onMouseEnter={() => setIndex(i)} onClick={() => pick(item)}>
                <strong>{item.label}</strong>
                <span className="muted">{item.detail}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="muted palette-hint">↑↓ 이동 · Enter 실행 · Esc 닫기</p>
      </div>
    </div>
  );
}
