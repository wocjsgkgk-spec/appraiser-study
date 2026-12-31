# 벤더링·의존성 출처

## ts-fsrs 6.0.1
- 저장소: https://github.com/open-spaced-repetition/ts-fsrs
- 라이선스: MIT (Copyright (c) 2026 Open Spaced Repetition)
- 용도: 암기 카드 간격 반복(FSRS) 스케줄링. npm 버전 고정 의존성으로 채택.
- 검사: 2026-12-17 조회, 별 922, 최근 활동 2026-12-15, 이슈 11, 테스트·타입체크 스크립트 보유.

## diff 9.0.0 (jsdiff)
- 저장소: https://github.com/kpdecker/jsdiff
- 라이선스: BSD-3-Clause
- 용도: 이전 답안과 현재 답안의 단어 단위 개정 비교(diffWords). npm 버전 고정 의존성.
- 검사: 2026-12-17 조회, 의존성 0, 자체 타입 포함, 2026-12까지 push 확인.

## es-hangul 2.4.0
- 저장소: https://github.com/toss/es-hangul
- 라이선스: MIT
- 용도: 법령·용어 초성 검색(getChoseong). npm 버전 고정 의존성.
- 검사: 2026-12-17 조회, TypeScript, 형태소 분석기는 아니며 초성·자모 범위만 사용.

## 검토 후 보류: jakearchibald/idb-keyval
- 저장소: https://github.com/jakearchibald/idb-keyval (별 3,261, 2026-12-16 갱신 확인)
- 용도 후보: localStorage를 IndexedDB로 옮겨 저장 용량·손실 위험 축소.
- 보류 이유: 저장 계층 전체를 비동기로 바꾸는 작업이라 이번 배치에서 하면 데이터 이전 위험이 크다. 임시저장·백업 안전장치를 먼저 넣고, 기기 간 동기화(Supabase) 단계에서 함께 판단한다. 코드 복사 없음.

## 벤더링 배치 (2026-12-17, 우선순위 적용)
모두 npm 버전 고정 의존성으로 채택했고 코드 상단에도 출처를 기록했다.

| 패키지 | 버전 | 라이선스 | 저장소 | 용도 |
|---|---|---|---|---|
| idb | 8.0.4 | ISC | https://github.com/jakearchibald/idb | IndexedDB 저장, 기존 localStorage 데이터 자동 이전 |
| pdfjs-dist | 6.5.438 | Apache-2.0 | https://github.com/mozilla/pdf.js | 자필 PDF 쪽 렌더링·텍스트 추출 |
| papaparse | 5.7.2 | MIT | https://github.com/mholt/PapaParse | 1차 문제·암기 카드 CSV 가져오기/내보내기 |
| fuse.js | 7.5.0 | Apache-2.0 | https://github.com/krisk/Fuse | 통합 검색 퍼지 매칭(초성 검색 보완) |
| katex | 0.19.1 | MIT | https://github.com/KaTeX/KaTeX | 계산 연습 산식 수식 조판 |
| uplot | 1.6.32 | MIT | https://github.com/leeoniya/uPlot | 최근 28일 추세 차트 |
| @formkit/auto-animate | 0.11.0 | MIT | https://github.com/formkit/auto-animate | 오늘 큐·검색 결과 목록 애니메이션 |
| vaul | 1.1.2 | MIT | https://github.com/emilkowalski/vaul | 모바일 하단 시트(검색 결과) |
| canvas-confetti | 1.9.4 | ISC | https://github.com/catdad/canvas-confetti | 오늘 큐·모의고사 완료 축하 효과 |

## 벤더링 배치 (2026-12-17, 남은 사항)
| 패키지 | 버전 | 라이선스 | 저장소 | 용도 |
|---|---|---|---|---|
| marked | 18.4.2 | MIT | https://github.com/markedjs/marked | 해설·총평 마크다운 토큰 파싱(HTML 주입 없이 React 텍스트 렌더링) |
| @dnd-kit/core | 6.3.1 | MIT | https://github.com/clauderic/dnd-kit | 오늘 큐 드래그 정렬 |
| @dnd-kit/sortable | 10.0.0 | MIT | https://github.com/clauderic/dnd-kit | 오늘 큐 정렬 전략·키보드 좌표 |

tesseract.js OCR은 한국어 자필 정확도와 번들 무게 때문에 보류했다. 채점 근거로 쓰지 않는다는 원칙상 자동 채점 연결도 하지 않는다.

## 검토 후 코드 미복사: LangBot / Magnitude (2026-12-18)
- LangBot: https://github.com/langbot-app/LangBot — Apache-2.0, Python 중심의 채팅 플랫폼(Discord·Slack·Telegram 등) AI 에이전트·지식베이스 서버. 별 25,584, 커밋 6,794, 릴리스 226(2026-12-18 조회). 라이선스는 허용적이나 별도 서버·채팅 플랫폼 연동이 전제라 Next.js/Vercel 학습 앱에 코드를 벤더링하면 런타임과 운영 부담이 맞지 않는다. 대신 지식베이스 대화 개념만 앱 안에 재구현했다(AI 튜터 탭: 등록 조문·카드·문제 근거 검색, 출처 표기, 근거 없으면 없다고 표시). 코드 복사 없음.
- Magnitude: https://github.com/magnitudedev/magnitude — Apache-2.0, GPU·RAM·SSD에 모델을 나눠 올리는 로컬 추론 엔진(Rust/TypeScript, 데스크톱·CLI). 별 21,770, 커밋 4,224, 릴리스 131(2026-12-18 조회). 라이선스는 허용적이나 네이티브 추론 엔진이라 웹 앱에 벤더링할 수 없다. 대신 OpenAI 호환 API 연동만 구현했다(LOCAL_AI_BASE_URL·LOCAL_AI_MODEL, AI 1순위, 메타데이터 주소 차단). Vercel 서버는 사용자 PC localhost에 닿지 못하므로 자체 호스팅·터널에서 동작한다. 코드 복사 없음.

