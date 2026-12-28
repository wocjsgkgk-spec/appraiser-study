"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { PALETTE_ACTIONS, filterPalette, moveIndex, type PaletteItem } from "@/lib/batch23";
import { searchAll } from "@/lib/search";
import type { AppState } from "@/lib/types";
// lucide-react 1.96.0 (ISC, Feather 유래 아이콘 일부 MIT, https://github.com/lucide-icons/lucide) 버전 고정
import { Search } from "lucide-react";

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
  // 배치 63: 검색 디바운스(입력마다 전체 검색 실행 방지).
  const [debouncedQuery, setDebouncedQuery] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setDebouncedQuery(query), 150);
    return () => clearTimeout(id);
  }, [query]);
  const paletteRef = useRef<HTMLDivElement | null>(null);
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
  // 배치 63: 포커스 트랩 + 전역 Esc. Tab이 배경으로 새면 Esc도 안 먹던 결함 수정.
  // focus-trap(MIT)은 이득이 팔레트 하나로 좁아 자체 구현으로 충분하다고 판단했다.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); setOpen(false); return; }
      if (e.key !== "Tab" || !paletteRef.current) return;
      const focusables = paletteRef.current.querySelectorAll<HTMLElement>(
        'button, input, [href], select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open ]);
  useEffect(() => {
    if (open) { wasOpenRef.current = true; inputRef.current?.focus(); }
    else if (wasOpenRef.current) {
      // 배치 48: 닫으면 열었던 버튼으로 포커스를 되돌린다.
      wasOpenRef.current = false;
      triggerRef.current?.focus();
    }
  }, [open]);

  const items: PaletteItem[] = useMemo(() => {
    const actions = filterPalette(PALETTE_ACTIONS, debouncedQuery);
    const hits = debouncedQuery.trim()
      ? searchAll(state, debouncedQuery, 8).map((h, i) => ({
          id: `hit-${i}-${h.id}`, label: h.title, detail: `${h.kind} · ${h.detail}`, tab: h.tab,
          targetId: h.id, targetKind: h.kind,
        }))
      : [];
    return [...actions, ...hits];
  }, [debouncedQuery, state]);

  if (!open) {
    return (
      <button type="button" ref={triggerRef} className="palette-trigger" onClick={() => setOpen(true)}
        aria-label="커맨드 팔레트 열기 (Ctrl K)">
        <Search size={18} strokeWidth={1.8} aria-hidden="true" focusable="false" />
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
      <div ref={paletteRef} className="palette" role="dialog" aria-modal="true" aria-label="커맨드 팔레트"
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
