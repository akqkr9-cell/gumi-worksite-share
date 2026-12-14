# 배포 가이드 — 처음 해도 그대로 따라 하면 됩니다

이 문서는 **프로그래밍을 하지 않아도** 이 사이트를 인터넷에 올릴 수 있도록 만든 안내서입니다.
명령어는 모두 **복사 → 붙여넣기** 로 실행합니다.

> 받으신 파일이 `공무팀_협력사_공유웹사이트.zip` 이라면 먼저 압축을 풀어 주세요.
> 폴더 안의 `DEPLOY_GUIDE.md`(이 문서)를 열어 두고 순서대로 따라 하면 됩니다.

- 준비물: 인터넷 되는 PC, 이 폴더, Cloudflare 계정(무료), 신용카드(등록하지 않습니다)
- 걸리는 시간: **처음 한 번 25~40분** (대부분 기다리는 시간)
- 비용: **0원** (Cloudflare Pages 무료 + D1 무료 한도)

> 순서 요약
> ① Cloudflare 가입 → ② 데이터베이스(D1) 만들기 → ③ 설정 파일에 ID 붙여넣기 →
> ④ 스키마(표) 만들기 → ⑤ 사이트 올리기 → ⑥ PIN 정하기 → ⑦ 확인 → ⑧ 협력사에 링크 공유

---

## 0. 먼저 알아둘 세 가지만

| 말 | 뜻 |
|---|---|
| **Pages** | 이 사이트가 올라가는 무료 웹 호스팅. 주소는 `https://이름.pages.dev` |
| **D1** | 공지와 일정이 저장되는 데이터베이스(SQLite). 표 3개(`notices`, `schedules`, `companies`) |
| **PIN** | 관리자 PIN(공지 작성) / 현장 공유 코드(일정 입력). 다른 사람이 함부로 고치지 못하게 하는 잠금장치 |

---

## 1단계. Cloudflare 가입 (5분)

1. <https://dash.cloudflare.com/sign-up> 접속
2. 이메일 + 비밀번호 입력 → **Create Account**
3. 받은 메일에서 **Verify email** 클릭
4. 로그인 후 왼쪽 메뉴에서 **Workers & Pages** 를 찾습니다.
   (최근 화면에서는 **Compute (Workers)** 로 보일 수 있습니다. 같은 메뉴입니다.)

> 도메인을 살 필요 없습니다. `pages.dev` 주소를 무료로 받습니다.

---

## 2단계. 데이터베이스(D1) 만들기 (3분)

1. 왼쪽 메뉴에서 **Storage & Databases → D1 SQL Database** (또는 **D1**) 클릭
2. **Create database** (또는 **Create**) 클릭
3. 이름에 `gumi-worksite` 입력 → **Create**
4. 만들어진 화면에서 **Database ID** 를 복사합니다.
   `a1b2c3d4-5678-90ab-cdef-1234567890ab` 처럼 생긴 긴 문자열입니다.

> 이 ID는 나중에 다시 볼 수 있습니다. D1 → `gumi-worksite` 를 누르면 상단에 표시됩니다.

---

## 3단계. 설정 파일에 ID 붙여넣기 (2분)

1. 이 폴더의 `wrangler.toml` 파일을 메모장(Windows) 또는 텍스트편집기(Mac)로 엽니다.
2. 아래 줄을 찾습니다.

```toml
database_id = "여기에_D1_database_id_붙여넣기"
```

3. 따옴표 안을 2단계에서 복사한 ID로 바꾸고 저장합니다.

```toml
database_id = "a1b2c3d4-5678-90ab-cdef-1234567890ab"
```

> `database_name` 은 `gumi-worksite` 그대로 두세요. (2단계에서 만든 이름과 같습니다)

---

## 4단계. 명령어 도구 준비 (10분, 한 번만)

사이트를 올리려면 `wrangler` 라는 Cloudflare 공식 도구가 필요합니다. Node.js만 설치하면 `npx` 명령으로 바로 씁니다.

### 4-1. Node.js 설치
1. <https://nodejs.org/ko> 접속 → **LTS** 버전 다운로드 → 설치 (계속 "다음")
2. 설치 확인: 아래를 열고 명령을 입력합니다.
   - **Windows**: 시작 메뉴 → `PowerShell` 검색 → 실행
   - **Mac**: Spotlight(⌘+Space) → `터미널` 입력 → 실행

```bash
node -v
```

`v20.11.0` 처럼 숫자가 나오면 성공입니다. (18 이상이면 됩니다)

