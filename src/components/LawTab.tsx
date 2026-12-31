"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { todayKey } from "@/lib/cards";
import {
  clozeToCard,
  gradeCloze,
  makeCloze,
  type ClozeGrade,
} from "@/lib/cloze";
import type { AppState, Statute } from "@/lib/types";
import {
  PUBLIC_SOURCES, mergePublicPack, publicCards,
  publicEssays, publicPackDistribution, publicPackStatus, publicQuestions,
  publicStatutes,
} from "@/lib/publicData";
import { packAudit } from "@/lib/batch42";
import { answerPositionExtremes, thinUnitsBySubject } from "@/lib/batch43";
import { nextStudyUnits, packHealth, statuteLawCounts } from "@/lib/batch45";
import { checkedAtCounts, latestCheckedAt } from "@/lib/batch46";
import { subjectAnswerBias } from "@/lib/batch47";
import { uid, type Updater } from "./shared";
import { loadTabWorkState, saveTabWorkState } from "@/lib/batch72";
import { loadFormDraft } from "@/lib/batch73";
import { useFormDraftSaver } from "./useFormDraft";
import { groupStatutesByLaw, sourceUrlLabel } from "@/lib/batch30";
import { isLawGroupOpen, lawGroupRenderCount, LAW_GROUP_PAGE } from "@/lib/batch59";
import { addPackTombstone, type SearchTarget } from "@/lib/batch48";
import {
  GICHUL_ANSWER_URL, GICHUL_ATTRIBUTION, GICHUL_COVERAGE, GICHUL_QNET_URL, RELATED_COVERAGE,
  gichulCounts, mergeGichulPack, type GichulIndexItem,
} from "@/lib/gichul";
import type { EssayQuestion, Question } from "@/lib/types";
import { allocateRenderBudget, LIST_GLOBAL_CAP } from "@/lib/batch64";
import { fetchJsonWithTimeout, FETCH_TIMEOUTS } from "@/lib/batch77";
import { statuteQuizKeyword } from "@/lib/batch82";

interface LawHit {
  lawName: string;
  lawId: string;
  promulgatedAt: string;
  effectiveAt: string;
  sourceUrl: string;
}

interface LawArticle {
  lawName: string;
  article: string;
  title: string;
  body: string;
  promulgatedAt: string;
  effectiveAt: string;
}

