"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  extractPdfText,
  formatBytes,
  MAX_ANSWER_FILE_BYTES,
  MAX_ANSWER_IMAGES,
  memosOnPage,
  pointToPercent,
  sortPageMemos,
  validateAnswerFiles,
  type AnswerFileKind,
} from "@/lib/handwriting";
import type {
  AnnotationKind,
  HandwrittenFileMeta,
  PageMemo,
} from "@/lib/types";
import { ANNOTATION_LABEL, uid } from "./shared";
import PdfCanvas from "./PdfCanvas";
import { extractPdfTextWithPdfJs } from "@/lib/pdfDoc";

export interface HandwrittenGradePayload {
  text: string;
  file: HandwrittenFileMeta;
  pageMemos: PageMemo[];
}

export interface MemoEditing {
  recordId: string;
  memos: PageMemo[];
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
}

type ExtractState = "idle" | "extracting" | "found" | "none" | "error";

export default function HandwrittenPanel({
  grading,
  editing,
  onGrade,
  onSaveMemos,
  onCancelEditing,
}: {
  grading: boolean;
  editing: MemoEditing | null;
  onGrade: (payload: HandwrittenGradePayload) => void;
  onSaveMemos: (recordId: string, memos: PageMemo[]) => void;
  onCancelEditing: () => void;
}) {
  const [file, setFile] = useState<SessionFile | null>(null);
  const [page, setPage] = useState(1);
  const [memos, setMemos] = useState<PageMemo[]>([]);
  const [memoMode, setMemoMode] = useState(false);
  const [pending, setPending] = useState<{ page: number; x: number; y: number } | null>(null);
  const [pendingKind, setPendingKind] = useState<AnnotationKind>("suggestion");
  const [pendingText, setPendingText] = useState("");
  const [selectedMemoId, setSelectedMemoId] = useState<string | null>(null);
  const [transcript, setTranscript] = useState("");
  const [extractState, setExtractState] = useState<ExtractState>("idle");
  const [message, setMessage] = useState("");
  const [savedNote, setSavedNote] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const urlsRef = useRef<string[]>([]);
  // 배치 48: 파일 교체 세대. 늦게 끝난 이전 파일 추출 결과를 버린다.
  const fileGenRef = useRef(0);
  const [seenEditingId, setSeenEditingId] = useState<string | null>(null);

  // 세션 미리보기 URL은 화면을 떠날 때 해제한다. 파일 본문은 저장하지 않는다.
  useEffect(() => {
    const urls = urlsRef;
    return () => urls.current.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  // 과거 기록의 메모를 불러오면 미리보기를 비우고, 방금 채점한 기록이면 유지한다.
  // (effect 대신 렌더 중 상태 조정 패턴)
  if (editing && editing.recordId !== seenEditingId) {
    setSeenEditingId(editing.recordId);
    if (editing.source === "loaded") {
      setMemos(editing.memos);
      setFile(null); // 미리보기 URL은 다음 업로드·화면 종료 때 해제된다.
      setPage(1);
      setPending(null);
      setSelectedMemoId(null);
      setMessage(
        "저장된 첨삭 메모를 불러왔습니다. 파일 본문은 저장되지 않으므로, 같은 파일을 다시 올리면 메모 위치를 페이지 위에서 확인할 수 있습니다.",
      );
    }
  }

  const sortedMemos = useMemo(() => sortPageMemos(memos), [memos]);
  const memoNumber = useMemo(
    () => new Map(sortedMemos.map((m, i) => [m.id, i + 1])),
    [sortedMemos],
  );
  const pageMemos = memosOnPage(memos, page);
  const knownPages = file?.pageCount ?? 0;

  async function acceptFiles(list: FileList | File[]) {
    const files = [...list];
    const check = validateAnswerFiles(
      files.map((f) => ({ name: f.name, type: f.type, size: f.size })),
    );
    if (!check.ok) {
      setMessage(check.error);
      return;
    }
    const gen = ++fileGenRef.current;
    urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    const urls = files.map((f) => URL.createObjectURL(f));
    urlsRef.current = urls;
    const first = files[0];
    setFile({
      kind: check.kind,
      urls,
      name: files.length > 1 ? `${first.name} 외 ${files.length - 1}개` : first.name,
      mimeType: first.type || (check.kind === "pdf" ? "application/pdf" : "image/*"),
      sizeBytes: check.totalBytes,
      uploadedAt: new Date().toISOString(),
      pageCount: check.kind === "image" ? files.length : undefined,
    });
    setPage(1);
    setPending(null);
    setSelectedMemoId(null);
    setSavedNote("");
    setMessage("");
    // 배치 48: 새 파일로 바꾸면 이전 파일의 전사 텍스트를 비운다.
    // 첨삭 메모는 기록 편집 중(같은 파일 재업로드 확인)일 때만 유지한다.
    setTranscript("");
    if (!editing) setMemos([]);

    if (check.kind === "image") {
      setExtractState("none");
      setMessage("이미지는 텍스트 추출을 하지 않습니다. 아래 칸에 답안 내용을 직접 입력해 채점하세요.");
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
      if (result.found) {
        setTranscript(result.text);
        setExtractState("found");
        setMessage("PDF 텍스트 레이어에서 본문을 추출했습니다. 자필 스캔과 섞였거나 순서가 틀릴 수 있으니 채점 전에 확인·수정하세요.");
      } else {
        setExtractState("none");
        setMessage("텍스트 레이어가 없는 PDF입니다(스캔본 등). 아래 칸에 답안 내용을 직접 입력해 채점하세요.");
      }
    } catch {
      if (gen !== fileGenRef.current) return;
      setExtractState("error");
      setMessage("PDF 텍스트 추출에 실패했습니다. 아래 칸에 답안 내용을 직접 입력해 채점하세요.");
    }
  }

  function resetAll() {
    fileGenRef.current += 1;
    urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    urlsRef.current = [];
    setFile(null);
    setMemos([]);
    setTranscript("");
    setExtractState("idle");
    setPage(1);
    setPending(null);
    setSelectedMemoId(null);
    setMessage("");
    setSavedNote("");
    setSeenEditingId(null);
    onCancelEditing();
  }

  function onStageClick(e: React.MouseEvent<HTMLDivElement>) {
    if (!memoMode || !file || !stageRef.current) return;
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
      },
      pageMemos: sortedMemos,
    });
  }

  return (
    <div className="card">
      <h3>자필 답안 업로드 (기본)</h3>
      <p className="muted">
        답안지에 자필로 쓴 뒤 스캔·촬영한 PDF 1개 또는 이미지 최대 {MAX_ANSWER_IMAGES}장
        (장당 1쪽)을 올려 확인하세요. 파일 합계 상한 {formatBytes(MAX_ANSWER_FILE_BYTES)}.
        파일 본문은 브라우저에 저장되지 않고 이 화면에서만 미리보기로 쓰입니다.
        새로고침하거나 탭을 옮기면 다시 올려야 하며, 저장되는 것은 파일
        메타데이터·페이지 첨삭 메모·채점 텍스트뿐이라 JSON 백업에도 파일 본문은
        포함되지 않습니다.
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
          {(file || memos.length > 0 || transcript) && (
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
            첨삭 메모 편집 중{editing.fileName ? `: ${editing.fileName}` : ""} — 메모를
            고친 뒤 아래 &quot;메모를 기록에 저장&quot;을 누르세요.
          </p>
        )}
      </div>

      {message && <div className="banner" role="status">{message}</div>}

      {file && (
        <>
          <div className="row" style={{ marginTop: 10 }}>
            <button
              className="ghost"
              disabled={page <= 1}
              onClick={() => { setPage((p) => Math.max(1, p - 1)); setPending(null); }}
            >
              이전 쪽
            </button>
            <label style={{ margin: 0 }}>
              쪽{" "}
              <input
                type="number"
                min={1}
                max={999}
                value={page}
                style={{ width: 72, display: "inline-block" }}
                aria-label="현재 쪽"
                onChange={(e) => {
                  const next = Math.min(999, Math.max(1, Math.floor(Number(e.target.value)) || 1));
                  setPage(next);
                  setPending(null);
                }}
              />
              {knownPages > 0 && ` / ${knownPages}`}
            </label>
            <button
              className="ghost"
              disabled={knownPages > 0 && page >= knownPages}
              onClick={() => { setPage((p) => Math.min(999, p + 1)); setPending(null); }}
            >
              다음 쪽
            </button>
            <button
              className={memoMode ? "primary" : "ghost"}
              aria-pressed={memoMode}
              onClick={() => { setMemoMode((v) => !v); setPending(null); }}
            >
              {memoMode ? "첨삭 메모 추가 모드 끄기" : "첨삭 메모 추가 모드 켜기"}
            </button>
          </div>
          <p className="muted">
            {memoMode
              ? "페이지 위를 클릭하면 그 위치(좌표 %)에 첨삭 메모를 붙입니다. PDF 쪽 캔버스 기준 좌표입니다."
              : "메모를 붙이려면 첨삭 메모 추가 모드를 켜세요. 끈 상태에서는 PDF 스크롤·확대를 그대로 쓸 수 있습니다."}
          </p>

          <div
            ref={stageRef}
            className={`hw-stage${memoMode ? " hw-stage-memo" : ""}`}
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
            {memoMode && <div className="hw-overlay" aria-hidden="true" />}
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
                    setPage(m.page);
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
              onSaveMemos(editing.recordId, sortedMemos);
              setSavedNote("첨삭 메모를 답안 기록에 저장했습니다.");
            }}
          >
            메모를 기록에 저장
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
        {extractState === "idle" && "파일을 올리면 PDF 텍스트 레이어 추출을 시도하고, 없으면 여기에 직접 입력해 채점합니다."}
      </p>
      <textarea
        rows={10}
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