### 4-2. 이 폴더로 이동
다운로드한 폴더 경로에 맞게 입력합니다. **따옴표를 꼭 붙이세요** (한글·공백 폴더 때문에 필요).

```bash
# Windows 예시
cd "$HOME\Downloads\공무팀_협력사_공유웹사이트"
```
```bash
# Mac 예시
cd ~/Downloads/공무팀_협력사_공유웹사이트
```

폴더가 압축(zip) 상태라면 먼저 풀어 주세요. 압축을 풀면 `공무팀_협력사_공유웹사이트` 폴더 안에 `wrangler.toml`, `public`, `functions` 가 보여야 합니다.

확인:

```bash
ls
```
```bash
# Windows PowerShell
dir
```

`DEPLOY_GUIDE.md  functions  package.json  public  schema.sql  wrangler.toml` 이 보이면 정상입니다.

### 4-3. Cloudflare 로그인

```bash
npx wrangler login
```

- 처음 실행하면 `Need to install the following packages: wrangler@... Ok to proceed? (y)` 라고 물어봅니다 → **y** 입력 후 Enter
- 브라우저가 열리면 Cloudflare 계정으로 로그인 → **Allow** 클릭
- 터미널에 `Successfully logged in` 이 나오면 완료

---

## 5단계. 데이터베이스 표 만들기 (2분)

`schema.sql` 을 D1에 넣습니다. 예시 데이터(공지 4개, 일정 8개)도 함께 들어갑니다.

```bash
npx wrangler d1 execute gumi-worksite --remote --file=./schema.sql
```

- 중간에 `Ok to proceed?` → **y**
- 마지막에 `Executed ... commands` 가 나오면 성공

> **명령이 어렵다면 대시보드로도 됩니다**
> D1 → `gumi-worksite` → **Console** 탭 → `schema.sql` 내용을 모두 복사해 붙여넣고 **Execute**.
> (파일이 길어 붙여넣기가 안 되면 명령어 방식을 권장합니다)

---

## 6단계. 사이트 올리기 (3분)

```bash
npx wrangler pages deploy public --project-name gumi-worksite-share
```

- 처음 실행하면 프로젝트를 새로 만들지 물어봅니다 → **Enter**(기본값 `gumi-worksite-share`)
- **중요**: 반드시 `wrangler.toml`·`functions` 폴더가 있는 **이 폴더에서** 실행해야 합니다.
  (`public` 폴더 안으로 들어가서 실행하면 서버 기능이 빠집니다)
- 마지막에 아래처럼 주소가 나옵니다. **이 주소를 적어 두세요.**

```
Deployment complete! Take a peek over at https://gumi-worksite-share.pages.dev
```

> 배포 폴더를 물어보면 `public` 을 입력합니다.
> 이미 만든 프로젝트에 다시 올릴 때도 같은 명령을 쓰면 됩니다.

---

## 7단계. PIN 정하기 (중요, 5분)

지금 상태로는 관리자 PIN이 기본값 `1234` 이고, 현장 공유 코드가 없어서 **주소를 아는 사람은 누구나 일정을 입력할 수 있습니다.** 아래에서 바꿉니다.

1. Cloudflare 대시보드 → **Workers & Pages** → `gumi-worksite-share` 클릭
2. **Settings** 탭 → **Variables and Secrets** (또는 **Environment variables**)
3. **Add** 를 눌러 두 개를 추가합니다. **Production** 과 **Preview** 둘 다에 넣으세요.

| Variable name | 예시 값 | Type | 설명 |
|---|---|---|---|
| `ADMIN_PIN` | `730941` | Secret(또는 Text) | 공무팀만 아는 관리자 PIN |
| `TEAM_PIN` | `gumi2026` | Secret(또는 Text) | 협력사에 알려 줄 현장 공유 코드 |

4. **Save** → 위쪽 **Deployments** 탭 → 가장 최근 배포의 `⋯` → **Retry deployment**
   (환경변수는 새 배포부터 적용됩니다)
5. 또는 터미널에서 다시 `npx wrangler pages deploy public --project-name gumi-worksite-share` 를 실행해도 됩니다.

> **TIP** — 현장 공유 코드를 비워 두면 협력사가 코드 없이 바로 입력합니다. 편하지만 외부인이 링크를 알면 고칠 수 있으니, 처음에는 `TEAM_PIN` 을 꼭 넣는 것을 권합니다.
> PIN은 언제든 같은 화면에서 바꿀 수 있습니다. PIN을 잊으면 여기서 새 값으로 바꾸면 됩니다.

