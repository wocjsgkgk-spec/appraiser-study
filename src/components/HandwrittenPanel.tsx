"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  appendStrokePoint,
  clampPageInput,
  DEFAULT_STROKE_COLOR,
  extractPdfText,
  formatBytes,
  MAX_ANSWER_FILE_BYTES,
  MAX_ANSWER_IMAGES,
  MAX_PAGE_STROKES,
  MAX_STROKE_POINTS_TOTAL,
  memosOnPage,
  pointToPercent,
  sortPageMemos,
  STROKE_WIDTHS,
  strokeLimitMessage,
  strokeOutlinePath,
  strokePointCount,
  strokePointsToPx,
  strokesOnPage,
  validateAnswerFiles,
  type AnswerFileKind,
} from "@/lib/handwriting";
import {
  clearEssayDraftDiscarded,
  draftSavedLabel,
  HANDWRITTEN_DRAFT_KEY,
  isEssayDraftDiscarded,
  parseHandwrittenDraftMap,
  removeHandwrittenDraft,
  upsertHandwrittenDraft,
  type HandwrittenDraft,
} from "@/lib/draft";
import type {
  AnnotationKind,
  HandwrittenFileMeta,
  PageMemo,
  PageStroke,
  StrokePoint,
} from "@/lib/types";
import { ANNOTATION_LABEL, uid } from "./shared";
import PdfCanvas from "./PdfCanvas";
import {
  deleteHandwrittenFiles,
  listHandwrittenEntries,
  loadHandwrittenFiles,
  saveHandwrittenFiles,
} from "@/lib/idbStore";
import {
  decideHandwrittenAccept,
  HANDWRITTEN_BUDGET_BYTES,
  planHandwrittenPrune,
  sha256Hex,
} from "@/lib/batch73";
import { extractPdfTextWithPdfJs } from "@/lib/pdfDoc";
import { draftWriteDecision } from "@/lib/batch74";

export interface HandwrittenGradePayload {
  text: string;
  file: HandwrittenFileMeta;
  pageMemos: PageMemo[];
  /** 펜 첨삭 획 (배치 65). 없으면 빈 배열 */
  pageStrokes: PageStroke[];
}

export interface MemoEditing {
  recordId: string;
  memos: PageMemo[];
  /** 펜 첨삭 획 (배치 65). 구버전 기록은 없음 */
  strokes?: PageStroke[];
  fileName?: string;
  /** graded: 방금 채점한 기록(미리보기 유지) / loaded: 과거 기록 불러오기 */
  source: "graded" | "loaded";
}

interface SessionFile {
  kind: AnswerFileKind;
  urls: string[]; // PDF 1개 또는 이미지 장별
  name: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  pageCount?: number; // PDF 쪽수 추정 / 이미지 장수
  hash?: string;
}

type ExtractState = "idle" | "extracting" | "found" | "none" | "error";
/** 첨삭 도구 모드. 기본 끄기(스크롤·확대 보호), 메모/펜 중 하나만 켠다 */
type AnnotateMode = "off" | "memo" | "pen";

/** perfect-freehand getStroke 타입만 가져온다(런타임은 동적 import). */
type GetStrokeFn = typeof import("perfect-freehand").getStroke;

function readDraft(essayId: string): HandwrittenDraft | null {
  if (typeof window === "undefined") return null;
  try {
    return parseHandwrittenDraftMap(localStorage.getItem(HANDWRITTEN_DRAFT_KEY))[essayId] ?? null;
  } catch {
    return null;
  }
}