## 벤더링 배치 (2026-12-18, 무결점 선별)
모두 npm 버전 고정 의존성, 런타임 의존성 0. 2026-12-18 순차 조회로 라이선스·유지보수·크기를 검사했다.

| 패키지 | 버전 | 라이선스 | 저장소 | 용도 | 검사 |
|---|---|---|---|---|---|
| fflate | 0.8.4 | MIT | https://github.com/101arrowz/fflate | 백업 ZIP 묶음(복원 JSON+CSV+요약) | 별 3,137, 2026-12-17 갱신, TypeScript |
| tinykeys | 4.0.1 | MIT | https://github.com/jamiebuilds/tinykeys | Alt+1~9 탭 이동 단축키(입력 중 자동 무시) | 별 4,109, 2026-12-15 갱신, 약 1KB |
| ical-generator | 11.1.5 | MIT | https://github.com/sebbo2002/ical-generator | 시험 일정 .ics 내보내기(종일 일정+30·7·1일 전 알림) | 별 859, 이슈 0, 2026-12-13 갱신 |

검토 후 제외: decimal.js(MIT, 별 7,277)는 계산 연습이 이미 단계별 반올림 채점이라 도입 이득이 작아 보류. LangBot·Magnitude는 앞 항목 참조.

## 검토 후 미도입: 일정·알림 후보 (2026-12-18, 배치 17)
순차 조회로 라이선스·유지보수를 확인했으나, 기존 기능으로 충분해 코드·의존성을 가져오지 않았다.

| 후보 | 라이선스 | 저장소 | 검사 | 미도입 이유 |
|---|---|---|---|---|
| date-fns | MIT | https://github.com/date-fns/date-fns | 별 36,668, 2026-12-16 갱신, TypeScript | D-day·마일스톤 날짜 연산은 네이티브 Date(UTC 기준 일수 계산)로 충분하고, 이미 테스트로 검증 중이다. 의존성 추가 이득 없음 |
| react-day-picker | MIT | https://github.com/gpbl/react-day-picker | 별 6,866, 2026-12-18 갱신, 이슈 25 | 월간 달력 뷰는 일정 수가 적어 타임라인 목록으로 충분하고, date-fns 의존을 함께 끌고 온다. 첫 화면 과밀 방지 원칙과도 맞지 않음 |
| workbox | MIT | https://github.com/GoogleChrome/workbox | 별 13,083, 2026-12-17 갱신 | 서비스워커는 오래된 화면이 남는 위험 때문에 이전 배치에서 의도적으로 제외했다. 푸시 알림은 VAPID 키·서버 구독 저장이 필요해 사용자 결정 전에는 활성화하지 않음 |

대신 브라우저 내장 Notification API(권한 허용 시 앱을 열 때 알림)와 기존 ical-generator(.ics 캘린더 알림)로 알림을 제공한다. 코드 복사 없음.

## 검토 후 코드 미복사: ds4 / harness2 (2026-12-21, 배치 20)
- antirez/ds4: https://github.com/antirez/ds4 — MIT, 별 25,045, 커밋 1,192, 릴리스 0(2026-12-21 조회). DeepSeek 등 대형 모델을 Metal·CUDA·ROCm에서 돌리는 C 네이티브 추론 엔진으로, 64GB 이상 메모리급 하드웨어와 베타 품질이 전제다. Next.js/Vercel 앱에 코드를 벤더링할 수 없어 복사하지 않았다. 대신 로컬 대형 모델로 대량 문서를 초벌 처리하는 개념을 앱에 맞게 구현했다(대량 기출·판례 초벌 분류, 긴 문서 요약, 조각 순차 처리·중단·부분 결과 보존). ds4-server를 쓰는 경우를 위해 로컬 LLM 프리셋에 ds4 항목만 추가했다.
- google-research/harness2: https://github.com/google-research/harness2 — Apache-2.0, 별 30,905, 커밋 21, 릴리스 0(2026-12-21 조회). Python 연구 프레임워크로 Vertex AI 비용과 제한 없는 네트워크 접근을 전제해 학습 앱에 벤더링하면 과금·보안 원칙과 맞지 않는다. 대신 프롬프트·구성 실험 개념만 구현했다(채점 프롬프트 변형 3종, 작은 작업·분류 변형 적용, 같은 조각 두 변형 분류 일치율로 안정성 측정). 코드 복사 없음.

## 벤더링 배치 (2026-12-21, 배치 25)
GitHub 저장소를 순차 조회로 검색·점검했다. 모두 npm 버전 고정, 런타임 의존성 0.

| 패키지 | 버전 | 라이선스 | 저장소 | 용도 | 검사 |
|---|---|---|---|---|---|
| valibot | 1.6.0 | MIT | https://github.com/open-circle/valibot | 백업 가져오기 구조 사전 점검 | 별 9,182, 2026-12-21 갱신, TypeScript, 모듈형이라 번들 작음 |
| driver.js | 1.14.0 | MIT | https://github.com/nilbuild/driver.js | 처음 사용 안내 투어 | 별 27,393, 이슈 4, 2026-12-21 갱신, 의존성 0 |
| qrcode.react | 4.2.0 | ISC | https://github.com/zpao/qrcode.react | 백업 탭 앱 주소 QR | 별 4,300, 2026-12-21 갱신, React 19 peer 지원 |