---

## 8단계. 동작 확인 (2분)

### 8-1. 서버 상태
브라우저에서 `https://내주소.pages.dev/api/health` 를 엽니다.

```json
{"ok":true,"service":"gumi-worksite-share","time":"2026-12-14 21:10","db":"ok","notices":4,"schedules":8,"adminPinDefault":false,"teamPinRequired":true}
```

- `"db":"ok"` → 데이터베이스 연결 성공
- `"adminPinDefault":false` → 관리자 PIN을 바꿨습니다
- `"teamPinRequired":true` → 현장 공유 코드가 켜졌습니다
- `db` 가 `unbound`/`error` 이면 → **9장 문제 해결** 참고

### 8-2. 화면
`https://내주소.pages.dev` 접속 →
1. 공지 4개(📌 고정 3개)가 보이는지
2. 일정 8건이 표로 보이는지 (휴대폰에서는 카드로 보입니다)
3. **이번 주** 버튼을 눌러 필터가 되는지
4. **CSV 내보내기** 로 파일이 받아지는지 (엑셀에서 열어 한글 확인)
5. 오른쪽 위 **관리자** → 관리자 PIN 입력 → **+ 공지 등록** 이 나타나는지
6. **+ 일정 등록** 으로 테스트 일정 하나를 넣고, 상태를 `진행중` 으로 바꿔 보기

모두 되면 배포 끝입니다. 테스트로 넣은 일정은 **수정 → 삭제** 로 지우세요.

---

## 9. 문제 해결

| 증상 | 원인 | 해결 |
|---|---|---|
| `/api/health` 에서 `"db":"unbound"` | D1 연결이 안 됨 | `wrangler.toml` 의 `database_id` 확인 → 다시 `npx wrangler pages deploy public --project-name gumi-worksite-share`. 또는 대시보드 → Settings → **Bindings**(또는 Functions → D1) 에서 Variable name `DB`, D1 database `gumi-worksite` 추가 후 재배포 |
| `no such table: notices` | 스키마 미실행 | 5단계(`--file=./schema.sql`) 다시 실행 |
| 화면에 "API 서버(functions)를 찾을 수 없습니다" | functions 폴더가 빠진 채 배포됨 | 이 폴더 **루트**에서 `npx wrangler pages deploy public --project-name gumi-worksite-share` 실행 (public 폴더 안에서 실행하면 안 됩니다) |
| 사이트가 하얗게 나옴 | 배포 폴더 오류 | 대시보드 → Settings → Build → **Build output directory** 가 `public` 인지 확인 |
| `npx` 가 안 됨 / `wrangler: not found` | Node.js 미설치 | 4단계 다시, 설치 후 **터미널을 새로 열기** |
| `You are not authenticated` | 로그인 만료 | `npx wrangler login` 다시 |
| 공지 등록이 안 됨 | 관리자 PIN 불일치 | 대시보드에서 `ADMIN_PIN` 확인/변경 후 재배포 |
| 협력사가 일정을 못 넣음 | `TEAM_PIN` 불일치 | 협력사에 코드를 다시 알려 주거나, 대시보드에서 코드 변경 |
| CSV에서 한글이 깨짐 | 엑셀 설정 | 파일을 더블클릭하지 말고 엑셀 → **데이터 → 텍스트/CSV** 로 열기 (BOM 포함 파일이라 대부분 정상) |
| 500 오류 | 서버 코드 오류 | `npx wrangler pages deployment tail` 로 로그 확인 |
| PIN을 잊음 | - | 대시보드 → Settings → Variables and Secrets 에서 변경 → 재배포 |

로그 보기(문제 원인 파악):

```bash
npx wrangler pages deployment tail
```

---

## 10. 사용법 (배포 후)

### 공무팀 — 공지 올리기
1. 오른쪽 위 **관리자** → 관리자 PIN 입력
2. **+ 공지 등록** → 제목·내용 입력
3. 계속 위에 두려면 **📌 상단 고정** 체크
4. 수정/고정 해제/삭제는 각 공지 오른쪽 아래 버튼

### 공무팀 — 업체 목록 관리
관리자 모드에서 일정 영역의 **업체 관리** → 업체 추가/삭제.
일정 등록 화면에서 `＋ 직접 입력` 으로 새 업체를 넣어도 목록에 자동 추가됩니다.

