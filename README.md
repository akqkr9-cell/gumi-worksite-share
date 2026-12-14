# 공무팀·협력사 공유 보드 (Cloudflare Pages + D1)

영남에너지서비스 구미 사업장 공무팀과 협력업체가 **공지사항**과 **주간 공사일정**을 한 화면에서 함께 보고 입력하는 웹사이트입니다.
협력사가 매주 엑셀로 일정을 보내고 공무팀이 다시 취합하던 작업을 없애기 위해 만들었습니다.

- 무료 플랜으로 운영 (Cloudflare Pages 대역폭 무제한 + D1 읽기 하루 500만 건)
- 설치할 프로그램 없음 — 협력사는 링크만 받아서 스마트폰·PC 브라우저로 사용
- 서버 코드는 Cloudflare Pages Functions(`functions/api/*.js`), 데이터는 D1(SQLite)

---

## 1. 폴더 구조

```
공무팀_협력사_공유웹사이트/
├─ public/                     ← 화면(정적 파일)
│  ├─ index.html
│  ├─ styles.css               다크모드·반응형 스타일
│  ├─ core.js                  날짜/필터/CSV 등 순수 함수
│  ├─ app.js                   화면 동작
│  └─ _headers                 보안 헤더
├─ functions/api/              ← 서버 API (Pages Functions)
│  ├─ _utils.js                공통 함수(PIN 확인, 응답 형식)
│  ├─ health.js                배포 상태 확인
│  ├─ auth.js                  PIN 확인
│  ├─ notices.js               공지 CRUD
│  ├─ schedules.js             공사일정 CRUD
│  └─ companies.js             협력업체 목록 관리
├─ schema.sql                  D1 테이블 + 예시 데이터
├─ wrangler.toml               배포 설정 (D1 연결)
├─ package.json                배포 명령 모음
├─ DEPLOY_GUIDE.md             ★ 비개발자용 배포 가이드 (이것부터 보세요)
└─ README.md
```

배포는 **DEPLOY_GUIDE.md** 를 순서대로 따라 하면 됩니다. (약 20~30분, 한 번만)

---

## 2. 기능

### 공지사항 / 공유사항
- 상단 고정 공지(📌) + 일반 공지, 최신순
- 관리자 PIN 확인 후 등록·수정·고정·삭제
- 예시: 특수건강진단 제출, 산안비 정산 양식, 동절기 안전 수칙

### 협력업체 공사일정
- 필터: **전체 / 이번 주 / 오늘**, 업체별, 상태별, 검색어(업체·공사명·위치·담당자·비고)
- 등록 항목: 업체명 · 공사명/현장명 · 작업 위치 · 작업 기간 · 주요 작업 내용 · 현장 담당자/연락처 · 상태 · 비고
- 상태: `예정 / 진행중 / 완료 / 보류` — 표·카드에서 바로 변경
- **CSV 내보내기**: 현재 필터에 걸린 일정을 UTF-8 BOM CSV로 즉시 다운로드 (엑셀에서 한글 안 깨짐)
- 업체명은 목록에서 고르거나 직접 입력 (처음 입력한 업체는 목록에 자동 추가)
- 업체 목록 관리(추가·삭제)는 관리자 PIN 필요

### 화면
- PC: 표 / 모바일: 카드형 자동 전환
- 다크 모드 자동(시스템 설정) + 우측 상단 🌙 버튼으로 수동 전환
- 인쇄용 스타일 포함, 1분마다 자동 새로고침

### 권한 (PIN 두 종류)
| PIN | 환경변수 | 용도 | 없을 때 |
|---|---|---|---|
| 관리자 PIN | `ADMIN_PIN` | 공지 등록/수정/삭제, 업체 목록 관리 | 기본값 `1234` 사용 (배포 후 꼭 변경) |
| 현장 공유 코드 | `TEAM_PIN` | 일정 등록/수정/삭제 | 설정 안 하면 누구나 입력 가능 |

관리자 PIN은 일정 수정에도 쓸 수 있습니다. 현장 공유 코드는 공지에는 쓸 수 없습니다.

---

## 3. API 요약

| 메서드 | 경로 | 설명 | 권한 |
|---|---|---|---|
| GET | `/api/health` | D1 연결·PIN 설정 상태 | - |
| GET | `/api/notices` | 공지 목록 | - |
| POST | `/api/notices` | 공지 등록 | 관리자 |
| PATCH | `/api/notices?id=` | 공지 수정(고정 포함) | 관리자 |
| DELETE | `/api/notices?id=` | 공지 삭제 | 관리자 |
| GET | `/api/schedules?from=&to=&company=&status=&q=&limit=` | 일정 목록 | - |
| POST | `/api/schedules` | 일정 등록 | 공유 코드/관리자 |
| PATCH | `/api/schedules?id=` | 일정 수정·상태 변경 | 공유 코드/관리자 |
| DELETE | `/api/schedules?id=` | 일정 삭제 | 공유 코드/관리자 |
| GET | `/api/companies` | 업체 목록 | - |
| POST | `/api/companies` | 업체 추가 | 관리자 |
| PATCH | `/api/companies?id=` | 업체 수정 | 관리자 |
| DELETE | `/api/companies?id=` | 업체 삭제 | 관리자 |
| POST | `/api/auth` | PIN 확인 (`{pin, role}`) | - |

PIN은 요청 헤더로 보냅니다: `x-admin-pin: 1234`, `x-team-pin: gumi2026`.
`/api/schedules?from=2026-12-14&to=2026-12-20` 처럼 기간이 겹치는 일정만 받을 수 있습니다.

---

## 4. 데이터베이스

- `notices` — 공지 (제목, 내용, 고정 여부, 작성자, 작성/수정 시각)
- `schedules` — 공사일정 (업체, 공사명, 위치, 시작/종료일, 작업내용, 담당자, 연락처, 상태, 비고)
  - `end_date >= start_date` 제약, 상태는 4가지 값만 허용
- `companies` — 업체 목록 (선택지)

`schema.sql` 은 여러 번 실행해도 안전합니다(`IF NOT EXISTS` / `INSERT OR IGNORE`).
예시 데이터는 실제 운영 전에 지우거나 내용을 바꿔 쓰세요.

---

## 5. 보안 메모

- PIN은 서버 환경변수에만 있고 화면으로 내려가지 않습니다. 비교는 길이·문자 단위 상수 시간 비교입니다.
- 모든 사용자 입력은 화면에서 `textContent` 로만 출력해 스크립트 삽입(XSS)을 막습니다.
- CSV 내보내기 시 `=`, `+`, `-`, `@` 로 시작하는 값은 수식 실행을 막기 위해 앞에 `'` 를 붙입니다.
- 민감한 정보(개인정보, 계약금액 등)는 이 사이트에 올리지 마세요. 링크를 아는 사람은 누구나 열람할 수 있습니다.
- 배포 후 `ADMIN_PIN` 을 반드시 바꾸고, 필요하면 Cloudflare Access(무료 50명)로 한 번 더 잠글 수 있습니다.

---

## 6. 검증 결과

- JS 구문 검사: `node --check` (functions 6개, public 3개) 통과
- `schema.sql`: SQLite 3.46 에서 실행 + 제약조건·인덱스·샘플 데이터 확인
- API 핸들러: 실제 SQLite 파일에 붙인 모의 D1 로 GET/POST/PATCH/DELETE 권한·검증·응답 확인
- 화면: jsdom 으로 렌더링·필터·CSV 동작 확인

자세한 검증 내역은 전달 시 함께 안내한 검증 로그를 참고하세요.
