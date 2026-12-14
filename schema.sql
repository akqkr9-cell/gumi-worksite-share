-- ============================================================================
--  영남에너지서비스 구미 사업장 · 공무팀 / 협력사 공유 보드
--  Cloudflare D1(SQLite) 스키마 + 예시 데이터
--
--  사용법 (둘 중 하나)
--   1) 터미널:  npx wrangler d1 execute gumi-worksite --remote --file=./schema.sql
--   2) 대시보드: Cloudflare > D1 > gumi-worksite > Console 에 이 파일 내용을 붙여넣고 실행
--
--  * 여러 번 실행해도 안전합니다(CREATE ... IF NOT EXISTS / INSERT OR IGNORE).
--  * 처음부터 다시 만들려면 아래 DROP 3줄의 주석(--)을 풀고 실행하세요.
--    (기존 데이터가 모두 지워집니다.)
-- ----------------------------------------------------------------------------
-- DROP TABLE IF EXISTS schedules;
-- DROP TABLE IF EXISTS notices;
-- DROP TABLE IF EXISTS companies;
-- ============================================================================

-- (PRAGMA foreign_keys 는 D1 에서 지원이 제한적이고, 외래키 제약을 쓰지 않으므로 생략합니다)

-- ---------------------------------------------------------------------------
-- 1. 공지사항 / 공유사항
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notices (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT    NOT NULL,
  body       TEXT    NOT NULL DEFAULT '',
  pinned     INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
  author     TEXT    NOT NULL DEFAULT '공무팀',
  created_at TEXT    NOT NULL DEFAULT (datetime('now', '+9 hours')),
  updated_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_notices_pinned ON notices(pinned DESC, created_at DESC);

-- ---------------------------------------------------------------------------
-- 2. 협력업체 공사일정
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS schedules (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  company    TEXT    NOT NULL,
  title      TEXT    NOT NULL,
  location   TEXT    NOT NULL DEFAULT '',
  start_date TEXT    NOT NULL CHECK (start_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  end_date   TEXT    NOT NULL CHECK (end_date   GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  work_desc  TEXT    NOT NULL DEFAULT '',
  manager    TEXT    NOT NULL DEFAULT '',
  contact    TEXT    NOT NULL DEFAULT '',
  status     TEXT    NOT NULL DEFAULT '예정' CHECK (status IN ('예정', '진행중', '완료', '보류')),
  note       TEXT    NOT NULL DEFAULT '',
  created_at TEXT    NOT NULL DEFAULT (datetime('now', '+9 hours')),
  updated_at TEXT,
  CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_schedules_dates   ON schedules(start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_schedules_company ON schedules(company);
CREATE INDEX IF NOT EXISTS idx_schedules_status  ON schedules(status);

-- ---------------------------------------------------------------------------
-- 3. 협력업체 목록 (일정 등록 화면의 업체 선택지)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS companies (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL UNIQUE,
  manager    TEXT    NOT NULL DEFAULT '',
  contact    TEXT    NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TEXT    NOT NULL DEFAULT (datetime('now', '+9 hours'))
);

-- ============================================================================
--  예시 데이터 (실제 운영 전에 지우거나 내용을 바꿔 쓰세요)
-- ============================================================================

INSERT OR IGNORE INTO companies (id, name, manager, contact, sort_order) VALUES
  (1, '대건엔지니어링', '김대중', '', 10),
  (2, '제일산업', '박상호', '', 20),
  (3, '성도산업', '박일하', '', 30),
  (4, '나라건설', '윤성우', '', 40);

INSERT OR IGNORE INTO notices (id, title, body, pinned, author, created_at) VALUES
  (1, '협력사 특수건강진단 제출 안내 (12/24 마감)',
      '대상: 구미 사업장에서 유해인자 취급 작업에 종사하는 협력사 인원 전체' || char(10) ||
      '제출 서류: 배치전 검진 결과, 배치후 정기검진 결과(유해인자별 주기 확인)' || char(10) ||
      '제출 기한: 2026-12-24(목) 17:00까지 공무팀 제출' || char(10) ||
      '미제출 시 현장 출입이 제한될 수 있습니다. 관리표 양식은 공무팀에 요청하세요.',
      1, '공무팀', '2026-12-12 09:10'),
  (2, '산업안전보건관리비(산안비) 정산 양식 및 사용 기준',
      '정산서 제출: 매월 25일까지 (이번 달은 12/24)' || char(10) ||
      '사용 기준: 재해예방 목적 외 품목은 불인정됩니다. 우의·작업복 등은 지급 대상과 목적을 확인한 뒤 집행하세요.' || char(10) ||
      '증빙: 세금계산서, 사진, 지급대장을 함께 첨부해야 정산이 처리됩니다.',
      1, '공무팀', '2026-12-12 09:20'),
  (3, '동절기 현장 안전 수칙',
      '1) 결빙 구간 통행 금지 및 미끄럼 방지 매트 설치' || char(10) ||
      '2) 용접·화기 작업 시 화재감시자 배치, 소화기 상시 비치' || char(10) ||
      '3) 5℃ 이하 콘크리트 타설 시 보온 양생 조치' || char(10) ||
      '4) 한파특보 시 고소작업 중지 및 작업 전 안전점검 실시',
      1, '공무팀', '2026-12-13 08:40'),
  (4, '주간 공사일정은 매주 금요일 17시까지 등록',
      '다음 주 일정을 매주 금요일 17:00까지 이 사이트에 등록해 주세요. 엑셀 취합은 더 이상 받지 않습니다.' || char(10) ||
      '현장에서 변경이 생기면 당일 안으로 상태(진행중/보류/완료)를 바꿔 주세요.',
      0, '공무팀', '2026-12-13 09:00');

INSERT OR IGNORE INTO schedules
  (id, company, title, location, start_date, end_date, work_desc, manager, contact, status, note) VALUES
  (1, '대건엔지니어링', '구미 1공장 배관 교체', '경북 구미시 산동읍 ○○로 12', '2026-12-14', '2026-12-19',
      '노후 배관 20m 교체, 플랜지 용접', '김대중', '010-0000-0001', '진행중', '12/16 야간작업 있음'),
  (2, '대건엔지니어링', '밸브실 방수 보수', '경북 구미시 산동읍 ○○로 12 (B동 밸브실)', '2026-12-21', '2026-12-23',
      '밸브실 내부 방수 및 도장', '김대중', '010-0000-0001', '예정', ''),
  (3, '제일산업', '굴착 복구 및 아스콘 포장', '구미시 임수동 현장 진입로', '2026-12-15', '2026-12-18',
      '배관 매설 후 복구, 아스콘 30㎡ 포장', '박상호', '010-0000-0002', '예정', '장비 반입 12/15 오전'),
  (4, '제일산업', '울타리 설치', '구미시 임수동 현장', '2026-12-14', '2026-12-14',
      '안전 펜스 설치 및 경고 표지 부착', '박상호', '010-0000-0002', '완료', ''),
  (5, '성도산업', '도장 보수 (옥외 배관)', '경북 구미시 공단동 ○○로 45', '2026-12-16', '2026-12-24',
      '옥외 노출 배관 방청 도장, 총 120m', '박일하', '010-0000-0003', '예정', '기상에 따라 순연 가능'),
  (6, '성도산업', '안전점검 지적사항 보수', '경북 구미시 공단동 ○○로 45', '2026-12-12', '2026-12-15',
      '난간 보강, 미끄럼 방지 테이프 재시공', '박일하', '010-0000-0003', '진행중', ''),
  (7, '나라건설', '정기 안전점검', '경북 구미시 전 사업장', '2026-12-18', '2026-12-18',
      '월간 안전점검 및 사진 기록', '윤성우', '010-0000-0004', '예정', ''),
  (8, '나라건설', '배관 지지대 보강', '경북 구미시 산동읍 ○○로 12 (C동)', '2026-12-22', '2026-12-30',
      '지지대 12개소 교체 및 용접', '윤성우', '010-0000-0004', '보류', '자재 입고 지연');