### 협력사 — 일정 입력 (30초)
1. 받은 링크 접속 (앱 설치 없음, 휴대폰 가능)
2. **+ 일정 등록**
3. 업체 선택 → 공사명 → 위치 → 시작/종료일 → 작업 내용 → 담당자/연락처
4. **저장** → 처음 한 번만 현장 공유 코드 입력
5. 현장에서 상황이 바뀌면 **상태**만 `진행중 / 완료 / 보류` 로 변경

### 공무팀 — 엑셀로 받기
필터(**이번 주** 등)를 고른 뒤 **CSV 내보내기** → 다운로드 폴더에 `공사일정_오늘날짜.csv`.
엑셀에서 열면 상태·업체·공사명·위치·기간·작업내용·담당자·연락처·비고 순서로 나옵니다.

### 협력사에 보낼 안내 문자(예시)

> [영남에너지서비스 구미 공무팀] 주간 공사일정을 아래 사이트에서 직접 입력해 주세요.
> https://gumi-worksite-share.pages.dev
> · 일정 등록 시 현장 공유 코드: gumi2026
> · 매주 금요일 17시까지 다음 주 일정 등록
> · 현장 상황 변경 시 상태(진행중/완료/보류) 수정
> · 문의: 공무팀 담당자

### 휴대폰 홈 화면에 추가(선택)
- 아이폰: 사파리에서 접속 → 공유 → **홈 화면에 추가**
- 안드로이드: 크롬에서 접속 → ⋮ → **홈 화면에 추가**

---

## 11. 예시 데이터 지우기

운영을 시작하기 전에 샘플 공지·일정을 지우려면:

D1 → `gumi-worksite` → **Console** 에서 실행:

```sql
DELETE FROM schedules;
DELETE FROM notices;
-- 업체 이름도 실제 협력사로 바꾸려면
DELETE FROM companies;
INSERT INTO companies (name) VALUES ('○○건설'), ('△△건설');
```

또는 터미널에서:

```bash
npx wrangler d1 execute gumi-worksite --remote --command="DELETE FROM schedules; DELETE FROM notices;"
```

---

## 12. 백업과 복구

**백업 (월 1회 권장)** — 파일 하나로 저장됩니다.

```bash
npx wrangler d1 export gumi-worksite --remote --output=backup-2026-12-14.sql
```

**복구**

```bash
npx wrangler d1 execute gumi-worksite --remote --file=./backup-2026-12-14.sql
```

> 대시보드 D1 화면의 **Export** 버튼으로도 백업할 수 있습니다.

---

## 13. 무료 한도와 비용

| 항목 | 무료 한도 | 이 사이트 사용량(협력사 4~10곳 기준) |
|---|---|---|
| Pages 요청/대역폭 | 무제한 | 여유 |
| Pages 빌드 | 월 500회 | 배포할 때만 사용 |
| D1 읽기 | 하루 500만 행 | 하루 수천 행 |
| D1 쓰기 | 하루 10만 행 | 하루 수십 행 |
| D1 저장공간 | 5GB | 수 MB |

**결론: 이 사용 규모에서는 계속 0원입니다.** 카드 등록도 필요 없습니다.

---

## 14. (선택) 더 안전하게 — Cloudflare Access

링크를 아는 사람만 보게 하고 싶다면, Cloudflare **Zero Trust → Access** 로 이메일 인증을 붙일 수 있습니다(무료 50명까지).
협력사 담당자 이메일을 등록하면, 그 사람만 사이트에 들어올 수 있습니다.

> 설정: Zero Trust → Access → Applications → **Add an application → Self-hosted** → 도메인 `gumi-worksite-share.pages.dev` → 정책(Policy)에 허용할 이메일 목록 추가.
> 협력사가 여러 명이고 이메일 확인이 어렵다면, 지금처럼 **현장 공유 코드** 방식이 더 간편합니다.

---

## 15. (선택) GitHub로 자동 배포

파일을 고칠 때마다 명령어를 치기 싫다면:

1. GitHub에 새 저장소(Private 가능)를 만들고 이 폴더를 올립니다
2. Cloudflare → Workers & Pages → **Create** → **Pages** → **Connect to Git** → 저장소 선택
3. Build settings
   - Framework preset: **None**
   - Build command: (비움)
   - Build output directory: **public**
4. **Save and Deploy**
5. 이후 Settings → **Functions → D1 database bindings** 에서 Variable name `DB`, D1 database `gumi-worksite` 지정, Variables에 PIN 추가
6. 파일을 고쳐 GitHub에 올리면 자동으로 다시 배포됩니다

> 명령어 방식(`npx wrangler pages deploy public --project-name gumi-worksite-share`)이 더 단순하므로, 처음에는 그쪽을 권합니다.