검토 후 제외: Shepherd.js·Intro.js는 AGPL-3.0이라 가져오지 않았다. QR에는 앱 주소만 담고 데이터·키는 담지 않는다.

## 벤더링 배치 (2026-12-21, 배치 26)
GitHub 저장소를 순차 조회로 검색·점검했다. 모두 npm 버전 고정, 런타임 의존성 0.

| 패키지 | 버전 | 라이선스 | 저장소 | 용도 | 검사 |
|---|---|---|---|---|---|
| sonner | 2.0.8 | MIT | https://github.com/emilkowalski/sonner | 토스트 알림(큐 완료·테마·밀도·리포트 복사) | 별 13,564, 2026-12-21 갱신, React 19 peer 지원 |
| nanoid | 6.0.2 | MIT | https://github.com/ai/nanoid | 충돌 적은 식별자 생성(uid 교체) | 별 27,148, 이슈 3, 2026-12-21 갱신 |

검토 후 제외: cmdk(dip/cmdk, 별 13,374)는 기존 커맨드 팔레트와 겹쳐 가져오지 않았다.

## 검토 후 코드 미복사: Vibe-Trading / ui-ux-pro-max-skill (2026-12-23, 배치 40)
- HKUDS/Vibe-Trading: https://github.com/HKUDS/Vibe-Trading — MIT, 별 42,498, 커밋 4,775, 릴리스 18(2026-12-23 조회). 개인 거래 에이전트로 Python·FastAPI 백엔드와 React 프론트, 브로커·데이터 소스 연동을 전제해 Next.js 학습 앱에 벤더링할 작은 모듈이 없고 서버·과금 연동 위험만 늘어난다. 코드는 복사하지 않고 연구 워크스페이스의 단계 라벨·목차식 이동·빈 상태 안내 원칙만 앱에 맞게 자체 구현했다(오늘 단계 레일).
- nextlevelbuilder/ui-ux-pro-max-skill: https://github.com/nextlevelbuilder/ui-ux-pro-max-skill — MIT, 별 167,460, 커밋 400, 릴리스 41(2026-12-23 조회). AI 에이전트용 디자인 인텔리전스 스킬(Python/CLI·데이터 카탈로그)이라 앱 런타임에 넣을 코드가 아니다. 외부 지시문을 그대로 따르지 않고, 대비 4.5:1·포커스 표시·모션 축소·텍스트 탄력성·이모지 아이콘 금지 같은 일반 체크리스트만 자체 CSS·테스트로 반영했다.

## 검토 후 코드 미복사: 지정 저장소 4곳 (2026-12-24, 배치 44)
사용자가 지정한 저장소를 순차 조회로 다시 검사했다. 앱 런타임에 그대로
벤더링할 작은 모듈은 없었고, 원칙만 앱에 맞게 자체 구현했다. 코드 복사 없음.

- nextlevelbuilder/ui-ux-pro-max-skill: https://github.com/nextlevelbuilder/ui-ux-pro-max-skill — MIT, 별 168,511, 커밋 403, 릴리스 41(2026-12-24 조회). AI 에이전트용 디자인 인텔리전스 스킬(Python/CLI·카탈로그)이라 앱 런타임 코드가 아니다. 배치 40에서 반영한 대비·포커스·모션 축소에 더해, 이번에는 긴 라벨 탄력성·표 가로 스크롤·강제 색상 모드 포커스만 자체 CSS로 보완했다.
- google-research/harness2: https://github.com/google-research/harness2 — Apache-2.0, 별 33,043, 커밋 21, 릴리스 0(2026-12-24 조회). Python 연구 프레임워크로 모델 기반 벤치마크는 Vertex AI 비용, Google Cloud 인증, 제한 없는 네트워크 접근을 전제한다. 과금·보안 원칙과 맞지 않아 복사하지 않고, Propose-Probe-Compose의 후보 비교 개념만 로컬 RAG 프롬프트 품질 벤치마크(같은 probe 질문으로 변형 3종 비교, 근거 인용·출처·축 분리·과장 표현 자동 점검, 모델 호출 없음)로 구현했다.
- Jakubantalik/transitions.dev: https://github.com/Jakubantalik/transitions.dev — 별 7,900, 커밋 619, 릴리스 0(2026-12-24 조회). 전환·스킬은 개인·상업 프로젝트 사용·수정·배포를 허용하되 라이브러리 자체 재배포를 금지하는 별도 라이선스이고, 도구(cli/agent/refine/build/scripts)만 MIT다. 원본 CSS를 복사하지 않고 카드 리사이즈·숫자 팝인·모달 전환의 움직임 원칙만 앱 CSS·컴포넌트로 다시 구현했다. Pro 전환과 로그인·인증 API는 도입하지 않았다.
- MengTo/Skills: https://github.com/MengTo/Skills — MIT, 별 13,655, 커밋 270, 릴리스 1(2026-12-24 조회). 디자이너·빌더용 에이전트 스킬 모음(3D·게임·랜딩 페이지 중심)이라 학습 앱 런타임 모듈이 아니다. 명세 우선·참조 우선·범용 AI 기본값 제거 원칙만 디자인 점검 기준으로 반영했다.

## 벤더링 배치 (2026-12-28, 배치 63)
다른 GitHub 저장소 7곳을 순차 조회로 검사했다. 채택은 1곳이다.