export default function LawTab({
  state,
  update,
  searchTarget,
  onOpenRelatedQuiz,
}: {
  state: AppState;
  update: Updater;
  searchTarget?: SearchTarget | null;
  onOpenRelatedQuiz?: (keyword: string) => void;
}) {
  const [query, setQuery] = useState("감정평가 및 감정평가사에 관한 법률");
  const [hits, setHits] = useState<LawHit[]>([]);
  const [articles, setArticles] = useState<LawArticle[]>([]);
  const [articleHit, setArticleHit] = useState<LawHit | null>(null);
  const [articleFilter, setArticleFilter] = useState("");
  const [message, setMessage] = useState("");
  const formRef = useRef<HTMLDivElement>(null);
  const [clozeId, setClozeId] = useState<string | null>(null);
  const [restoredLaw] = useState(() => loadTabWorkState().law);
  const [statuteFilter, setStatuteFilter] = useState(restoredLaw?.statuteFilter ?? "");
  const [statuteInput, setStatuteInput] = useState(restoredLaw?.statuteFilter ?? "");
  const [globalShown, setGlobalShown] = useState(LIST_GLOBAL_CAP);
  const [packMessage, setPackMessage] = useState("");
  const [packBusy, setPackBusy] = useState(false);
  const [gichulIndex, setGichulIndex] = useState<GichulIndexItem[] | null>(null);
  // 배치 78: 렌더마다 팩 전체를 다시 만들지 않는다.
  const pack = useMemo(() => publicPackStatus(state), [state]);
  const packDist = useMemo(() => publicPackDistribution(), []);
  const audit = useMemo(
    () => packAudit(publicStatutes(), publicCards("2000-01-01"), publicQuestions(), publicEssays()),
    [],
  );
  const [highlightId, setHighlightId] = useState<string | null>(null);
  // 배치 59: 닫힌 법령 그룹은 조문 카드를 렌더링하지 않는다(DOM 축소).
  const [openLawGroups, setOpenLawGroups] = useState<ReadonlySet<string>>(() => new Set(restoredLaw?.openGroups ?? []));
  const [lawGroupShown, setLawGroupShown] = useState<Record<string, number>>({});
  // 배치 64: 검색 디바운스 150ms. 키 입력마다 조문 386개 본문 includes와
  // 전 그룹 렌더를 반복하지 않는다. 필터가 바뀌면 렌더 한도를 리셋한다.
  useEffect(() => {
    const t = setTimeout(() => {
      setStatuteFilter(statuteInput);
      setLawGroupShown({});
      setGlobalShown(LIST_GLOBAL_CAP);
    }, 150);
    return () => clearTimeout(t);
  }, [statuteInput]);
  // 배치 48: 검색 결과에서 오면 그 조문만 남기고 강조·스크롤한다.
  const [seenTargetNonce, setSeenTargetNonce] = useState(0);
  if (searchTarget && searchTarget.tab === "law" && seenTargetNonce !== searchTarget.nonce) {
    setSeenTargetNonce(searchTarget.nonce);
    const st = state.statutes.find((x) => x.id === searchTarget.id);
    if (st) {
      setStatuteInput(st.article);
      setStatuteFilter(st.article);
      setHighlightId(st.id);
    }
  }
  useEffect(() => {
    saveTabWorkState({ law: { statuteFilter, openGroups: [...openLawGroups] } });
  }, [statuteFilter, openLawGroups]);
  useEffect(() => {
    if (!highlightId) return;
    const t = setTimeout(() => {
      document.getElementById(`statute-${highlightId}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 80);
    return () => clearTimeout(t);
  }, [highlightId]);
  const visibleStatutes = state.statutes.filter((st) => {
    const q = statuteFilter.trim();
    return !q || st.lawName.includes(q) || st.article.includes(q) || st.body.includes(q);
  });

  async function applyPublicPack() {
    if (packBusy) return;
    setPackBusy(true);
    setPackMessage("공개 자료 팩과 공식 기출을 내려받는 중입니다…");
    try {
      const [r1, r2, r3] = await Promise.all([
        fetchJsonWithTimeout<{ questions: Question[] }>("/data/gichul1.json", {}, FETCH_TIMEOUTS.packData),
        fetchJsonWithTimeout<{ essays: EssayQuestion[] }>("/data/gichul2.json", {}, FETCH_TIMEOUTS.packData),
        fetchJsonWithTimeout<{ questions: Question[] }>("/data/related1.json", {}, FETCH_TIMEOUTS.packData),
      ]);
      if (!r1.res.ok || !r2.res.ok || !r3.res.ok || !r1.data || !r2.data || !r3.data) throw new Error("gichul fetch failed");
      const d1 = r1.data;
      const d2 = r2.data;
      const d3 = r3.data;
      let msg = "";
      await update((s) => {
        const r = mergePublicPack(s, todayKey());
        const g = mergeGichulPack(r.state, [...d1.questions, ...d3.questions], d2.essays);
        const preservedCount = r.preservedEdits + g.preservedEdits;
        const preserved = preservedCount > 0
          ? ` 직접 고친 팩·기출 항목 ${preservedCount}개는 되돌리지 않고 보존했습니다.`
          : "";
        // 배치 79: 삭제한 팩 항목은 되살리지 않았음을 알린다.
        const tombstoned = r.skippedTombstoned > 0
          ? ` 삭제한 팩 항목 ${r.skippedTombstoned}개는 다시 넣지 않았습니다.`
          : "";
        const total = r.addedStatutes + r.updatedStatutes + r.addedCards +
          r.addedQuestions + r.addedEssays + r.updatedItems +
          g.addedQuestions + g.addedEssays + g.updatedItems;
        msg = total === 0
          ? `공개 자료 팩과 공식 기출이 이미 모두 들어 있습니다. 중복으로 넣지 않았습니다.${preserved}${tombstoned}`
          : `반영했습니다: 조문 추가 ${r.addedStatutes}·원문 교체 ${r.updatedStatutes}, 카드 ${r.addedCards}장, 연습 문제 ${r.addedQuestions}개, 논술 연습 ${r.addedEssays}개, 공식·관련 기출 1차 ${g.addedQuestions}문항·2차 ${g.addedEssays}문항 추가, 기존 항목 갱신 ${r.updatedItems + g.updatedItems}개. 기존 기록은 그대로입니다.${preserved}${tombstoned}`;
        return g.state;
      });
      setPackMessage(msg);
    } catch {
      // 기출 파일을 못 받아도 기존 공개 자료 팩은 반영한다.
      let msg = "";
      await update((s) => {
        const r = mergePublicPack(s, todayKey());
        msg = `공개 자료 팩은 반영했지만 공식 기출 파일을 내려받지 못했습니다. 연결을 확인하고 버튼을 다시 눌러 주세요. (조문 추가 ${r.addedStatutes}, 카드 ${r.addedCards}장, 연습 문제 ${r.addedQuestions}개)`;
        return r.state;
      });
      setPackMessage(msg);
    } finally {
      setPackBusy(false);
    }
  }

  async function loadGichulIndex() {
    if (gichulIndex) return;
    try {
      const { data } = await fetchJsonWithTimeout<{ items: GichulIndexItem[] }>("/data/gichul-index.json", {}, FETCH_TIMEOUTS.packData);
      setGichulIndex(data?.items ?? []);
    } catch {
      setGichulIndex([]);
    }
  }
  const [restoredForm] = useState(() => loadFormDraft("law"));
  const parseLawForm = (fields: Record<string, unknown>) => {
    const s = (k: string, d = "") => (typeof fields[k] === "string" ? (fields[k] as string) : d);
    return {
      lawName: s("lawName"), article: s("article"), body: s("body"),
      promulgatedAt: s("promulgatedAt"), effectiveAt: s("effectiveAt"),
      revisedAt: s("revisedAt"), sourceUrl: s("sourceUrl", "https://www.law.go.kr"),
    };
  };
  const [form, setForm] = useState(() => parseLawForm(restoredForm?.fields ?? {}));
  const { conflictBanner: formConflictBanner, clearDraft: clearFormDraftGuarded } = useFormDraftSaver({
    kind: "law",
    fields: { ...form },
    meaningful: Boolean(form.lawName.trim() || form.article.trim() || form.body.trim()),
    restoredSavedAt: restoredForm?.savedAt ?? "",
    applyStored: (draft) => setForm(parseLawForm(draft.fields)),
  });

  async function search() {
    setMessage("조회 중...");
    try {
      const { res, data } = await fetchJsonWithTimeout<{ hits?: LawHit[]; error?: string }>(`/api/law?query=${encodeURIComponent(query)}`, {}, FETCH_TIMEOUTS.clientApi);
      if (!res.ok) {
        setHits([]);
        setMessage(data?.error ?? "조회 실패");
        return;
      }
      setHits(data?.hits ?? []);
      setMessage(data?.hits?.length ? "" : "검색 결과가 없습니다.");
    } catch {
      setMessage("조회 중 오류가 발생했습니다.");
    }
  }

  async function loadArticles(hit: LawHit) {
    if (!hit.lawId) {
      setMessage("이 검색 결과에는 법령 ID가 없어 조문을 가져올 수 없습니다. 원문 링크에서 확인해 직접 등록하세요.");
      return;
    }
    setMessage(`${hit.lawName} 조문을 가져오는 중...`);
    try {
      const { res, data } = await fetchJsonWithTimeout<{ articles?: LawArticle[]; error?: string }>(`/api/law?lawId=${encodeURIComponent(hit.lawId)}`, {}, FETCH_TIMEOUTS.clientApi);
      if (!res.ok) {
        setArticles([]);
        setArticleHit(null);
        setMessage(data?.error ?? "조문 조회 실패");
        return;
      }
      setArticles(data?.articles ?? []);
      setArticleHit(hit);
      setArticleFilter("");
      setMessage(
        data?.articles?.length
          ? `조문 ${data.articles.length}개를 가져왔습니다. 등록 폼에 채우거나 바로 등록하세요. 등록 전 원문과 대조하는 것이 좋습니다.`
          : "조문을 찾지 못했습니다. 응답 형식이 다를 수 있으니 원문 링크에서 확인해 직접 등록하세요.",
      );
    } catch {
      setMessage("조문 조회 중 오류가 발생했습니다.");
    }
  }

  function fillForm(article: LawArticle) {
    setForm({
      lawName: article.lawName || articleHit?.lawName || "",
      article: article.article,
      body: article.body,
      promulgatedAt: article.promulgatedAt,
      effectiveAt: article.effectiveAt,
      revisedAt: "",
      sourceUrl: articleHit?.sourceUrl ?? "https://www.law.go.kr",
    });
    setMessage("아래 조문 등록 폼에 채웠습니다. 내용을 확인하고 등록하세요.");
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function registerArticle(article: LawArticle) {
    const lawName = article.lawName || articleHit?.lawName || "";
    if (
      state.statutes.some(
        (s) => s.lawName === lawName && s.article === article.article && s.body === article.body,
      )
    ) {
      setMessage("이미 같은 조문이 등록돼 있습니다.");
      return;
    }
    update((s) => ({
      ...s,
      statutes: [
        ...s.statutes,
        {
          id: uid(),
          lawName,
          article: article.article,
          body: article.body,
          promulgatedAt: article.promulgatedAt,
          effectiveAt: article.effectiveAt,
          revisedAt: "",
          sourceUrl: articleHit?.sourceUrl ?? "https://www.law.go.kr",
          checkedAt: todayKey(),
          needsCheck: false,
        },
      ],
    }));
    setMessage(`${lawName} ${article.article} 조문을 등록했습니다.`);
  }

  function addStatute() {
    if (!form.lawName.trim() || !form.article.trim() || !form.body.trim()) return;
    update((s) => ({
      ...s,
      statutes: [
        ...s.statutes,
        {
          id: uid(),
          lawName: form.lawName.trim(),
          article: form.article.trim(),
          body: form.body.trim(),
          promulgatedAt: form.promulgatedAt,
          effectiveAt: form.effectiveAt,
          revisedAt: form.revisedAt,
          sourceUrl: form.sourceUrl.trim(),
          checkedAt: todayKey(),
          needsCheck: false,
        },
      ],
    }));
    clearFormDraftGuarded();
    setForm({ ...form, article: "", body: "" });
  }

  function markChecked(id: string) {
    update((s) => ({
      ...s,
      statutes: s.statutes.map((st) =>
        st.id === id ? { ...st, checkedAt: todayKey(), needsCheck: false } : st,
      ),
    }));
  }

  function toCard(id: string) {
    const st = state.statutes.find((x) => x.id === id);
    if (!st) return;
    if (state.cards.some((c) => c.front === `${st.lawName} ${st.article}의 내용은?`)) {
      setMessage("이미 이 조문의 암기 카드가 있습니다.");
      return;
    }
    update((s) => ({
      ...s,
      cards: [
        ...s.cards,
        {
          id: uid(),
          front: `${st.lawName} ${st.article}의 내용은?`,
          back: st.body,
          kind: "법규 조문",
          intervalDays: 1,
          dueDate: todayKey(),
          reviews: 0,
          createdAt: new Date().toISOString(),
        },
      ],
    }));
    setMessage("암기 카드로 만들었습니다. 암기 카드 탭에서 복습하세요.");
  }

  return (
    <section className="tab-section">
      <h2>법령 조문</h2>
      {formConflictBanner}
      {/* 배치 64: 팩이 모두 들어 있으면 접어 검색창을 첫 화면으로 올린다.
          미완성이면 펼쳐 버튼이 바로 보인다. */}
      <details className="today-group" open={!(pack.complete && gichulCounts(state).questions >= 2520)}>
        <summary>
          <span>공개 자료 팩 (최신 확인 {latestCheckedAt(publicStatutes(), PUBLIC_SOURCES)})</span>
          <span className="muted">
            조문 {pack.statutes}/{pack.statutesTotal} · 카드 {pack.cards}/{pack.cardsTotal} ·
            연습 {pack.questions}/{pack.questionsTotal} · 논술 {pack.essays}/{pack.essaysTotal} ·
            기출 1차 {gichulCounts(state).questions}/2,520 · 2차 {gichulCounts(state).essays}/156
            {pack.complete && gichulCounts(state).questions >= 2520 ? " · 모두 들어 있음" : " · 버튼을 눌러 반영하세요"}
          </span>
        </summary>
      <div className="card card-accent">
        <p className="muted">
          법령 조문 원문, Q-Net 공식 안내, 공공누리 제1유형으로 공개된 공식
          기출을 담았습니다. 학원 교재·해설·모범답안은 복제하지 않습니다.
          {GICHUL_COVERAGE.first}. {GICHUL_COVERAGE.second}. {RELATED_COVERAGE}
          직접 등록·확인한 조문과 복습 기록, 직접 고친 기출 해설은 그대로 남습니다.
        </p>
        <p>
          조문 {pack.statutes}/{pack.statutesTotal}개 · 카드 {pack.cards}/{pack.cardsTotal}장 ·
          연습 문제 {pack.questions}/{pack.questionsTotal}개 · 논술 연습 {pack.essays}/{pack.essaysTotal}개 ·
          공식 기출 1차 {gichulCounts(state).questions}/2,520문항 · 2차 {gichulCounts(state).essays}/156문항 · 관련 자격 기출 {gichulCounts(state).related}/690문항
          {pack.complete && gichulCounts(state).questions >= 2520 ? " · 팩이 모두 들어 있습니다" : ""}
        </p>
        <p className="muted">
          과목 분포 — 연습 문제 민법 {packDist.questionsBySubject["민법"]}·경제 {packDist.questionsBySubject["경제학원론"]}·
          부동산 {packDist.questionsBySubject["부동산학원론"]}·관계법규 {packDist.questionsBySubject["감정평가관계법규"]}·
          회계 {packDist.questionsBySubject["회계학"]}개, 논술 실무 {packDist.essaysBySubject["감정평가실무"]}·
          이론 {packDist.essaysBySubject["감정평가이론"]}·보상법규 {packDist.essaysBySubject["감정평가 및 보상법규"]}개.
          최신 팩 버튼 한 번이면 반영되고 중간 배치는 건너뛰어도 됩니다.
        </p>
        <div className="row">
          <button type="button" className="primary" disabled={packBusy} onClick={() => void applyPublicPack()}>
            공개 자료 팩 가져오기·업데이트
          </button>
        </div>
        {packMessage && <div className="banner" role="status">{packMessage}</div>}
        <details onToggle={(e) => { if ((e.target as HTMLDetailsElement).open) void loadGichulIndex(); }}>
          <summary>공식 기출 범위·원본 색인 (2008~2026)</summary>
          <p className="muted">{GICHUL_ATTRIBUTION}</p>
          <p className="muted">{GICHUL_COVERAGE.remaining}</p>
          <p className="muted">
            원본: <a href={GICHUL_QNET_URL} target="_blank" rel="noreferrer">Q-Net 기출문제 내려받기</a>
            {" · "}
            <a href={GICHUL_ANSWER_URL} target="_blank" rel="noreferrer">Q-Net 최종정답</a>
          </p>
          {gichulIndex === null ? (
            <p className="muted">색인을 불러오는 중입니다…</p>
          ) : gichulIndex.length === 0 ? (
            <p className="muted">색인을 불러오지 못했습니다. 위 Q-Net 링크에서 확인하세요.</p>
          ) : (
            <ul>
              {gichulIndex.map((it) => (
                <li key={`${it.board}-${it.seq}`}>
                  {/* 배치 69: 목록 주소가 아니라 seq로 개별 게시글 주소를 만든다. */}
                  <a href={`https://www.q-net.or.kr/cst003.do?id=cst00302&gSite=L&gId=60&artlSeq=${it.seq}&boardId=Q004&menuType=${it.board === "answer" ? "cst00310" : "cst00309"}`} target="_blank" rel="noreferrer">{it.title}</a>
                  <span className="muted"> · {it.board === "answer" ? "최종정답" : "기출문제"} · Q-Net 등록일 {it.date} · 첨부 {it.files.length ? it.files.join(", ") : "파일명 미확인"}</span>
                </li>
              ))}
            </ul>
          )}
        </details>
        <details>
          <summary>팩 분포 점검 (얇은 단원·정답 위치)</summary>
          <p className="muted">
            연습 문제 정답 위치 1~5번: {audit.answerIndexCounts.join("·")}개
            (보기 순서 섞기가 켜져 있으면 세션마다 섞입니다). 가장 몰린 번호는{" "}
            {answerPositionExtremes(audit.answerIndexCounts).most}번(
            {answerPositionExtremes(audit.answerIndexCounts).mostCount}개), 가장 적은
            번호는 {answerPositionExtremes(audit.answerIndexCounts).least}번(
            {answerPositionExtremes(audit.answerIndexCounts).leastCount}개)이라 새
            문제는 적은 번호 쪽으로 분산합니다. 중복 {audit.duplicates}건 ·
            출처·근거 누락 {audit.missingBasis}건.
          </p>
          <p className="muted">
            조문 확인일별 {checkedAtCounts(publicStatutes())
              .map((r) => `${r.checkedAt} ${r.count}개`)
              .join(" · ")}
            . 팩 건강도 {packHealth(audit).score}점({packHealth(audit).label}) ·
            정답 위치 격차 {packHealth(audit).answerSpread}개 · 조문 법령별{" "}
            {statuteLawCounts(publicStatutes())
              .map((r) => `${r.lawName} ${r.count}개`)
              .join(" · ")}
            .
          </p>
          <p className="muted">
            과목별 정답 편중:{" "}
            {subjectAnswerBias(publicQuestions())
              .map(
                (r) =>
                  `${r.subject} ${r.topPosition}번 ${Math.round(r.topRatio * 100)}%${r.biased ? "(편중)" : ""}`,
              )
              .join(" · ")}
            . 편중 과목의 새 문제는 적은 번호 쪽으로 배치합니다.
          </p>
          {audit.thinUnits.length > 0 ? (
            <p className="muted">
              연습 문제가 1개뿐인 단원 {audit.thinUnits.length}곳(다음 수집
              우선순위):{" "}
              {thinUnitsBySubject(audit.thinUnits)
                .map((g) => `${g.subject} ${g.units.join("·")}`)
                .join(" / ")}
              . 다음 자료 수집은 이 단원부터 메우는 것이 좋습니다.
            </p>
          ) : (
            <p className="muted">
              연습 문제가 1개뿐인 단원은 없습니다. 다음 보강·학습 우선 단원은{" "}
              {nextStudyUnits(publicQuestions())
                .map((r) => `${r.subject} ${r.unit} ${r.count}개`)
                .join(" · ")}
              순입니다.
            </p>
          )}
        </details>
        <details>
          <summary>출처 보기</summary>
          <ul>
            {PUBLIC_SOURCES.map((src) => (
              <li key={`${src.title}-${src.url}`}>
                <a href={src.url} target="_blank" rel="noreferrer">{src.title}</a>
                <span className="muted"> · {src.publisher} · {src.checkedAt} 확인 · {src.note}</span>
              </li>
            ))}
          </ul>
        </details>
      </div>
      </details>
      <div className="row law-search-sticky">
        <input
          value={statuteInput}
          onChange={(e) => setStatuteInput(e.target.value)}
          placeholder="등록 조문 검색 (법령명·조문·본문)"
          aria-label="등록 조문 검색"
          style={{ flex: 1, minWidth: 220 }}
        />
        <span className="muted" role="status">조문 {visibleStatutes.length}/{state.statutes.length}개</span>
      </div>
      <details className="today-group" open={hits.length > 0 || articles.length > 0}>
        <summary>
          <span>국가법령정보 API 조회</span>
          <span className="muted">API 키가 있을 때 조문 가져오기</span>
        </summary>
      <div className="card">
        <h3>국가법령정보 API 조회</h3>
        <p className="muted">
          환경변수 LAW_API_OC가 설정돼 있어야 조회됩니다. 갱신 절차는 README를 보세요.
        </p>
        <div className="row">
          <input
            style={{ flex: 1, minWidth: 220 }}
            aria-label="국가법령정보 법령명 검색"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className="primary" onClick={search}>법령 검색</button>
        </div>
        {message && <div className="banner" role="status">{message}</div>}
        {hits.map((h) => (
          <div key={h.lawId || h.lawName} className="row">
            <span>
              <a href={h.sourceUrl} target="_blank" rel="noreferrer">{h.lawName}</a>{" "}
              <span className="muted">
                공포 {h.promulgatedAt || "-"} · 시행 {h.effectiveAt || "-"}
              </span>
            </span>
            <button className="ghost" onClick={() => void loadArticles(h)}>
              조문 가져오기
            </button>
          </div>
        ))}
        {articleHit && articles.length > 0 && (
          <div>
            <h4>{articleHit.lawName} 조문 {articles.length}개</h4>
            <input
              value={articleFilter}
              onChange={(e) => setArticleFilter(e.target.value)}
              placeholder="조문 번호·제목으로 좁히기 (예: 제2조, 정의)"
              aria-label="조문 좁히기"
            />
            {articles
              .filter(
                (a) =>
                  !articleFilter.trim() ||
                  a.article.includes(articleFilter.trim()) ||
                  a.body.includes(articleFilter.trim()),
              )
              .slice(0, 50)
              .map((a) => (
                <div key={`${a.article}-${a.body.slice(0, 40)}`} className="card card-accent">
                  <strong>{a.article}</strong>
                  <p className="muted" style={{ whiteSpace: "pre-wrap" }}>
                    {a.body.length > 400 ? `${a.body.slice(0, 400)}…` : a.body}
                  </p>
                  <div className="row">
                    <button className="ghost" onClick={() => fillForm(a)}>
                      등록 폼에 채우기
                    </button>
                    <button className="primary" onClick={() => registerArticle(a)}>
                      바로 등록
                    </button>
                  </div>
                </div>
              ))}
            <p className="muted">목록은 최대 50개까지 보여줍니다. 좁히기 입력으로 원하는 조문을 찾으세요.</p>
          </div>
        )}
      </div>

      </details>

      {/* 배치 30 통합: 조문을 법령별 접이식 그룹으로 묶는다(검색 시 자동 펼침).
          배치 64: 검색 시 전역 렌더 상한을 그룹 상한 위에 얹는다
          ("제" 검색 시 DOM 4,183개·높이 87,018px 방지). */}
      {(() => {
        const groups = groupStatutesByLaw(visibleStatutes);
        const groupCounts = groups.map((group) =>
          isLawGroupOpen({
            lawName: group.lawName, openGroups: openLawGroups,
            searching: Boolean(statuteFilter.trim()),
            itemIds: group.items.map((st) => st.id),
            focusId: highlightId ?? clozeId,
          })
            ? lawGroupRenderCount(group.items.length, lawGroupShown[group.lawName])
            : 0,
        );
        const renderCounts = allocateRenderBudget(
          groupCounts,
          statuteFilter.trim() ? globalShown : Number.POSITIVE_INFINITY,
        );
        return groups.map((group, groupIndex) => {
        const groupOpen = isLawGroupOpen({
          lawName: group.lawName, openGroups: openLawGroups,
          searching: Boolean(statuteFilter.trim()),
          itemIds: group.items.map((st) => st.id),
          focusId: highlightId ?? clozeId,
        });
        const renderCount = renderCounts[groupIndex] ?? 0;
        return (
        <details
          key={group.lawName}
          className="today-group"
          open={groupOpen}
          onToggle={(e) => {
            const open = (e.target as HTMLDetailsElement).open;
            setOpenLawGroups((prev) => {
              if (prev.has(group.lawName) === open) return prev;
              const next = new Set(prev);
              if (open) next.add(group.lawName); else next.delete(group.lawName);
              return next;
            });
          }}
        >
          <summary>
            <span>{group.lawName}</span>
            <span className="muted">조문 {group.items.length}개</span>
          </summary>
          {group.items.slice(0, renderCount).map((st) => (
        <div key={st.id} id={`statute-${st.id}`} className={st.id === highlightId ? "card search-highlight" : "card"}>
          <div className="row">
            <strong>{st.lawName} {st.article}</strong>
            {st.needsCheck && <span className="badge danger">원문 확인 필요</span>}
          </div>
          {st.body.length > 320 ? (
            <details>
              <summary>본문 보기 ({st.body.length}자)</summary>
              <p style={{ whiteSpace: "pre-wrap" }}>{st.body}</p>
            </details>
          ) : (
            <p style={{ whiteSpace: "pre-wrap" }}>{st.body}</p>
          )}
          <p className="muted">
            공포일 {st.promulgatedAt || "미확인"} · 시행일 {st.effectiveAt || "미확인"} ·
            개정일 {st.revisedAt || "미확인"} · 마지막 확인일 {st.checkedAt || "없음"}
            <br />
            출처:{" "}
            <a href={st.sourceUrl} target="_blank" rel="noreferrer">{sourceUrlLabel(st.sourceUrl)}</a>
          </p>
          <div className="row">
            <button className="ghost" onClick={() => markChecked(st.id)}>
              오늘 원문 확인함으로 표시
            </button>
            <button className="ghost" onClick={() => toCard(st.id)}>
              암기 카드로 만들기
            </button>
            <button
              className="ghost"
              aria-expanded={clozeId === st.id}
              onClick={() => setClozeId(clozeId === st.id ? null : st.id)}
            >
              {clozeId === st.id ? "빈칸 학습 닫기" : "빈칸 학습"}
            </button>
            {onOpenRelatedQuiz && (
              <button className="ghost" onClick={() => onOpenRelatedQuiz(statuteQuizKeyword(st.lawName, st.article))}>
                관련 기출 풀기
              </button>
            )}
            <button
              className="ghost"
              onClick={() => {
                if (!window.confirm("이 조문을 삭제할까요? 만든 암기 카드는 남습니다.")) return;
                // 배치 79: 팩 조문은 툼스톤을 남겨 재적용 때 되살아나지 않게 한다.
                update((s) => ({
                  ...s,
                  statutes: s.statutes.filter((x) => x.id !== st.id),
                  packTombstones: addPackTombstone(s.packTombstones, st.id),
                }));
                if (clozeId === st.id) setClozeId(null);
              }}
            >
              조문 삭제
            </button>
          </div>
          {clozeId === st.id && (
            <ClozePanel statute={st} update={update} onMessage={setMessage} existingFronts={state.cards.map((c) => c.front)} />
          )}
        </div>
          ))}
          {renderCount < group.items.length && (
            <p><button className="ghost" onClick={() => setLawGroupShown((prev) => ({ ...prev, [group.lawName]: renderCount + LAW_GROUP_PAGE }))}>
              조문 더 보기 ({renderCount}/{group.items.length}개 표시)
            </button></p>
          )}
        </details>
        );
        });
      })()}
      {statuteFilter.trim() && visibleStatutes.length > globalShown && (
        <p>
          <button className="ghost" onClick={() => setGlobalShown((v) => v + LIST_GLOBAL_CAP)}>
            검색 결과 더 보기 ({Math.min(globalShown, visibleStatutes.length)}/{visibleStatutes.length}개 표시)
          </button>
        </p>
      )}

      <details className="today-group" open={Boolean(form.body)}>
        <summary>
          <span>조문 직접 등록</span>
          <span className="muted">원문을 붙여넣어 등록</span>
        </summary>
      <div className="card" ref={formRef}>
        <h3>조문 직접 등록</h3>
        <label htmlFor="law-form-name">법령명</label>
        <input id="law-form-name" maxLength={200} value={form.lawName} onChange={(e) => setForm({ ...form, lawName: e.target.value })} />
        <label htmlFor="law-form-article">조문 (예: 제2조(정의))</label>
        <input id="law-form-article" maxLength={200} value={form.article} onChange={(e) => setForm({ ...form, article: e.target.value })} />
        <label htmlFor="law-form-body">본문</label>
        <textarea id="law-form-body" rows={4} maxLength={50000} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
        <div className="row">
          <div style={{ flex: 1 }}>
            <label htmlFor="law-form-promulgated">공포일</label>
            <input id="law-form-promulgated" type="date" value={form.promulgatedAt} onChange={(e) => setForm({ ...form, promulgatedAt: e.target.value })} />
          </div>
          <div style={{ flex: 1 }}>
            <label htmlFor="law-form-effective">시행일</label>
            <input id="law-form-effective" type="date" value={form.effectiveAt} onChange={(e) => setForm({ ...form, effectiveAt: e.target.value })} />
          </div>
          <div style={{ flex: 1 }}>
            <label htmlFor="law-form-revised">개정일</label>
            <input id="law-form-revised" type="date" value={form.revisedAt} onChange={(e) => setForm({ ...form, revisedAt: e.target.value })} />
          </div>
        </div>
        <label htmlFor="law-form-source">출처 URL</label>
        <input id="law-form-source" type="url" inputMode="url" maxLength={500} value={form.sourceUrl} onChange={(e) => setForm({ ...form, sourceUrl: e.target.value })} />
        <p><button className="primary" onClick={addStatute}>조문 등록</button></p>
      </div>
      </details>
    </section>
  );
}