export default function HandwrittenPanel({
  essayId,
  grading,
  editing,
  onGrade,
  onSaveMemos,
  onCancelEditing,
}: {
  essayId: string;
  grading: boolean;
  editing: MemoEditing | null;
  onGrade: (payload: HandwrittenGradePayload) => void;
  onSaveMemos: (recordId: string, memos: PageMemo[], strokes: PageStroke[]) => void;
  onCancelEditing: () => void;
}) {
  // 배치 65: 전사·메모·펜 획을 문항별 초안으로 보관해 탭 이동·새로고침에도 잇는다.
  // 파일 본문은 보관하지 않으므로 파일은 다시 올려야 하고, 파일명이 다르면 경고한다.
  const [initialDraft] = useState(() => readDraft(essayId));
  const [file, setFile] = useState<SessionFile | null>(null);
  const [draftFileName, setDraftFileName] = useState<string | undefined>(
    initialDraft?.fileName,
  );
  const [draftFileHash, setDraftFileHash] = useState<string | undefined>(
    initialDraft?.fileHash,
  );
  const [originalError, setOriginalError] = useState("");
  const [page, setPage] = useState(1);
  const [memos, setMemos] = useState<PageMemo[]>(initialDraft?.memos ?? []);
  const [strokes, setStrokes] = useState<PageStroke[]>(initialDraft?.strokes ?? []);
  const [mode, setMode] = useState<AnnotateMode>("off");
  const [penWidth, setPenWidth] = useState<number>(STROKE_WIDTHS[0]);
  const [currentPoints, setCurrentPoints] = useState<StrokePoint[]>([]);
  const [strokeNote, setStrokeNote] = useState("");
  const [pending, setPending] = useState<{ page: number; x: number; y: number } | null>(null);
  const [pendingKind, setPendingKind] = useState<AnnotationKind>("suggestion");
  const [pendingText, setPendingText] = useState("");
  const [selectedMemoId, setSelectedMemoId] = useState<string | null>(null);
  const [transcript, setTranscript] = useState(initialDraft?.transcript ?? "");
  const [extractState, setExtractState] = useState<ExtractState>("idle");
  const [message, setMessage] = useState(
    initialDraft
      ? `보관된 자필 초안을 불러왔습니다(전사·메모 ${initialDraft.memos.length}개·펜 획 ${initialDraft.strokes.length}개). 원본이 이 기기에 보관돼 있으면 자동으로 다시 열리고, 없으면 ${initialDraft.fileName ? `같은 파일(${initialDraft.fileName})을` : "자필 파일을"} 다시 올리면 메모·획 위치를 페이지 위에서 확인할 수 있습니다.`
      : "",
  );
  const [savedNote, setSavedNote] = useState("");
  const [storedOriginal, setStoredOriginal] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState(initialDraft?.savedAt ?? "");
  // 배치 78: 자필 초안 다중 탭 가드
  const draftBaseSavedAtRef = useRef(initialDraft?.savedAt ?? "");
  const [draftConflict, setDraftConflict] = useState<HandwrittenDraft | null>(null);
  const [draftError, setDraftError] = useState("");
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [getStrokeFn, setGetStrokeFn] = useState<GetStrokeFn | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const urlsRef = useRef<string[]>([]);
  // 배치 48: 파일 교체 세대. 늦게 끝난 이전 파일 추출 결과를 버린다.
  const fileGenRef = useRef(0);
  const [seenEditingId, setSeenEditingId] = useState<string | null>(null);
  const currentPointsRef = useRef<StrokePoint[]>([]);
  const drawingPointerRef = useRef<number | null>(null);
  const capWarnedRef = useRef(false);
  // 채점 완료 뒤에는 초안을 다시 만들지 않는다(기록에 이미 저장됨).
  // 새 파일을 올리거나 초기화하면 초안 보관을 재개한다.
  const suppressDraftRef = useRef(false);
  const editingRef = useRef(editing);
  const draftDirtyRef = useRef(false);
  const skipFirstDraftSaveRef = useRef(true);
  const mountedRef = useRef(true);
  const latestDraftRef = useRef<HandwrittenDraft>({
    essayId,
    transcript,
    memos,
    strokes,
    fileName: draftFileName,
    fileHash: draftFileHash,
    savedAt: draftSavedAt,
  });

  // 세션 미리보기 URL은 화면을 떠날 때 해제한다. 파일 본문은 저장하지 않는다.
  useEffect(() => {
    const urls = urlsRef;
    return () => urls.current.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  // 배치 72: 보관된 자필 원본이 있으면 자동으로 다시 연다.
  // 세대 가드로 늦은 복원이 새 업로드를 덮지 않게 한다.
  useEffect(() => {
    // 배치 80: 문항이 (다시) 존재해 패널이 열렸으면 삭제 표시를 푼다.
    clearEssayDraftDiscarded(essayId);
    let cancelled = false;
    const genAtMount = fileGenRef.current;
    void loadHandwrittenFiles(essayId).then((stored) => {
      if (cancelled || !stored || fileGenRef.current !== genAtMount) return;
      const files = stored.files.map(
        (f) => new File([f.blob], f.name, { type: f.type }),
      );
      void acceptFiles(files, { restored: true }).then(() => {
        if (!cancelled) {
          setMessage((prev) =>
            prev
              ? prev
              : `이 기기에 보관된 자필 원본(${stored.displayName})을 다시 열었습니다.`,
          );
        }
      });
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [essayId]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // 방금 채점한 기록을 편집 중이면 초안 보관을 멈춘다(채점 기록과 중복 방지).
  useEffect(() => {
    if (editing?.source === "graded") suppressDraftRef.current = true;
  }, [editing]);

  function saveDraftNow(force = false) {
    // 배치 80: 삭제된 문항은 언마운트 저장으로 초안을 되살리지 않는다.
    if (isEssayDraftDiscarded(essayId)) return;
    if (suppressDraftRef.current || editingRef.current) return;
    const draft = { ...latestDraftRef.current, savedAt: new Date().toISOString() };
    try {
      const storedMap = parseHandwrittenDraftMap(localStorage.getItem(HANDWRITTEN_DRAFT_KEY));
      const stored = storedMap[essayId];
      // 배치 78: 다른 탭이 더 최근에 쓴 자필 초안은 덮지 않는다.
      if (!force && stored && draftWriteDecision({
        baseSavedAt: draftBaseSavedAtRef.current,
        storedSavedAt: stored.savedAt,
        storedContent: JSON.stringify({ ...stored, savedAt: "" }),
        nextContent: JSON.stringify({ ...draft, savedAt: "" }),
      }) === "conflict") {
        if (mountedRef.current) setDraftConflict(stored);
        return;
      }
      const map = upsertHandwrittenDraft(storedMap, draft);
      localStorage.setItem(HANDWRITTEN_DRAFT_KEY, JSON.stringify(map));
      draftBaseSavedAtRef.current = draft.savedAt;
      if (mountedRef.current) setDraftConflict(null);
      draftDirtyRef.current = false;
      if (mountedRef.current) {
        setDraftSavedAt(
          draft.transcript.trim() || draft.memos.length > 0 || draft.strokes.length > 0
            ? draft.savedAt
            : "",
        );
        setDraftError("");
      }
    } catch {
      if (mountedRef.current) {
        setDraftError(
          "자필 초안 보관에 실패했습니다(브라우저 공간 부족 등). 전사·메모를 복사해 따로 보관하세요.",
        );
      }
    }
  }
  const saveDraftNowRef = useRef(saveDraftNow);

  // 최신 초안·편집 상태를 ref에 맞춰 둔다(디바운스·언마운트 저장용).
  useEffect(() => {
    editingRef.current = editing;
    latestDraftRef.current = {
      essayId,
      transcript,
      memos,
      strokes,
      fileName: file?.name ?? draftFileName,
      fileHash: file?.hash ?? draftFileHash,
      savedAt: draftSavedAt,
    };
    saveDraftNowRef.current = saveDraftNow;
  });

  // 초안 보관: 입력마다 전체를 쓰지 않게 400ms 모아 저장한다.
  useEffect(() => {
    if (skipFirstDraftSaveRef.current) {
      skipFirstDraftSaveRef.current = false;
      return;
    }
    if (editing || suppressDraftRef.current) return;
    draftDirtyRef.current = true;
    const timer = setTimeout(() => saveDraftNowRef.current(), 400);
    return () => clearTimeout(timer);
  }, [transcript, memos, strokes, file, draftFileName, draftFileHash, editing]);

  // 탭 이동으로 패널이 사라질 때 모아 둔 초안을 즉시 저장한다.
  useEffect(
    () => () => {
      if (draftDirtyRef.current) saveDraftNowRef.current();
    },
    [],
  );

  // perfect-freehand는 2차 탭에서 펜을 쓰거나 획을 보여줄 때만 동적으로 불러온다.
  useEffect(() => {
    if (getStrokeFn || (mode !== "pen" && strokes.length === 0)) return;
    let cancelled = false;
    import("perfect-freehand")
      .then((mod) => {
        if (!cancelled) setGetStrokeFn(() => mod.getStroke);
      })
      .catch(() => {
        // 불러오지 못하면 아래 폴리라인 폴백으로 획을 계속 보여준다.
      });
    return () => {
      cancelled = true;
    };
  }, [mode, strokes.length, getStrokeFn]);

  // 스테이지 실측 크기: % 좌표를 px로 바꿔 getStroke에 넘기기 위해 잰다.
  // % viewBox + preserveAspectRatio="none"은 가로세로 비율이 달라 획이 왜곡된다.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !file) return;
    const measure = () =>
      setStageSize({ width: stage.clientWidth, height: stage.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [file, page]);

  // 과거 기록의 메모·획을 불러오면 미리보기를 비우고, 방금 채점한 기록이면 유지한다.
  // (effect 대신 렌더 중 상태 조정 패턴)
  if (editing && editing.recordId !== seenEditingId) {
    setSeenEditingId(editing.recordId);
    if (editing.source === "loaded") {
      setMemos(editing.memos);
      setStrokes(editing.strokes ?? []);
      setFile(null); // 미리보기 URL은 다음 업로드·화면 종료 때 해제된다.
      setDraftFileName(editing.fileName);
      setPage(1);
      setPending(null);
      setSelectedMemoId(null);
      setMode("off");
      setMessage(
        "저장된 첨삭 메모·펜 획을 불러왔습니다. 이 기기에 보관된 원본이 있으면 자동으로 다시 열리고, 없으면 같은 파일을 다시 올리면 메모·획 위치를 페이지 위에서 확인할 수 있습니다.",
      );
    }
  }

  const sortedMemos = useMemo(() => sortPageMemos(memos), [memos]);
  const memoNumber = useMemo(
    () => new Map(sortedMemos.map((m, i) => [m.id, i + 1])),
    [sortedMemos],
  );
  const pageMemos = memosOnPage(memos, page);
  const pageStrokes = strokesOnPage(strokes, page);
  const knownPages = file?.pageCount ?? 0;

  // 쪽수를 알게 되면 현재 쪽을 그 범위 안으로 끌어온다(없는 쪽 오귀속 방지).
  if (knownPages > 0 && page > knownPages) {
    setPage(knownPages);
  }

  async function acceptFiles(list: FileList | File[], opts?: { restored?: boolean }) {
    const files = [...list];
    const check = validateAnswerFiles(
      files.map((f) => ({ name: f.name, type: f.type, size: f.size })),
    );
    if (!check.ok) {
      setMessage(check.error);
      return;
    }
    const gen = ++fileGenRef.current;
    const first = files[0];
    // 배치 73: 파일 내용 해시로 동일성을 판정한다(이름보다 우선).
    // 여러 장이면 각 해시를 이어 붙여 다시 해싱한다.
    let actualHash = "";
    try {
      const parts: string[] = [];
      for (const f of files) parts.push(await sha256Hex(await f.arrayBuffer()));
      actualHash = parts.length === 1 ? parts[0] : await sha256Hex(new TextEncoder().encode(parts.join(":")).buffer as ArrayBuffer);
    } catch { actualHash = ""; }
    if (gen !== fileGenRef.current) return;
    const displayName =
      files.length > 1 ? `${first.name} 외 ${files.length - 1}개` : first.name;
    // 배치 65: 파일명 대조. 다른 파일이면 옛 메모·획이 오귀속되지 않게 한다.
    const expectedName = file?.name ?? draftFileName ?? editing?.fileName;
    const expectedHash = file?.hash ?? draftFileHash;
    const decision = decideHandwrittenAccept({
      expectedHash, actualHash: actualHash || undefined,
      expectedName, actualName: displayName,
      restored: opts?.restored, editing: Boolean(editing),
    });
    const hasAnnotations = memos.length > 0 || strokes.length > 0;
    let notice = "";
    if (decision === "reset" && hasAnnotations) {
      setMemos([]);
      setStrokes([]);
      notice = `파일이 달라(${expectedName} → ${displayName}) 이전 첨삭 메모·펜 획을 지웠습니다. 다른 답안에 옛 첨삭이 붙지 않게 하기 위해서입니다. `;
    } else if (decision === "warn-keep" && hasAnnotations) {
      // 배치 73(P0): 자동 복원·편집 중에는 불일치여도 초안을 지우지 않는다.
      notice = opts?.restored
        ? `경고: 보관된 원본(${displayName})이 초안 기준 파일(${expectedName ?? "알 수 없음"})과 다를 수 있어 전사·메모·펜 획을 지우지 않고 유지했습니다. 같은 답안인지 확인하고, 다르면 새 파일을 직접 올려 주세요. `
        : `경고: 올린 파일(${displayName})이 기존 파일(${expectedName ?? "알 수 없음"})과 다를 수 있습니다. 메모·펜 획 위치가 이 파일과 맞지 않을 수 있으니 확인하세요. `;
    }
    // 배치 74: 자동 복원이 도는 동안 입력한 전사를 지우지 않는다.
    // 클로저의 transcript가 아니라 최신 전사 ref로 판정한다.
    const latestTranscript = latestDraftRef.current.transcript;
    const typedDuringAccept = latestTranscript.trim().length > 0 && latestTranscript !== transcript;
    const keepTranscript =
      typedDuringAccept ||
      (decision !== "reset" && Boolean(expectedName || expectedHash) && latestTranscript.trim().length > 0);
    if (!keepTranscript) setTranscript("");
    suppressDraftRef.current = false; // 새 파일부터는 새 작업 초안을 보관한다.
    setDraftFileName(displayName);
    if (actualHash) setDraftFileHash(actualHash);
    urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    const urls = files.map((f) => URL.createObjectURL(f));
    urlsRef.current = urls;
    setFile({
      kind: check.kind,
      urls,
      name: displayName,
      mimeType: first.type || (check.kind === "pdf" ? "application/pdf" : "image/*"),
      sizeBytes: check.totalBytes,
      uploadedAt: new Date().toISOString(),
      pageCount: check.kind === "image" ? files.length : undefined,
      hash: actualHash || undefined,
    });
    setPage(1);
    setPending(null);
    setSelectedMemoId(null);
    setSavedNote("");
    setStrokeNote("");
    setMessage(notice.trim());
    // 배치 72: 자필 원본을 이 기기 IndexedDB에 보관해 새로고침·탭
    // 이동 뒤에도 다시 열 수 있게 한다. 백업·동기화에는 넣지 않는다.
    if (!opts?.restored) {
      void (async () => {
        const ok = await saveHandwrittenFiles(essayId, {
          displayName,
          savedAt: new Date().toISOString(),
          hash: actualHash || undefined,
          files: files.map((f) => ({ name: f.name, type: f.type, blob: f })),
        });
        // 배치 74: 초기화·파일 교체 뒤 늦게 끝난 저장이 원본을
        // 되살리면 세대 검사로 다시 지운다.
        // 배치 80: 문항 삭제 뒤 늦게 끝난 저장도 같은 방식으로 지운다.
        if (gen !== fileGenRef.current || isEssayDraftDiscarded(essayId)) {
          if (ok) await deleteHandwrittenFiles(essayId);
          return;
        }
        setStoredOriginal(ok);
        // 배치 73: 저장 실패를 숨기지 않는다. 새로고침하면 다시 올려야 한다.
        setOriginalError(ok ? "" : "자필 원본을 이 기기에 보관하지 못했습니다(브라우저 공간 부족 등). 새로고침하면 파일을 다시 올려야 하니, 전사·메모를 복사해 따로 보관하세요.");
        if (ok && gen === fileGenRef.current) {
          // 총 용량 예산 초과 시 오래된 원본부터 정리한다(지금 문항 제외).
          const entries = await listHandwrittenEntries();
          for (const id of planHandwrittenPrune(entries, HANDWRITTEN_BUDGET_BYTES, essayId)) {
            await deleteHandwrittenFiles(id);
          }
        }
      })();
    } else {
      setStoredOriginal(true);
    }

    if (check.kind === "image") {
      setExtractState("none");
      setMessage(
        notice +
          (keepTranscript
            ? "같은 파일을 다시 올려 기존 전사 초안을 유지했습니다. 이미지는 텍스트 추출을 하지 않습니다."
            : "이미지는 텍스트 추출을 하지 않습니다. 아래 칸에 답안 내용을 직접 입력해 채점하세요."),
      );
      return;
    }
    setExtractState("extracting");
    try {
      const bytes = new Uint8Array(await first.arrayBuffer());
      if (gen !== fileGenRef.current) return;
      // pdf.js 추출을 먼저 쓰고, 실패하면 기존 경량 추출로 폴백한다.
      const result = await extractPdfTextWithPdfJs(bytes).catch(() => extractPdfText(bytes));
      if (gen !== fileGenRef.current) return;
      setFile((prev) =>
        prev ? { ...prev, pageCount: result.pageCount > 0 ? result.pageCount : prev.pageCount } : prev,
      );
      if (keepTranscript) {
        setExtractState(result.found ? "found" : "none");
        setMessage(
          notice +
            "같은 파일을 다시 올려 기존 전사 초안을 유지했습니다. 추출 결과로 덮어쓰지 않았으니 필요하면 직접 수정하세요.",
        );
      } else if (result.found && latestDraftRef.current.transcript.trim().length > 0) {
        // 배치 74: 추출 중 입력한 전사를 추출 결과로 덮지 않는다.
        setExtractState("found");
        setMessage(notice + "추출이 끝났지만 입력 중인 전사를 유지했습니다. 필요하면 직접 수정하세요.");
      } else if (result.found) {
        setTranscript(result.text);
        setExtractState("found");
        setMessage(notice + "PDF 텍스트 레이어에서 본문을 추출했습니다. 자필 스캔과 섞였거나 순서가 틀릴 수 있으니 채점 전에 확인·수정하세요.");
      } else {
        setExtractState("none");
        setMessage(notice + "텍스트 레이어가 없는 PDF입니다(스캔본 등). 아래 칸에 답안 내용을 직접 입력해 채점하세요.");
      }
    } catch {
      if (gen !== fileGenRef.current) return;
      setExtractState("error");
      setMessage(
        notice +
          (keepTranscript
            ? "PDF 텍스트 추출에 실패했지만 기존 전사 초안은 유지했습니다."
            : "PDF 텍스트 추출에 실패했습니다. 아래 칸에 답안 내용을 직접 입력해 채점하세요."),
      );
    }
  }

  function resetAll() {
    fileGenRef.current += 1;
    urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    urlsRef.current = [];
    setFile(null);
    setDraftFileName(undefined);
    setMemos([]);
    setStrokes([]);
    setCurrentPoints([]);
    currentPointsRef.current = [];
    drawingPointerRef.current = null;
    setMode("off");
    setTranscript("");
    setExtractState("idle");
    setPage(1);
    setPending(null);
    setSelectedMemoId(null);
    setMessage("");
    setSavedNote("");
    setStrokeNote("");
    setSeenEditingId(null);
    suppressDraftRef.current = false;
    draftDirtyRef.current = false;
    setDraftSavedAt("");
    try {
      const map = removeHandwrittenDraft(
        parseHandwrittenDraftMap(localStorage.getItem(HANDWRITTEN_DRAFT_KEY)),
        essayId,
      );
      localStorage.setItem(HANDWRITTEN_DRAFT_KEY, JSON.stringify(map));
    } catch {
      /* 초안 삭제 실패는 화면 초기화를 막지 않는다 */
    }
    void deleteHandwrittenFiles(essayId);
    setStoredOriginal(false);
    onCancelEditing();
  }

  function onStageClick(e: React.MouseEvent<HTMLDivElement>) {
    if (mode !== "memo" || !file || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const { x, y } = pointToPercent(rect, e.clientX, e.clientY);
    setPending({ page, x, y });
    setPendingText("");
    setSelectedMemoId(null);
  }

  function addMemo() {
    if (!pending || !pendingText.trim()) return;
    const memo: PageMemo = {
      id: uid(),
      page: pending.page,
      x: pending.x,
      y: pending.y,
      kind: pendingKind,
      text: pendingText.trim(),
      createdAt: new Date().toISOString(),
    };
    setMemos((prev) => [...prev, memo]);
    setSelectedMemoId(memo.id);
    setPending(null);
    setPendingText("");
    setSavedNote("");
  }

  function removeMemo(id: string) {
    setMemos((prev) => prev.filter((m) => m.id !== id));
    if (selectedMemoId === id) setSelectedMemoId(null);
    setSavedNote("");
  }

  /* ---------------- 펜 첨삭 입력 (Pointer Events) ---------------- */

  function pointerStrokePoint(e: React.PointerEvent): StrokePoint | null {
    if (!stageRef.current) return null;
    const rect = stageRef.current.getBoundingClientRect();
    const { x, y } = pointToPercent(rect, e.clientX, e.clientY);
    // 펜 압력을 그대로 쓰고, 마우스·터치는 브라우저가 주는 값(보통 0.5)을 쓴다.
    return e.pressure > 0 ? [x, y, Math.round(e.pressure * 100) / 100] : [x, y];
  }

  function setCurrent(points: StrokePoint[]) {
    currentPointsRef.current = points;
    setCurrentPoints(points);
  }

  function onPenPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (mode !== "pen" || !file || drawingPointerRef.current !== null) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const limit = strokeLimitMessage(strokes, 1);
    if (limit) {
      setStrokeNote(limit);
      return;
    }
    const point = pointerStrokePoint(e);
    if (!point) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 캡처 실패해도 move/up은 오버레이 위에서 받는다 */
    }
    drawingPointerRef.current = e.pointerId;
    capWarnedRef.current = false;
    setStrokeNote("");
    setCurrent([point]);
  }

  function onPenPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (drawingPointerRef.current !== e.pointerId) return;
    e.preventDefault();
    // 펜의 중간 점(coalesced)을 모아 획이 끊기지 않게 한다.
    const native = e.nativeEvent;
    const events =
      typeof native.getCoalescedEvents === "function" && native.getCoalescedEvents().length > 0
        ? native.getCoalescedEvents()
        : [native];
    let points = currentPointsRef.current;
    for (const ev of events) {
      if (!stageRef.current) break;
      const rect = stageRef.current.getBoundingClientRect();
      const { x, y } = pointToPercent(rect, ev.clientX, ev.clientY);
      const point: StrokePoint =
        ev.pressure > 0 ? [x, y, Math.round(ev.pressure * 100) / 100] : [x, y];
      const next = appendStrokePoint(points, point);
      if (next === points) continue;
      if (strokePointCount(strokes) + next.length > MAX_STROKE_POINTS_TOTAL) {
        if (!capWarnedRef.current) {
          capWarnedRef.current = true;
          setStrokeNote(
            `펜 획 점 상한 ${MAX_STROKE_POINTS_TOTAL.toLocaleString()}개에 닿아 이 획을 여기서 마칩니다. 획을 지우거나 텍스트 메모로 이어서 첨삭하세요.`,
          );
        }
        break;
      }
      points = next;
    }
    if (points !== currentPointsRef.current) setCurrent(points);
  }

  function finishStroke(e: React.PointerEvent<HTMLDivElement>) {
    if (drawingPointerRef.current !== e.pointerId) return;
    drawingPointerRef.current = null;
    let points = currentPointsRef.current;
    const point = pointerStrokePoint(e);
    if (point && strokePointCount(strokes) + points.length < MAX_STROKE_POINTS_TOTAL) {
      points = appendStrokePoint(points, point);
    }
    setCurrent([]);
    if (points.length === 0) return;
    const stroke: PageStroke = {
      id: uid(),
      page,
      color: DEFAULT_STROKE_COLOR,
      width: penWidth,
      points,
    };
    setStrokes((prev) => [...prev, stroke]);
    setSavedNote("");
    if (!capWarnedRef.current) {
      setStrokeNote(
        `펜 획을 추가했습니다. 전체 ${strokes.length + 1}개 · 이 쪽 ${pageStrokes.length + 1}개 (상한 ${MAX_PAGE_STROKES}개).`,
      );
    }
  }

  function undoStroke() {
    if (strokes.length === 0) return;
    const next = strokes.slice(0, -1);
    setStrokes(next);
    setStrokeNote(`마지막 펜 획을 지웠습니다. 전체 ${next.length}개가 남았습니다.`);
    setSavedNote("");
  }

  function removeStroke(id: string) {
    setStrokes((prev) => prev.filter((s) => s.id !== id));
    setStrokeNote("펜 획 1개를 지웠습니다.");
    setSavedNote("");
  }

  function clearPageStrokes() {
    setStrokes((prev) => prev.filter((s) => s.page !== page));
    setStrokeNote(`${page}쪽 펜 획을 모두 지웠습니다.`);
    setSavedNote("");
  }

  function renderStroke(stroke: PageStroke, isCurrent = false) {
    const { width, height } = stageSize;
    if (width <= 0 || height <= 0 || stroke.points.length === 0) return null;
    const pxPoints = strokePointsToPx(stroke.points, width, height);
    const sizePx = Math.max(1.5, (stroke.width / 100) * width);
    if (getStrokeFn) {
      // perfect-freehand 1.2.3 (MIT): 점 목록을 외곽선 폴리곤으로 바꾸고 렌더링은 여기서 한다.
      const outline = getStrokeFn(pxPoints, {
        size: sizePx,
        thinning: 0.5,
        smoothing: 0.5,
        streamline: 0.5,
        simulatePressure: false,
        last: !isCurrent,
      });
      return (
        <path
          key={stroke.id}
          d={strokeOutlinePath(outline)}
          fill={stroke.color}
          stroke="none"
        />
      );
    }
    // 라이브러리를 불러오는 동안(또는 실패 시) 폴리라인으로 대신 보여준다.
    return (
      <polyline
        key={stroke.id}
        points={pxPoints.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ")}
        fill="none"
        stroke={stroke.color}
        strokeWidth={sizePx}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  }

  function submitGrade() {
    if (!file || !transcript.trim() || grading) return;
    onGrade({
      text: transcript,
      file: {
        name: file.name,
        mimeType: file.mimeType,
        sizeBytes: file.sizeBytes,
        kind: file.kind,
        pageCount: file.pageCount,
        uploadedAt: file.uploadedAt,
        textSource: extractState === "found" ? "pdf-text" : "manual",
        hash: file.hash,
      },
      pageMemos: sortedMemos,
      pageStrokes: strokes,
    });
  }

  const listedStrokes = file ? pageStrokes : strokes;

  return (
    <div className="card">
      <h3>자필 답안 업로드 (기본)</h3>
      <p className="muted">
        답안지에 자필로 쓴 뒤 스캔·촬영한 PDF 1개 또는 이미지 최대 {MAX_ANSWER_IMAGES}장
        (장당 1쪽)을 올려 확인하세요. 파일 합계 상한 {formatBytes(MAX_ANSWER_FILE_BYTES)}.
        파일 본문은 이 기기에 문항별 최신 1벌만 보관돼 새로고침 뒤에도
        다시 열립니다. <strong>백업·동기화에는 파일 본문이 포함되지 않으니
        기기를 바꾸면 원본은 따로 옮겨야 합니다.</strong> 전사·메모·펜 획은
        초안으로 보관되고, 내용이 다른 파일을 올리면 옛 첨삭이 오귀속되지
        않게 경고합니다.
      </p>

      <div
        className="hw-drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files.length > 0) void acceptFiles(e.dataTransfer.files);
        }}
      >
        <div className="row">
          <button className="primary" onClick={() => fileInputRef.current?.click()}>
            {file ? "다른 파일 올리기" : "자필 답안 파일 선택"}
          </button>
          <span className="muted">또는 이 영역에 파일을 끌어다 놓으세요. (PDF / 이미지)</span>
          {(file || memos.length > 0 || strokes.length > 0 || transcript) && (
            <button className="ghost" onClick={resetAll}>새 답안으로 초기화</button>
          )}
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf,image/*"
          multiple
          style={{ display: "none" }}
          aria-label="자필 답안 파일"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) void acceptFiles(e.target.files);
            e.target.value = "";
          }}
        />
        {file && (
          <p className="muted" style={{ marginBottom: 0 }}>
            <span className="badge">{file.kind === "pdf" ? "PDF" : "이미지"}</span>{" "}
            {file.name} · {formatBytes(file.sizeBytes)}
            {knownPages > 0 && ` · ${file.kind === "pdf" ? `약 ${knownPages}쪽` : `${knownPages}장`}`}
            {" "}· 이 문항 답안으로 연결됨
          </p>
        )}
        {editing && (
          <p className="muted" style={{ marginBottom: 0 }}>
            첨삭 메모·펜 획 편집 중{editing.fileName ? `: ${editing.fileName}` : ""} — 고친
            뒤 아래 &quot;메모·펜 획을 기록에 저장&quot;을 누르세요.
          </p>
        )}
        {!editing && draftSavedAt && (
          <p className="muted" style={{ marginBottom: 0 }}>
            자필 초안 보관됨 {draftSavedLabel(draftSavedAt)} (전사·메모·펜 획{storedOriginal ? "·원본 파일 이 기기 보관" : ""})
          </p>
        )}
        {originalError && (
          <p className="muted" style={{ marginBottom: 0 }}>
            <span className="badge danger" role="alert">{originalError}</span>
          </p>
        )}
        {draftError && (
          <p className="muted" style={{ marginBottom: 0 }}>
            <span className="badge danger" role="alert">{draftError}</span>
          </p>
        )}
      </div>

      {message && <div className="banner" role="status">{message}</div>}
      {draftConflict && (
        <div className="banner danger" role="alert">
          다른 탭에서 이 문항 자필 초안이 더 최근에 저장됐습니다. 지금 입력은
          아직 덮어쓰지 않았습니다.{" "}
          <button type="button" className="primary" onClick={() => {
            setTranscript(draftConflict.transcript);
            setMemos(draftConflict.memos);
            setStrokes(draftConflict.strokes);
            setDraftFileName(draftConflict.fileName);
            setDraftFileHash(draftConflict.fileHash);
            draftBaseSavedAtRef.current = draftConflict.savedAt;
            setDraftSavedAt(draftConflict.savedAt);
            setDraftConflict(null);
          }}>다른 탭 초안 불러오기</button>{" "}
          <button type="button" className="ghost" onClick={() => saveDraftNow(true)}>
            지금 입력으로 덮기
          </button>
        </div>
      )}

      {file && (
        <>
          <div className="row" style={{ marginTop: 10 }}>
            <button
              className="ghost"
              disabled={page <= 1}
              onClick={() => { setPage((p) => clampPageInput(p - 1, knownPages)); setPending(null); }}
            >
              이전 쪽
            </button>
            <label style={{ margin: 0 }}>
              쪽{" "}
              <input
                type="number"
                min={1}
                max={knownPages > 0 ? knownPages : 999}
                value={page}
                style={{ width: 72, display: "inline-block" }}
                aria-label="현재 쪽"
                onChange={(e) => {
                  setPage(clampPageInput(Number(e.target.value), knownPages));
                  setPending(null);
                }}
              />
              {knownPages > 0 && ` / ${knownPages}`}
            </label>
            <button
              className="ghost"
              disabled={knownPages > 0 && page >= knownPages}
              onClick={() => { setPage((p) => clampPageInput(p + 1, knownPages)); setPending(null); }}
            >
              다음 쪽
            </button>
            <span className="row" role="group" aria-label="첨삭 도구 모드">
              <button
                className={mode === "off" ? "primary" : "ghost"}
                aria-pressed={mode === "off"}
                onClick={() => { setMode("off"); setPending(null); }}
              >
                첨삭 끄기
              </button>
              <button
                className={mode === "memo" ? "primary" : "ghost"}
                aria-pressed={mode === "memo"}
                onClick={() => { setMode("memo"); setPending(null); }}
              >
                메모 모드
              </button>
              <button
                className={mode === "pen" ? "primary" : "ghost"}
                aria-pressed={mode === "pen"}
                onClick={() => { setMode("pen"); setPending(null); setStrokeNote(""); }}
              >
                펜 모드
              </button>
            </span>
          </div>
          <p className="muted">
            {mode === "memo" &&
              "페이지 위를 클릭하면 그 위치(좌표 %)에 첨삭 메모를 붙입니다. PDF 쪽 캔버스 기준 좌표입니다."}
            {mode === "pen" &&
              "페이지 위에 펜·손가락·마우스로 직접 그어 첨삭하세요. 펜 모드에서는 이 영역의 스크롤이 멈추니, 화면을 움직이려면 첨삭 끄기로 바꾸세요. 텍스트 메모도 그대로 쓸 수 있습니다."}
            {mode === "off" &&
              "첨삭하려면 메모 모드나 펜 모드를 켜세요. 끈 상태에서는 PDF 스크롤·확대를 그대로 쓸 수 있습니다."}
          </p>
          {mode === "pen" && (
            <div className="row" role="group" aria-label="펜 설정">
              <span className="muted">
                <span
                  aria-hidden="true"
                  style={{
                    display: "inline-block",
                    width: 12,
                    height: 12,
                    borderRadius: 999,
                    background: DEFAULT_STROKE_COLOR,
                    verticalAlign: "-1px",
                    marginRight: 4,
                  }}
                />
                빨간 펜
              </span>
              <button
                className={penWidth === STROKE_WIDTHS[0] ? "primary" : "ghost"}
                aria-pressed={penWidth === STROKE_WIDTHS[0]}
                onClick={() => setPenWidth(STROKE_WIDTHS[0])}
              >
                얇게
              </button>
              <button
                className={penWidth === STROKE_WIDTHS[1] ? "primary" : "ghost"}
                aria-pressed={penWidth === STROKE_WIDTHS[1]}
                onClick={() => setPenWidth(STROKE_WIDTHS[1])}
              >
                굵게
              </button>
              <button className="ghost" onClick={undoStroke} disabled={strokes.length === 0}>
                마지막 획 실행취소
              </button>
              <button className="ghost" onClick={clearPageStrokes} disabled={pageStrokes.length === 0}>
                이 쪽 획 모두 삭제
              </button>
            </div>
          )}
          <p className="muted" aria-live="polite">
            {strokeNote ||
              `펜 획 전체 ${strokes.length}개 · 이 쪽 ${pageStrokes.length}개 (상한 ${MAX_PAGE_STROKES}개, 점 ${strokePointCount(strokes).toLocaleString()}/${MAX_STROKE_POINTS_TOTAL.toLocaleString()}개)`}
          </p>

          <div
            ref={stageRef}
            className={`hw-stage${mode === "memo" ? " hw-stage-memo" : ""}${mode === "pen" ? " hw-stage-pen" : ""}`}
            onClick={onStageClick}
          >
            {file.kind === "pdf" ? (
              <PdfCanvas key={page} url={file.urls[0]} page={page} />
            ) : (
              // 세션 object URL 미리보기라 next/image 최적화 대상이 아니다.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                className="hw-image"
                alt={`자필 답안 ${page}쪽`}
                src={file.urls[Math.min(page, file.urls.length) - 1]}
              />
            )}
            {(pageStrokes.length > 0 || currentPoints.length > 0) && stageSize.width > 0 && (
              <svg
                className="hw-strokes"
                viewBox={`0 0 ${stageSize.width} ${stageSize.height}`}
                aria-hidden="true"
                focusable="false"
              >
                {pageStrokes.map((s) => renderStroke(s))}
                {currentPoints.length > 0 &&
                  renderStroke(
                    {
                      id: "current-stroke",
                      page,
                      color: DEFAULT_STROKE_COLOR,
                      width: penWidth,
                      points: currentPoints,
                    },
                    true,
                  )}
              </svg>
            )}
            {mode === "memo" && <div className="hw-overlay" aria-hidden="true" />}
            {mode === "pen" && (
              <div
                className="hw-pen-overlay"
                aria-label={`${page}쪽 펜 첨삭 영역. 펜·손가락·마우스로 그어 첨삭하세요.`}
                onPointerDown={onPenPointerDown}
                onPointerMove={onPenPointerMove}
                onPointerUp={finishStroke}
                onPointerCancel={finishStroke}
              />
            )}
            {pageMemos.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`hw-marker${m.id === selectedMemoId ? " hw-marker-active" : ""}`}
                style={{ left: `${m.x}%`, top: `${m.y}%` }}
                aria-label={`첨삭 메모 ${memoNumber.get(m.id)}: ${m.text}`}
                title={m.text}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedMemoId(m.id);
                  setPending(null);
                }}
              >
                {memoNumber.get(m.id)}
              </button>
            ))}
            {pending && pending.page === page && (
              <span
                className="hw-marker hw-marker-pending"
                style={{ left: `${pending.x}%`, top: `${pending.y}%` }}
                aria-hidden="true"
              >
                +
              </span>
            )}
          </div>

          {pending && (
            <div className="card">
              <h3>{pending.page}쪽 첨삭 메모 추가 (x {pending.x}%, y {pending.y}%)</h3>
              <label htmlFor="hw-memo-kind">종류</label>
              <select
                id="hw-memo-kind"
                value={pendingKind}
                onChange={(e) => setPendingKind(e.target.value as AnnotationKind)}
              >
                {Object.entries(ANNOTATION_LABEL).map(([kind, label]) => (
                  <option key={kind} value={kind}>{label}</option>
                ))}
              </select>
              <label htmlFor="hw-memo-text">메모</label>
              <textarea
                id="hw-memo-text"
                rows={2}
                maxLength={1000}
                value={pendingText}
                aria-label="첨삭 메모 내용"
                placeholder="예: 이 문단에서 근거 조문 인용이 빠졌다"
                onChange={(e) => setPendingText(e.target.value)}
              />
              <div className="row" style={{ marginTop: 8 }}>
                <button className="primary" onClick={addMemo} disabled={!pendingText.trim()}>
                  메모 추가
                </button>
                <button className="ghost" onClick={() => setPending(null)}>취소</button>
              </div>
            </div>
          )}
        </>
      )}

      {strokes.length > 0 && (
        <details>
          <summary>
            펜 첨삭 획 {strokes.length}개{file ? ` (이 쪽 ${pageStrokes.length}개)` : ""}
          </summary>
          {!file && (
            <p className="muted">
              파일 본문은 저장되지 않아 지금은 획을 페이지 위에 표시할 수 없습니다.
              같은 파일을 다시 올리면 획이 원문 위에 다시 나타납니다.
            </p>
          )}
          <div className="row">
            <button className="ghost" onClick={undoStroke}>마지막 획 실행취소</button>
            {file && (
              <button className="ghost" onClick={clearPageStrokes} disabled={pageStrokes.length === 0}>
                이 쪽 획 모두 삭제
              </button>
            )}
          </div>
          <ol className="hw-memo-list">
            {listedStrokes.map((s, i) => (
              <li key={s.id}>
                <span className="hw-memo-item">
                  <span className="badge">{s.page}쪽</span>{" "}
                  <span className="muted">
                    펜 획 {i + 1} · 점 {s.points.length}개 ·{" "}
                    {s.width >= STROKE_WIDTHS[1] ? "굵게" : "얇게"}
                  </span>
                </span>
                <button
                  className="ghost"
                  onClick={() => removeStroke(s.id)}
                  aria-label={`${s.page}쪽 펜 획 ${i + 1} 삭제`}
                >
                  삭제
                </button>
              </li>
            ))}
          </ol>
          {file && pageStrokes.length === 0 && (
            <p className="muted">이 쪽에는 펜 획이 없습니다. 다른 쪽 획은 해당 쪽에서 볼 수 있습니다.</p>
          )}
        </details>
      )}

      {sortedMemos.length > 0 && (
        <>
          <h3>페이지 첨삭 메모 {sortedMemos.length}개</h3>
          <ol className="hw-memo-list">
            {sortedMemos.map((m) => (
              <li key={m.id} className={m.id === selectedMemoId ? "hw-memo-active" : undefined}>
                <button
                  type="button"
                  className="hw-memo-item"
                  aria-pressed={m.id === selectedMemoId}
                  onClick={() => {
                    setPage(clampPageInput(m.page, knownPages));
                    setSelectedMemoId(m.id);
                    setPending(null);
                  }}
                >
                  <span className="badge">{memoNumber.get(m.id)}</span>{" "}
                  <span className="badge">{m.page}쪽</span>{" "}
                  <strong>{ANNOTATION_LABEL[m.kind] ?? m.kind}</strong>{" "}
                  <span className="muted">(x {m.x}%, y {m.y}%)</span>
                  <div>{m.text}</div>
                </button>
                <button className="ghost" onClick={() => removeMemo(m.id)} aria-label={`메모 ${memoNumber.get(m.id)} 삭제`}>
                  삭제
                </button>
              </li>
            ))}
          </ol>
        </>
      )}

      {editing && (
        <div className="row" style={{ marginTop: 8 }}>
          <button
            className="primary"
            onClick={() => {
              onSaveMemos(editing.recordId, sortedMemos, strokes);
              setSavedNote("첨삭 메모·펜 획을 답안 기록에 저장했습니다.");
            }}
          >
            메모·펜 획을 기록에 저장
          </button>
          <button className="ghost" onClick={() => { setSeenEditingId(null); onCancelEditing(); }}>
            메모 편집 종료
          </button>
          {savedNote && <span className="muted" role="status">{savedNote}</span>}
        </div>
      )}

      <h3>채점용 텍스트</h3>
      <p className="muted">
        {extractState === "extracting" && "PDF 텍스트 레이어를 추출하는 중입니다..."}
        {extractState === "found" && "PDF에서 추출한 텍스트입니다. 확인·수정 후 채점하세요. 문단은 빈 줄로 구분하면 첨삭이 문단 단위로 붙습니다."}
        {extractState === "none" && "추출할 텍스트 레이어가 없어 수동 입력으로 이어집니다. 자필 답안을 보며 핵심 문장을 입력하세요. 문단은 빈 줄로 구분하세요."}
        {extractState === "error" && "추출에 실패해 수동 입력으로 이어집니다. 자필 답안을 보며 핵심 문장을 입력하세요."}
        {extractState === "idle" && "파일을 올리면 PDF 텍스트 레이어 추출을 시도하고, 없으면 여기에 직접 입력해 채점합니다. 입력한 전사는 초안으로 보관됩니다."}
      </p>
      <textarea
        rows={10}
        maxLength={100000}
        aria-label="자필 답안 채점용 텍스트"
        value={transcript}
        onChange={(e) => setTranscript(e.target.value)}
        placeholder={"Ⅰ. 서론\n..."}
      />
      <p className="muted">공백 제외 {transcript.replace(/\s/g, "").length}자</p>
      <button
        className="primary"
        onClick={submitGrade}
        disabled={grading || !file || !transcript.trim()}
      >
        {grading ? "채점 중..." : "자필 답안 채점하기"}
      </button>
      {!file && transcript.trim() && (
        <p className="muted">채점하려면 자필 파일을 먼저 올려 주세요. 파일 없이 텍스트만 채점하려면 컴퓨터 작성 모드를 쓰세요.</p>
      )}
    </div>
  );
}