| 패키지 | 버전 | 라이선스 | 저장소 | 용도 | 검사 |
|---|---|---|---|---|---|
| lucide-react | 1.96.0 | ISC (Feather 유래 아이콘 일부 MIT) | https://github.com/lucide-icons/lucide | 탭·헤더·팔레트 아이콘 체계(자체 SVG 경로 교체) | 2026-12-28 조회, 의존성 0, React 19 peer 명시, named import 시 쓰는 아이콘만 번들 포함. LICENSE 파일에서 ISC 본문과 Feather 유래 아이콘 목록·MIT 고지를 직접 확인 |

검토 후 보류·제외(코드 복사 없음):
- @tanstack/react-virtual(MIT, 의존성 1): 목록 가상 스크롤 후보. 동적 높이·모바일 실기기 확인이 선행돼야 해 조건부 보류.
- minisearch(MIT, 의존성 0): 한국어 토크나이저 검증과 Fuse 교체가 전제라 보류.
- simple-statistics(ISC, 의존성 0): 통계 지표 UI 결정이 선행돼야 체감이 생겨 보류.
- big.js(MIT): 타입 외부 패키지, 계산 채점 오차 사례가 없어 decimal.js 보류와 같은 논리로 보류.
- focus-trap(MIT, tabbable 의존): 이득이 커맨드 팔레트 하나로 좁아 자체 포커스 트랩 구현으로 대체.
- turndown(MIT): HTML→마크다운 입력 경로가 앱에 없어 제외.

## 벤더링 배치 (2026-12-28, 배치 64)
다른 GitHub 저장소 6곳을 순차 조회로 검사했다. 채택은 1곳이다.

| 패키지 | 버전 | 라이선스 | 저장소 | 용도 | 검사 |
|---|---|---|---|---|---|
| html-to-image | 1.11.13 | MIT | https://github.com/bubkoo/html-to-image | 주간 리포트 카드 PNG 저장(동적 import, 실패 시 마크다운 복사 폴백) | 2026-12-28 조회, 의존성 0, TypeScript, 프레임워크 비의존. 설치 후 LICENSE 파일에서 MIT 본문 직접 확인 |

검토 후 보류·제외(코드 복사 없음):
- perfect-freehand(MIT, 의존성 0): 자필 페이지 펜 첨삭 후보. 획 좌표
  저장 스키마와 백업 정규화 설계가 선행돼야 해 다음 후보로 기록.
- virtua(MIT, 의존성 0): 목록 가상 스크롤. 배치 63 보류 사유(동적
  높이·모바일 실기기 선행 확인)가 그대로 적용되고, 배치 64 감사에서
  전역 렌더 상한으로 충분함이 확인돼 보류.
- @tanstack/react-table(MIT): 헤드리스라 UI 작업이 남고 현재 표
  규모에서는 자체 정렬로 충분해 보류.
- browser-image-compression(MIT): 자필 파일 본문을 저장하지 않아
  압축 이득이 작아 보류. canvas 리사이즈 자체 구현으로 충분.
- react-zoom-pan-pinch(MIT): React 19 호환 명시 검증이 없고 첨삭
  클릭 좌표와 제스처 충돌 우려로 보류.

## 벤더링 배치 (2026-12-28, 배치 65)
배치 64에서 다음 후보로 기록했던 perfect-freehand를 채택했다.
획 좌표 저장 스키마(PageStroke, 스테이지 기준 % 좌표)와 백업 정규화,
답안당 획 200개·총점 15,000개 상한을 먼저 설계한 뒤 도입했다.

| 패키지 | 버전 | 라이선스 | 저장소 | 용도 | 검사 |
|---|---|---|---|---|---|
| perfect-freehand | 1.2.3 | MIT | https://github.com/steveruizok/perfect-freehand | 자필 원문 위 펜 첨삭 획 외곽선 계산(getStroke) | 2026-12-28 npm 레지스트리 조회, 런타임 의존성 0. 설치 후 LICENSE 파일에서 MIT 본문(Copyright (c) 2021 Stephen Ruiz Ltd) 직접 확인. 버전 고정(^ 없음), 2차 탭에서 펜 모드·획 표시 시에만 동적 import |

렌더링은 라이브러리 설계대로 앱이 맡는다. % 좌표를 스테이지 실측 px로
바꿔 getStroke를 픽셀 단위로 호출하고 SVG 오버레이로 그린다
(% viewBox + preserveAspectRatio="none" 왜곡을 피하기 위함).
불러오기에 실패하면 폴리라인으로 대신 그린다.