/** 조문 본문 핵심어를 빈칸으로 만들어 맞히는 학습 패널 */
function ClozePanel({
  statute,
  update,
  onMessage,
  existingFronts,
}: {
  statute: Statute;
  update: Updater;
  onMessage: (message: string) => void;
  existingFronts: string[];
}) {
  const [blankCount, setBlankCount] = useState(5);
  const [seed, setSeed] = useState(1);
  const [inputs, setInputs] = useState<string[]>([]);
  const [grade, setGrade] = useState<ClozeGrade | null>(null);
  const [showAnswers, setShowAnswers] = useState(false);
  // 배치 70: 채점 뒤 입력을 바꾸면 결과를 지우고, 같은 빈칸·같은 답 재채점은
  // 기록을 중복 적재하지 않는다(답이 바뀌면 새 기록을 남기고 알린다).
  const [gradeCleared, setGradeCleared] = useState(false);
  const [recordNotice, setRecordNotice] = useState("");
  const recordedRef = useRef<Set<string>>(new Set());

  const exercise = useMemo(
    () => makeCloze(statute.body, blankCount, seed),
    [statute.body, blankCount, seed],
  );

  function regenerate(nextCount = blankCount) {
    setBlankCount(nextCount);
    setSeed((s) => s + 1);
    setInputs([]);
    setGrade(null);
    setGradeCleared(false);
    setRecordNotice("");
    setShowAnswers(false);
  }

  function check() {
    const result = gradeCloze(exercise, inputs);
    setGrade(result);
    setGradeCleared(false);
    const exerciseKey = `${statute.id}|${seed}|${blankCount}`;
    const signature = `${exerciseKey}|${inputs.map((v) => v.trim()).join("|")}`;
    if (recordedRef.current.has(signature)) {
      setRecordNotice("같은 답으로 이미 기록했습니다. 답을 바꾸면 새 기록으로 남습니다.");
      return;
    }
    const hadRecord = [...recordedRef.current].some((s) => s.startsWith(`${exerciseKey}|`));
    recordedRef.current.add(signature);
    setRecordNotice(hadRecord ? "답이 바뀌어 새 기록으로 남겼습니다." : "");
    update((s) => ({
      ...s,
      clozeAttempts: [
        ...(s.clozeAttempts ?? []),
        {
          id: uid(),
          at: new Date().toISOString(),
          statuteId: statute.id,
          correct: result.correct,
          total: result.total,
        },
      ],
    }));
  }

  function toCard() {
    const card = clozeToCard(statute.lawName, statute.article, exercise);
    if (existingFronts.includes(card.front)) {
      onMessage("이미 같은 빈칸 조문 카드가 있습니다. 다른 빈칸으로 생성하면 새 카드를 만들 수 있습니다.");
      return;
    }
    update((s) => ({
      ...s,
      cards: [
        ...s.cards,
        {
          id: uid(),
          front: card.front,
          back: card.back,
          kind: "법규 조문",
          intervalDays: 1,
          dueDate: todayKey(),
          reviews: 0,
          createdAt: new Date().toISOString(),
        },
      ],
    }));
    onMessage("빈칸 조문을 암기 카드로 만들었습니다. 암기 카드 탭에서 복습하세요.");
  }

  if (exercise.blanks.length === 0) {
    return (
      <div className="banner">
        이 조문 본문에서는 빈칸으로 만들 핵심어를 찾지 못했습니다. 본문을 더
        길게 등록하면 빈칸 학습을 할 수 있습니다.
      </div>
    );
  }

  return (
    <div className="card card-accent">
      <h3>빈칸 학습 — 핵심어를 맞혀 보세요</h3>
      {statute.needsCheck && (
        <p className="muted">
          이 조문은 요약이라 원문 확인이 필요합니다. 빈칸 답도 원문으로
          대조하세요.
        </p>
      )}
      <div className="row">
        <select
          style={{ maxWidth: 160 }}
          value={blankCount}
          onChange={(e) => regenerate(Number(e.target.value))}
          aria-label="빈칸 수"
        >
          {[3, 5, 8].map((n) => (
            <option key={n} value={n}>
              빈칸 {n}개
            </option>
          ))}
        </select>
        <button className="ghost" onClick={() => regenerate()}>
          다른 빈칸으로 다시 생성
        </button>
      </div>
      <p style={{ whiteSpace: "pre-wrap", fontSize: 15 }}>{exercise.maskedText}</p>
      {exercise.blanks.map((blank, i) => (
        <div key={blank.index}>
          <label>
            빈칸 ({i + 1})
            {grade &&
              (grade.results[i] ? (
                <span className="badge good">정답</span>
              ) : (
                <span className="badge danger">틀림 — 정답: {blank.answer}</span>
              ))}
          </label>
          <input
            value={inputs[i] ?? ""}
            onChange={(e) => {
              const next = [...inputs];
              next[i] = e.target.value;
              setInputs(next);
              // 채점 뒤 답을 바꾸면 이전 채점 표시를 지운다(배치 70).
              if (grade) { setGrade(null); setGradeCleared(true); }
            }}
            placeholder="핵심어 입력"
            aria-label={`빈칸 ${i + 1} 답`}
          />
        </div>
      ))}
      {grade && (
        <div className="banner">
          {grade.correct} / {grade.total}개 정답
          {grade.wrongAnswers.length > 0 &&
            ` — 틀린 핵심어: ${grade.wrongAnswers.join(", ")}`}
        </div>
      )}
      {gradeCleared && !grade && (
        <div className="banner" role="status">입력을 바꿔 채점 결과를 지웠습니다. 다시 채점하세요.</div>
      )}
      {recordNotice && <div className="banner" role="status">{recordNotice}</div>}
      {showAnswers && (
        <p className="muted" style={{ whiteSpace: "pre-wrap" }}>
          정답:{" "}
          {exercise.blanks.map((b) => `(${b.index + 1}) ${b.answer}`).join(" · ")}
          {"\n"}원문: {exercise.originalText}
        </p>
      )}
      <div className="row">
        <button className="primary" onClick={check}>
          정답 확인
        </button>
        <button className="ghost" onClick={() => setShowAnswers((v) => !v)}>
          {showAnswers ? "정답 숨기기" : "정답 보기"}
        </button>
        <button className="ghost" onClick={toCard}>
          빈칸 조문 암기 카드로 만들기
        </button>
      </div>
    </div>
  );
}