검토 후 보류·제외(코드 복사 없음, 2026-12-28 npm 레지스트리 조회):
- cropperjs 2.3.1(MIT, https://github.com/fengyuanchen/cropperjs):
  자필 이미지 자르기 후보. 런타임 의존성 2개(@cropper/utils·
  @cropper/elements)를 끌고 오고, 파일 본문을 저장하지 않는 원칙상
  자른 결과를 보관할 경로가 없어 이득이 작아 보류.
- rrule 2.8.1(BSD-3-Clause, https://github.com/jakubroztocil/rrule):
  반복 일정 후보. tslib 의존이 있고 2023-11 이후 레지스트리 수정이
  없으며, 현재 시험 일정·마일스톤은 단순 날짜 계산으로 충분해 보류.
- exifr 7.1.3(MIT, 의존성 0, https://github.com/MikeKovarik/exifr):
  사진 EXIF(회전 등) 읽기 후보. 2022-05 이후 레지스트리 수정이 없고
  unpacked 약 1.3MB이며, 브라우저 기본 이미지 방향 처리로 충분하고
  촬영 메타데이터를 읽을 필요가 없어 보류.
- pdf-lib 1.17.1(MIT, https://github.com/Hopding/pdf-lib):
  PDF 병합·주석 삽입 후보. 의존성 4개, unpacked 약 19MB로 무겁고
  2022-05 이후 레지스트리 수정이 없으며, 파일 본문 미저장 원칙과
  맞지 않아 제외.
- rough-notation 0.5.1(MIT, https://github.com/pshihn/rough-notation):
  손글씨풍 밑줄·동그라미 장식 후보. 2022-05 이후 레지스트리 수정이
  없고, 이번 펜 첨삭(perfect-freehand)과 역할이 겹쳐 보류.

## 배치 66 (2026-12-30) — 지정 저장소 검사, 코드 복사 없음

- infiniflow/ragflow(Apache-2.0): Docker Compose 별도 서버 플랫폼이다.
  Go 백엔드, Elasticsearch/Infinity, MySQL, MinIO를 띄워야 하고 권장
  사양이 4코어/16GB/50GB이며 LLM·임베딩 API 키 등록이 필요하다.
  Vercel 앱에 넣을 작은 TypeScript 모듈이 없어 코드를 복사하지 않았다.
  원칙만 경량 자체 구현했다: 조문 항 단위 청킹, 추적 가능한 인용
  (발췌·출처 주소·확인일·탭 이동), multiple recall(종류별 예약 슬롯)
  + fused re-ranking(IDF·길이 정규화·정확 일치 부스트·MMR 근접 중복
  제거), 청크 가시화(인용 목록 발췌). 임베딩·유료 AI는 켜지 않았다.
- github.com/impeccable: 개인 사용자 계정으로 공개 저장소 3개가 모두
  비어 있거나 오래된 포크이며 LICENSE가 없다. 이름이 같은
  pbakaus/impeccable은 Apache-2.0 디자인 스킬·CLI·검출 도구로 앱
  런타임 코드가 아니다. 사용자가 뜻한 저장소라고 단정하지 않으며,
  코드를 복사하지 않고 디자인 감사 원칙(첫 화면 위계·터치 높이)만
  참고했다.

## 배치 67 (2026-12-30) — 후보 재검사, 새 벤더링 없음

백로그에 남아 있던 후보 2곳을 순차 조회해 라이선스·구조를 다시 확인했다.
무결점인 작은 모듈이 아니거나 지금 필요하지 않아 코드를 가져오지 않았다.

- cropperjs(https://github.com/fengyuanchen/cropperjs): MIT 확인.
  다만 v2는 웹 컴포넌트 모노레포로 API가 v1과 달라졌고, 자필 이미지
  자르기는 크롭 메타데이터 저장 스키마 설계와 실기기 펜·터치 확인이
  선행돼야 한다. 파일 본문 미저장 원칙상 자른 결과 보관 경로도 없어
  이번 배치에서는 보류한다.
- @tanstack/react-virtual(https://github.com/TanStack/virtual): MIT 확인,
  @tanstack/virtual-core 의존 1개. 법령 목록은 이미 렌더 상한(60개)으로
  DOM이 작아 가상 스크롤 이득이 작고, 백로그대로 실기기 확인이
  선행 조건이라 보류한다.

## 배치 68 (2026-12-30) — 후보 검사 6곳, 새 벤더링 없음

GitHub 순차 조회로 LICENSE 원문을 직접 확인했다. 무결점이라고
단정하지 않으며 검사 범위만 기록한다.

- react-easy-crop(https://github.com/ValentinH/react-easy-crop): MIT,
  의존성 1개(normalize-wheel), 크롭·회전·핀치 줌 제공. 다만 크롭
  메타데이터(% 좌표) 스키마, 기존 펜 획 좌표 규칙, 실기기 펜·터치
  충돌 확인이 선행돼야 해 조건부 보류(1순위 후보).
- jsPDF(MIT): 의존성·선택 의존성이 무겁고 기본 폰트로 한글을 못 그려
  기존 인쇄·PDF 경로와 이득이 겹쳐 보류.
- comlink(Apache-2.0): 릴리스 정체(4.4.2, 2024-11), 단일 용도 RPC는
  자체 구현이 가벼워 자체구현 권고.
- react-dropzone(MIT): 드롭 처리가 이미 자체 구현돼 있어 보류.
- axe-core(MPL-2.0): dev 전용이면 가능하나 DOM 실행 하네스가 없어 보류.
- remark-gfm(MIT): 전이 의존성이 많고, 실제 빈틈인 marked 표 토큰
  폐기는 의존성 0 자체 수정으로 해결해 자체구현 권고.

## 배치 69 (2026-12-30) — 후보 검사 5곳, 새 벤더링 없음

GitHub 순차 조회로 LICENSE 원문을 직접 확인했다. 무결점이라고
단정하지 않으며 검사 범위만 기록한다.

- react-zoom-pan-pinch(https://github.com/BetterTyped/react-zoom-pan-pinch):
  MIT, 런타임 의존성 0, 유지 중(4.4.0). 자필 답안 줌·팬에 적합하나
  그리기 모드와 팬 모드 토글, 핀치·펜 입력 충돌의 실기기 확인이
  선행돼야 해 조건부 보류(다음 후보). 가져올 경우 src와 LICENSE만
  가져오고 저장소의 에이전트 지시 파일은 따르지 않는다.
- MiniSearch(MIT): fuse.js+es-hangul 초성 검색과 중복이고 기본
  토크나이저가 한국어 조사·초성에 맞지 않아 보류.
- browser-image-compression(MIT): 2023-03 이후 정체, 웹워커 기본
  CDN 로딩이 CSP와 충돌하고 답안 파일 미저장 구조라 이득이 없어 보류.
- DOMPurify(Apache-2.0 OR MPL-2.0): 원시 HTML 주입 지점이 없어 보류.
- decimal.js(MIT): 만원 단위 정수 반올림 계산이라 실익이 작아 보류.

## 배치 70 (2026-12-30) — 후보 검사 5곳, 새 벤더링 없음

기존 벤더링·보류 후보와 겹치지 않는 5곳을 순차 조회했다. 전부
MIT이나 무결점이라고 단정하지 않으며, 도입 시 설치 패키지 LICENSE
재확인이 필요하다.

- embla-carousel-react(https://github.com/davidjerleke/embla-carousel):
  MIT, LICENSE 본문 직접 확인, 코어 의존성 0, 약 7.1KB gzip.
  암기 카드 모바일 스와이프 체감 이득이 가장 크나 @dnd-kit 정렬·
  자필 펜 입력과 제스처 충돌 실기기 확인이 선행돼야 해 조건부
  보류(1순위 후보, 안정판 8.6.0 고정 권장).
- dequal(MIT, 의존성 0, 0.5KB 미만): 동기화 변경 감지에 쓸 수
  있으나 자체 sameJson으로 충분해 보류.
- zustand(MIT, 의존성 0, 활발히 유지): 상태 리팩터링 비용이 먼저
  들고 persist로 저장 계층을 대체하면 데이터 손실 위험이 커 보류.
- screenfull(MIT, 0.7KB gzip, 완성형): 전체화면은 네이티브
  Fullscreen API 자체 구현으로 이번 배치에 반영해 보류.
- react-textarea-autosize(MIT, 의존성 3개, 유지 정체): CSS
  field-sizing·자체 측정으로 대체 가능해 보류.

## 배치 71 (2026-12-30) — react-resizable-panels 벤더링

기존 벤더링·보류 후보와 겹치지 않는 7곳을 GitHub 순차 조회로
검사했다(429 없음). LICENSE 원문·package.json·최신 커밋을 확인했고,
설치·빌드·테스트는 도입 후 이 앱에서 실행했다. 무결점이라고
단정하지 않으며 검사 범위만 기록한다.

- **가져온 것: react-resizable-panels 4.28.2**
  (https://github.com/bvaughn/react-resizable-panels): MIT(LICENSE
  원문 확인), 런타임 의존성 0, sideEffects false, React 19 peer
  명시, 최신 커밋 2026-12-28. 정확 버전 고정(-E)으로 설치했고
  PC(≥1180px) 튜터 답변/근거 좌우 분할에만 쓴다. 모바일은 기존
  세로 스택 유지. 구분선 키보드 조작은 라이브러리 기본 동작을 쓴다.
- cmdk(MIT, 의존성 4): 자체 팔레트·fuse 검색과 겹쳐 조건부 보류.
- yet-another-react-lightbox(MIT, 의존성 0): 자필 첨삭 오버레이와
  제스처 충돌 확인 선행, 릴리스 버전 미확정으로 조건부 보류.
- react-day-picker(MIT, 의존성 2): 네이티브 날짜 입력으로 충분해
  달력 UI 계획이 설 때 재검토.
- flexsearch(Apache-2.0): fuse 병목 측정 후 재검토.
- react-activity-calendar(MIT, 의존성 2): 자체 SVG로 대체 가능해 보류.
- @serwist/next(MIT): 서비스워커 캐시 무효화 설계 선행으로 보류.

## 배치 72 (2026-12-30) — 후보 검사 7곳, 새 벤더링 없음

남은 기능(탭 상태 복원·스냅샷 슬롯·자필 원본·동기화 병합) 후보
7곳을 GitHub 순차 조회로 검사했다(429 없음). LICENSE 원문·
package.json·최신 커밋을 확인했고 설치·빌드는 하지 않았다.
무결점이라고 단정하지 않는다.

- nuqs(MIT, 의존성 1, React 19·Next peer 명시): 탭 내부 상태까지
  URL로 복원·공유하기로 결정할 때만 조건부 1순위. 이번 배치는
  기기 로컬 복원으로 충분해 보류.
- jsondiffpatch(MIT, 의존성 1): 동기화 델타·충돌 표시 보조로만
  조건부 2순위. 도메인 병합 규칙은 자체 유지가 필요해 보류.
- Dexie(Apache-2.0)·idb-keyval(Apache-2.0)·localForage(Apache-2.0,
  2024-07 이후 정체): 기존 idb 같은 DB·스토어에 키를 늘리는 것으로
  충분해 두 번째 IndexedDB 래퍼는 보류·제외.
- Automerge(MIT, WASM)·Yjs(MIT, main이 RC): CRDT 문서 모델로
  동기화 구조 재설계가 필요해 보류.

## 배치 73 (2026-12-30) — 후보 검사 6곳, 새 벤더링 없음

작성 폼 초안·스냅샷 초안·자필 해시/용량 후보 6곳을 GitHub 순차
조회로 검사했다(429 없음). LICENSE 원문·package.json·최근 커밋을
확인했고 소스 전수 감사·설치는 하지 않았다. 무결점이라고 단정하지
않는다.

- noble-hashes(MIT, 의존성 0): 청크 스트리밍·동기 해시가 필요해질
  때만 조건부. 이번 배치는 브라우저 내장 Web Crypto SHA-256으로
  충분해 보류.
- zustand(MIT, 의존성 0, persist): 초안 보관에 쓸 수 있으나 기존
  상태관리·idb 저장 구조와 역할이 겹쳐 중복 확인 결과 자체 구현이
  작아 보류.
- react-hook-form(MIT, 의존성 0, React 19 peer 명시): 초안 보관만
  으로는 과해 보류. 폼 전면 개편 시 1순위 재검토.
- hash-wasm(MIT): WASM 산출물 관리·CSP 확인이 필요해 간헐 해시에
  과해 보류.
- pretty-bytes(MIT): 표시 포맷만 제공해 자체 함수로 충분, 보류.
- TanStack Form(MIT): 모노레포 패키지 3개 이상이라 표면이 커 보류.

## 배치 74 (2026-12-30) — 후보 검사, 새 벤더링 없음

코드 리뷰 P0·남은 범위 청산 배치라 새 벤더링은 하지 않고 후보
검사 기록만 남긴다. 검사 범위는 라이선스·유지 상태·도입 조건
확인까지이며, 소스 전수 감사·설치·빌드는 하지 않았다. 어느
후보도 무결점이라고 단정하지 않는다.

- fast-check 5.0.1(MIT): 속성 기반 테스트 dev 후보로 추천하나
  Node ≥22.12 요구를 현재 실행 환경에서 확인해야 해 보류.
- read-excel-file 9.3.34(MIT): 엑셀 가져오기 수요가 생길 때만
  조건부 후보. 지금은 CSV 경로로 충분해 보류.
- mammoth.js 1.13.1(BSD-2): docx 가져오기 조건부 보류. 변환
  결과 검수 흐름이 먼저 필요하다.
- floating-ui(MIT): 팝오버·툴팁 수요가 생길 때 조건부 보류.
  현재 화면은 자체 배치로 충분하다.
- broadcast-channel(MIT)·worker-timers(MIT): 다중 탭 동기화·
  타이머 정밀도 후보이나 이번 배치는 저장소 가드 최소안으로
  충분해 보류.
- heic2any: 제외. 번들 디코더 라이선스를 확인할 수 없고
  2023년 이후 정체 상태라 가져오지 않는다.

## 배치 75 (2026-12-30) — 후보 검사 6곳, 새 벤더링 없음

정책 항목(세션·사용량·아카이브) 후보 6곳을 GitHub 순차 조회로
검사했다(429 없음). LICENSE 원문·package.json·최근 커밋 확인까지이며
소스 전수 감사·설치는 하지 않았다. 무결점이라고 단정하지 않는다.

- jose 6.3.1(MIT, 의존성 0): 세션을 표준 JWT로 교체할 때 조건부
  1순위. 이번 배치는 자체 서명 토큰으로 충분해 보류.
- diff(jsdiff) 10.0.1(BSD-3-Clause, 의존성 0): 이미 9.0.0을
  쓰고 있어 메이저 업그레이드 가치 확인 후 재검토.
- @upstash/ratelimit(MIT): 외부 Redis 계정·키가 필요해 과금
  연동 금지 원칙과 충돌, 제외.
- lz-string(MIT, RC)·comlink(Apache-2.0, 유지 느림)·
  idb-keyval(Apache-2.0): fflate·자체 IDB 계층과 중복이거나
  워커 분리 결정 전이라 보류.

## 배치 76 (2026-12-30) — 새 벤더링 없음

기능 감사에서 검색·OCR 후보를 검토했으나 코드를 가져오지 않았다.
튜터 검색은 조사 제거를 자체 구현했고(Orama·FlexSearch는 필요성
낮아 보류), 자필 OCR(Tesseract.js)은 손글씨 인식률을 실측하기
전에는 도입하지 않는다. 라이선스·코드 검사를 완료한 후보가
없으므로 무결점이라고 단정하지 않는다.

## 배치 77 (2026-12-30) — react-error-boundary만 벤더링

신규 후보 6곳을 GitHub에서 순차 조회해 LICENSE 원문·
package.json·최근 커밋을 확인했다(429 없음). 설치 후 이
앱에서 빌드·테스트를 실행한 범위까지이며 무결점이라고
단정하지 않는다.

- 가져온 것: react-error-boundary 6.1.7(bvaughn, MIT 원문
  확인, 런타임 의존성 0, peer react ^18||^19, 최근 push
  2026-12-27). 정확 버전 고정. 탭 단위 에러 격리에 쓴다.
- ky 2.3.0(MIT, 의존성 0): fetch 타임아웃 빈틈은 실재하나
  네이티브 AbortController 패턴이 이미 있어 자체 헬퍼로
  메웠다. engines node>=22 확인과 재시도 표준화 필요가
  생길 때 조건부 재검토. 비멱등 POST 재시도는 켜지 않는다.
- clsx 2.1.1(MIT)·use-debounce 10.1.3(MIT)·
  react-timer-hook 4.0.9(MIT)·usehooks-ts 3.1.1(MIT,
  lodash.debounce 의존): 기존 템플릿 문자열·자체 디바운스·
  자체 useTimer·idb 계층과 겹쳐 보류.

## 배치 78 (2026-12-30) — 새 벤더링 없음, 자체 구현
후보 7곳을 순차 검사했다(429 없음). 라이선스·최근 커밋/릴리스·
npm 의존성/peer/엔진/크기 확인까지이며 설치·소스 전수 감사는
하지 않았다. 무결점이라고 단정하지 않는다.
- react-highlight-words 1.0.0(MIT, highlight-words-core 2.0.0
  MIT): 검색 하이라이트 조건부 1순위였으나 초성·퍼지 매칭은
  표시되지 않고 정확 일치 분할은 작아 자체 구현했다.
- p-limit 7.3.3(MIT)·react-intersection-observer 11.0.1(MIT)·
  write-excel-file 4.1.24(MIT)·vitest 5.1.2(MIT, dev 전용)·
  rate-limiter-flexible 11.10.0(ISC): 현재 필요성이 작거나
  기존 로직/CSV와 중복, 외부 저장소는 과금 금지와 충돌해 보류.
- csp-header 6.4.0: 루트 LICENSE 없고 npm 메타데이터 WTFPL이라
  허용 라이선스 목록 밖으로 제외. CSP는 네이티브 Report-Only로
  자체 구현했다.

## 배치 79 (2026-12-30) — 새 벤더링 없음
후보 7곳을 GitHub에서 순차 조회해 LICENSE 원문·의존성·
peer·최근 커밋을 확인했다(429 없음). 설치·소스 전수 감사는
하지 않았으므로 무결점이라고 단정하지 않는다.
- @playwright/test(Apache-2.0, dev 전용): 화면 회귀 자동화
  1순위이나 main이 pre-release라 안정판 정확 고정, 브라우저
  바이너리 용량, 무비밀번호 픽스처 설계가 선행돼 보류.
- @radix-ui/react-alert-dialog 1.2.8(MIT): confirm 11곳
  교체 후보이나 비동기 개편과 vaul·sonner 충돌 검증 선행.
- react-number-format 5.4.5(MIT, 의존성 0): 자체 포맷으로
  상당 부분 대체 가능하고 최근 커밋이 2026-03이라 보류.
- file-type 22.4.0(MIT): 매직바이트 자체 검사가 더 가벼워
  자체구현 권고로 보류. docx 9.22.0(MIT): 수요 확인 전 보류.
- @markmap 계열(MIT): 전이 의존성 과다로 보류.
  knip 6.59.0(ISC, dev 전용): Playwright 다음 순서로 보류.

## 배치 80 (2026-12-31) — 새 벤더링 없음
후보를 npm 레지스트리 순차 조회로 재검사했다(버전·라이선스
메타·의존성·peer·engines·수정일). GitHub API는 rate limit
응답을 받아 즉시 중단했다. 설치·소스 전수 감사는 하지
않았으므로 무결점이라고 단정하지 않는다.
- @playwright/test 1.66.1(Apache-2.0, dev 전용): 화면 회귀
  자동화 1순위 유지. 안정판 정확 고정과 무비밀번호 픽스처
  설계가 선행돼 이번 배치에서는 도입하지 않았다.
- @radix-ui/react-alert-dialog 1.2.8(MIT, deps 5, React 19
  peer): confirm이 16곳으로 늘어 교체 가치는 커졌으나
  비동기 개편과 vaul·sonner 충돌 검증이 선행돼 보류.
- react-number-format·file-type·docx 9.23.0·markmap-lib·
  knip: 기존 보류 사유 유지. embla-carousel-react·
  react-zoom-pan-pinch·virtua도 실기기 확인/렌더 상한
  사유로 보류 유지.
- 새 후보 size-limit 14.3.0(MIT, dev 번들 예산),
  @testing-library/react+ happy-dom(MIT): vitest 묶음 도입
  비용 검토가 선행돼 보류. CSP 보고 수집은 자체 구현했다.

## 배치 81 (2026-12-31) — 새 벤더링 없음
후보를 npm 레지스트리 순차 조회로 재검사했다(라이선스·
의존성·peer·최근 수정일). 설치·소스 전수 감사는 하지
않았으므로 무결점이라고 단정하지 않는다.
- @playwright/test 1.66.1(Apache-2.0, dev 전용): 화면 회귀
  자동화 1순위 유지. 정확 고정과 무비밀번호 픽스처 설계가
  선행돼 이번 배치에서는 도입하지 않았다.
- @radix-ui/react-alert-dialog 1.2.8(MIT, deps 5, React 19
  peer): confirm 16곳 교체용이나 비동기 개편과 vaul·sonner
  충돌 검증이 선행돼 조건부 보류.
- @floating-ui/react·focus-trap-react·knip·size-limit:
  수요 없음·기존 구현 중복·순서 문제로 보류.

## 배치 82 (2026-12-31) — 새 벤더링 없음
후보를 npm 레지스트리 순차 조회로 검사했다(라이선스·
의존성·peer·최근 수정일). 설치·소스 전수 감사는 하지
않았으므로 무결점이라고 단정하지 않는다.
- @playwright/test 1.66.1(Apache-2.0, dev 전용): 화면 회귀
  자동화 1순위 유지. 정확 고정과 무비밀번호 픽스처 설계가
  선행돼 도입하지 않았다.
- @radix-ui/react-alert-dialog 1.2.8(MIT, deps 5): confirm
  16곳 교체용이나 비동기 개편·충돌 검증 선행으로 보류.
- pdf-lib 1.17.1(MIT, 2022년 이후 미수정)·jspdf 4.2.1
  (MIT, 30.2MB): 첨삭 PDF는 인쇄 경로가 이미 있어 보류.
- minisearch 7.3.0(MIT, deps 0): 조문→관련 기출은 기존
  색인과 자체 매칭으로 구현해 보류.
- decimal.js 10.6.0(MIT, deps 0): 회계·경제 계산 연습은
  정수·반올림 규칙으로 자체 구현해 보류.
