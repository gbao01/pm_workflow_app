# subPM — Vòng lặp hằng ngày (Kế hoạch 1/3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mỗi ngày làm việc lúc 9:00 ICT, bot đăng nhắc việc (task hạn hôm nay + task trễ) vào group Google Chat của từng dự án. Lúc 17:00 ICT, bot gửi PM một báo cáo tổng hợp qua tin nhắn riêng. PM cấu hình mọi thứ trên web.

**Architecture:** Một app Next.js trên Vercel. cron-job.org gọi `POST /api/cron/tick`. Route này trả 202 ngay, rồi chạy job ở nền bằng `after()`. Job đọc Backlog REST API, ghi lại trạng thái vào Postgres (`cron_runs`, `reminders`, `reports`) và gửi tin qua Google Chat API dưới danh nghĩa Chat app (service account). PM đăng nhập Google để vào trang Cài đặt và Báo cáo.

**Tech Stack:** Next.js 15 (App Router, TypeScript), Drizzle ORM + Postgres (Neon; test dùng PGlite), Auth.js v5 (Google), `googleapis` (Chat API), `@anthropic-ai/sdk`, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-03-pm-subpm-agents-design.md` (bản trong project pm_tool: `specs/2026-12-03-pm-subpm-agents-design.md`). Kế hoạch này làm luồng ② và ⑤, mục 8.1 và 8.2, các phần 9–12 cần cho hai luồng đó. Luồng ③④ thuộc Kế hoạch 2, luồng ① thuộc Kế hoạch 3.

## Global Constraints

- Múi giờ: `Asia/Ho_Chi_Minh` (ICT, UTC+7). Mọi "hôm nay" đều tính theo ICT, dạng chuỗi `YYYY-MM-DD`.
- Mốc chạy: morning 9:00, report 17:00, thứ 2–6. Ngày nghỉ do PM nhập tay.
- Mỗi (scope, mốc, ngày) chỉ chạy thành công **một lần**. Scope là project key, riêng báo cáo tổng hợp dùng scope `digest`.
- `/api/cron/tick` phải trả lời trong < 30 giây (giới hạn của cron-job.org). Phần việc thật chạy trong `after()`. Các route đặt `export const maxDuration = 60` để chạy được cả trên Vercel Hobby.
- **Không** dùng Vercel cron (không có mục `crons` trong `vercel.json`).
- Chỉ email trong `PM_EMAIL` được đăng nhập web.
- Toàn bộ chữ hiển thị cho người dùng viết bằng tiếng Việt.
- Backlog API key nhập qua trang Cài đặt và lưu mã hoá AES-256-GCM bằng `ENCRYPTION_KEY` (32 byte, base64). Claude key và Google service account để trong biến môi trường.
- Một dự án lỗi không được chặn các dự án khác.
- Ánh xạ trạng thái mặc định: `Open`, `In Progress` → `open`, `Resolved` → `done`, `Closed` → `closed`. Tên lạ → `open`.

## Review Focus

1. Issue không có ngày hạn: không bao giờ bị nhắc là "hạn hôm nay" hay "trễ". (Task 4)
2. Task chưa assign, hoặc member chưa liên kết tài khoản Chat: vẫn hiện trong tin, ghi tên (hoặc "Chưa giao") và không tag, không làm hỏng tin. (Task 5)
3. cron-job.org gọi lại cùng mốc trong ngày: lượt thứ hai không đăng gì. Lượt trước lỗi thì lượt sau được chạy lại. (Task 2, Task 6)
4. API key Backlog sai hoặc Backlog lỗi ở một dự án: các dự án khác vẫn được đăng, và báo cáo 17h ghi rõ dự án lỗi. (Task 6, Task 7)
5. Dự án có hơn 100 issue mở: đọc đủ qua phân trang. (Task 3)

---

## Cấu trúc file

```
pm_tool/
  package.json, tsconfig.json, next.config.ts, vitest.config.ts, drizzle.config.ts, .env.example
  README.md                      # runbook cài đặt (Task 10)
  src/lib/env.ts                 # đọc + kiểm tra biến môi trường
  src/lib/time.ts                # ICT, mốc giờ, ngày làm việc
  src/lib/crypto.ts              # mã hoá API key
  src/db/schema.ts               # bảng Drizzle
  src/db/client.ts               # kết nối Neon / PGlite
  src/db/repo.ts                 # truy vấn dùng chung
  src/backlog/types.ts, client.ts
  src/domain/status.ts           # ánh xạ trạng thái
  src/domain/classify.ts         # dueToday / overdue / nhắc lần N
  src/domain/morning-message.ts  # soạn tin 9h
  src/domain/report.ts           # số liệu + soạn tin 17h
  src/chat/client.ts             # gửi tin Google Chat
  src/ai/summarize.ts            # Claude tóm tắt rủi ro
  src/jobs/deps.ts               # kiểu Deps cho job (DI để test)
  src/jobs/morning.ts, report.ts, tick.ts
  src/app/api/cron/tick/route.ts
  src/app/api/admin/run/route.ts
  src/auth.ts, src/middleware.ts
  src/app/(pm)/settings/...      # trang Cài đặt
  src/app/(pm)/reports/...       # trang Báo cáo
  tests/...                      # Vitest, đặt song song theo thư mục src
```

---

### Task 1: Khởi tạo dự án + tiện ích thời gian

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `vitest.config.ts`, `.env.example`, `.gitignore`, `src/lib/env.ts`, `src/lib/time.ts`
- Test: `tests/lib/time.test.ts`

**Interfaces:**
- Produces:
  - `type Slot = 'morning' | 'report'`
  - `ictDate(now: Date): string` → `YYYY-MM-DD` theo ICT
  - `resolveSlot(now: Date): Slot | null`: giờ ICT trong [8,11) → `morning`, trong [16,19) → `report`, còn lại `null`
  - `isWorkingDay(date: string, cfg: { workingDays: number[]; holidays: string[] }): boolean`. `workingDays` dùng 1=Thứ 2 … 7=Chủ nhật, mặc định `[1,2,3,4,5]`
  - `daysBetween(from: string, to: string): number` (to − from, tính theo ngày)
  - `env`: object đã kiểm tra, có các khoá `DATABASE_URL, AUTH_SECRET, AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET, PM_EMAIL, CRON_SECRET, ENCRYPTION_KEY, GOOGLE_SERVICE_ACCOUNT_JSON, ANTHROPIC_API_KEY, APP_URL`. Đọc lười (getter), để test không cần đủ biến.

- [ ] **Step 1:** `git init pm_tool`, tạo Next.js app (`npx create-next-app@15 pm_tool --ts --app --src-dir --no-tailwind --eslint`). Cài `vitest @vitest/coverage-v8 drizzle-orm drizzle-kit @neondatabase/serverless @electric-sql/pglite next-auth@beta googleapis @anthropic-ai/sdk zod`. Thêm script `"test": "vitest run"`.
- [ ] **Step 2: Viết test đang fail** `tests/lib/time.test.ts`:

```ts
expect(ictDate(new Date('2026-12-03T17:30:00Z'))).toBe('2026-12-04'); // 00:30 ICT
expect(resolveSlot(new Date('2026-12-03T02:00:00Z'))).toBe('morning'); // 9:00 ICT
expect(resolveSlot(new Date('2026-12-03T10:05:00Z'))).toBe('report');  // 17:05 ICT
expect(resolveSlot(new Date('2026-12-03T06:00:00Z'))).toBeNull();      // 13:00 ICT
const cfg = { workingDays: [1,2,3,4,5], holidays: ['2026-12-31'] };
expect(isWorkingDay('2026-12-05', cfg)).toBe(false); // thứ 7
expect(isWorkingDay('2026-12-31', cfg)).toBe(false); // ngày nghỉ
expect(isWorkingDay('2026-12-03', cfg)).toBe(true);
expect(daysBetween('2026-12-01', '2026-12-03')).toBe(2);
```

- [ ] **Step 3:** `npm test -- tests/lib/time.test.ts` → FAIL (module chưa có).
- [ ] **Step 4:** Viết `src/lib/time.ts` (dùng `Intl.DateTimeFormat` với `timeZone: 'Asia/Ho_Chi_Minh'`, không thêm thư viện) và `src/lib/env.ts` (zod).
- [ ] **Step 5:** `npm test` → PASS.
- [ ] **Step 6:** Commit `chore: scaffold next app + ICT time utils`.

---

### Task 2: Database, mã hoá, kho truy vấn

**Files:**
- Create: `src/db/schema.ts`, `src/db/client.ts`, `src/db/repo.ts`, `src/lib/crypto.ts`, `drizzle.config.ts`, `drizzle/` (migration sinh tự động)
- Test: `tests/lib/crypto.test.ts`, `tests/db/repo.test.ts`, `tests/helpers/db.ts` (tạo PGlite + chạy migration)

**Interfaces:**
- Produces, bảng (`schema.ts`):
  - `settings` (một dòng, id=1): `backlogSpaceUrl text`, `backlogApiKeyEnc text|null`, `workingDays int[]` mặc định `{1,2,3,4,5}`, `holidays text[]` mặc định `{}`, `pmChatUserId text|null`
  - `projects`: `id serial`, `backlogProjectKey text unique`, `backlogProjectId int`, `name text`, `chatSpaceName text` (vd `spaces/AAAA…`), `enabled bool` mặc định true, `statusMap jsonb` (`Record<string, StatusGroup>`, khoá là statusId dạng chuỗi)
  - `members`: `id serial`, `backlogUserId int unique`, `displayName text`, `chatUserId text|null` (vd `users/1234…`), `active bool`
  - `project_members`: `projectId`, `memberId`, `role text` (dev/tester/…), pk (projectId, memberId)
  - `cron_runs`: `scope text`, `slot text`, `date text`, `status text` ('running'|'success'|'failed'), `error text|null`, `updatedAt timestamptz`, unique (scope, slot, date)
  - `reminders`: `id serial`, `projectId`, `issueKey text`, `date text`, `attempt int`, `sentAt timestamptz`, `assigneeId int|null`
  - `reports`: `date text pk`, `digestText text`, `data jsonb` (`DailyReportData`, xem Task 7), `createdAt`
- Produces, kiểu: `type Project = typeof projects.$inferSelect`, `type Member = typeof members.$inferSelect`, `type Settings = typeof settings.$inferSelect` (export từ `schema.ts`).
- Produces, `crypto.ts`: `encrypt(plain: string): string`, `decrypt(token: string): string`. Định dạng `base64(iv).base64(tag).base64(ciphertext)`.
- Produces, `client.ts`: `type Db`, `getDb(): Db` (Neon HTTP driver theo `DATABASE_URL`).
- Produces, `repo.ts` (mọi hàm nhận `db: Db` làm tham số đầu):
  - `claimRun(db, scope, slot, date): Promise<boolean>`: trả `false` nếu đã có dòng `success` hoặc `running` mới hơn 10 phút. Ngược lại upsert `running` rồi trả `true`.
  - `finishRun(db, scope, slot, date, ok: boolean, error?: string): Promise<void>`
  - `getSettings(db)`, `updateSettings(db, patch)`, `getBacklogApiKey(db): Promise<string|null>` (giải mã)
  - `listEnabledProjects(db)`, `listMembers(db): Promise<Map<number /*backlogUserId*/, Member>>`
  - `lastReminder(db, projectId, issueKey): Promise<{ attempt: number; sentAt: Date } | null>`
  - `insertReminders(db, rows)`, `remindersOn(db, projectId, date)`
  - `saveReport(db, date, digestText, data)`, `getReport(db, date)`, `listReportDates(db)`

- [ ] **Step 1: Test đang fail**
  - `crypto.test.ts`: `decrypt(encrypt('abc'))==='abc'`. Hai lần encrypt cùng đầu vào cho ra chuỗi khác nhau. Token bị sửa thì `decrypt` ném lỗi.
  - `repo.test.ts`: `claimRun` lần 1 → true. `finishRun(...,true)` rồi `claimRun` → false. Sau khi `finishRun(...,false,'x')`, `claimRun` → true (được chạy lại). Dòng `running` cũ 11 phút → `claimRun` → true.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Viết schema, sinh migration (`npx drizzle-kit generate`), viết crypto (Node `crypto`, `aes-256-gcm`) và repo. Helper test dùng `drizzle-orm/pglite` cùng `migrate()`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: db schema, encryption, run-claim repo`.

---

### Task 3: Backlog client

**Files:**
- Create: `src/backlog/types.ts`, `src/backlog/client.ts`
- Test: `tests/backlog/client.test.ts` (giả lập `fetch` bằng `vi.fn`)

**Interfaces:**
- Produces:

```ts
interface BacklogIssue {
  id: number; issueKey: string; summary: string;
  dueDate: string | null;      // YYYY-MM-DD (cắt từ "2026-12-03T00:00:00Z")
  statusId: number; statusName: string;
  assigneeId: number | null; assigneeName: string | null;
  updated: string;             // ISO
  milestones: { id: number; name: string; releaseDueDate: string | null }[];
}
interface BacklogStatus { id: number; name: string }
interface BacklogUser { id: number; name: string; mailAddress: string | null }
class BacklogClient {
  constructor(baseUrl: string, apiKey: string, fetchFn?: typeof fetch)
  getProject(key: string): Promise<{ id: number; name: string }>
  listStatuses(key: string): Promise<BacklogStatus[]>
  listProjectUsers(key: string): Promise<BacklogUser[]>
  listIssues(q: { projectId: number; statusIds?: number[]; updatedSince?: string }): Promise<BacklogIssue[]>
}
class BacklogError extends Error { status: number }
```

- [ ] **Step 1: Test đang fail**
  - `listIssues` gọi `GET {base}/api/v2/issues` với `apiKey`, `projectId[]=`, `statusId[]=` (mỗi id một tham số), `count=100`, `offset=0`.
  - Trang đầu trả 100 issue, trang sau 30 → kết quả có 130 issue, đã gọi 2 lần (offset 0, 100). (Review Focus 5)
  - `dueDate: "2026-12-03T00:00:00Z"` → `'2026-12-03'`. `dueDate: null` → `null`. `assignee: null` → `assigneeId: null`.
  - HTTP 401 → ném `BacklogError` với `status === 401`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Viết client. `baseUrl` lấy từ `settings.backlogSpaceUrl`, vd `https://acme.backlog.com`.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: backlog api client`.

---

### Task 4: Phân loại task + ánh xạ trạng thái + nhắc lần N

**Files:**
- Create: `src/domain/status.ts`, `src/domain/classify.ts`
- Test: `tests/domain/status.test.ts`, `tests/domain/classify.test.ts`

**Interfaces:**
- Consumes: `BacklogIssue`, `BacklogStatus` (Task 3), `daysBetween` (Task 1)
- Produces:

```ts
type StatusGroup = 'open' | 'done' | 'closed';
type StatusMap = Record<string, StatusGroup>;
defaultStatusMap(statuses: BacklogStatus[]): StatusMap
statusIdsIn(map: StatusMap, group: StatusGroup): number[]
interface ClassifiedIssue { issue: BacklogIssue; kind: 'dueToday' | 'overdue'; daysLate: number }
classifyOpenIssues(issues: BacklogIssue[], today: string): ClassifiedIssue[]   // input đã lọc theo nhóm open
nextAttempt(prev: { attempt: number; sentAt: Date } | null, issueUpdated: Date): number
```

- [ ] **Step 1: Test đang fail**
  - `defaultStatusMap([{id:1,name:'Open'},{id:2,name:'In Progress'},{id:3,name:'Resolved'},{id:4,name:'Closed'},{id:9,name:'Chờ review'}])` → `{1:'open',2:'open',3:'done',4:'closed',9:'open'}`.
  - `classifyOpenIssues`, today `'2026-12-03'`: hạn `'2026-12-03'` → `dueToday`, daysLate 0. Hạn `'2026-12-01'` → `overdue`, daysLate 2. Hạn `'2026-12-05'` → bị loại. Hạn `null` → bị loại (Review Focus 1). Kết quả: overdue trước (daysLate giảm dần), sau đó dueToday.
  - `nextAttempt(null, x)` → 1. `nextAttempt({attempt:2, sentAt:T}, T−1h)` → 3 (chưa ai cập nhật task kể từ lần nhắc). `nextAttempt({attempt:2, sentAt:T}, T+1h)` → 1 (đã có phản hồi trên Backlog, đếm lại từ đầu).
- [ ] **Step 2:** FAIL. **Step 3:** Viết code. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: issue classification and reminder attempts`.

> Ghi chú cho Kế hoạch 2: khi bot bắt đầu ghi comment bằng API key của PM, chính comment đó sẽ làm `updated` thay đổi. Lúc đó "phản hồi" phải tính thêm từ bảng `messages`, không chỉ dựa vào `updated`.

---

### Task 5: Chat client + soạn tin 9h

**Files:**
- Create: `src/chat/client.ts`, `src/domain/morning-message.ts`
- Test: `tests/domain/morning-message.test.ts`, `tests/chat/client.test.ts`

**Interfaces:**
- Consumes: `ClassifiedIssue` (Task 4), `Member` (Task 2)
- Produces:

```ts
interface ChatSender {
  postToSpace(spaceName: string, text: string): Promise<void>;
  postToUserDm(userName: string, text: string): Promise<void>; // findDirectMessage rồi createMessage
}
createChatSender(serviceAccountJson: string): ChatSender      // scope https://www.googleapis.com/auth/chat.bot
interface ReminderLine { item: ClassifiedIssue; attempt: number }
buildMorningMessage(input: {
  projectName: string; today: string;
  lines: ReminderLine[]; members: Map<number, Member>;
}): string | null      // null khi lines rỗng → không đăng
```

- Định dạng tin (nội dung cố định):

```
📋 *Việc hôm nay — {projectName}* ({dd/MM})

{tag hoặc tên}
• {issueKey} {summary} — hạn hôm nay
• {issueKey} {summary} — ⚠️ trễ {n} ngày
• {issueKey} {summary} — ⚠️ trễ {n} ngày (nhắc lần {attempt})     ← chỉ khi attempt ≥ 2

Cập nhật tiến độ trên Backlog giúp mình nhé.
```

  - Nhóm theo người được assign. Thứ tự nhóm theo tên. Trong mỗi nhóm giữ thứ tự từ `classifyOpenIssues`.
  - Có `member.chatUserId` → dòng tiêu đề nhóm là `<users/…>` (mention). Không có → `{assigneeName}` (không tag). `assigneeId === null` → nhóm `Chưa giao`, đặt cuối. (Review Focus 2)
  - `summary` dài hơn 80 ký tự thì cắt và thêm `…`.

- [ ] **Step 1: Test đang fail** (so sánh chuỗi chính xác)
  - Hai người, một người có chatUserId, một người không, thêm một task chưa giao → đúng tiêu đề nhóm và đúng thứ tự.
  - `attempt: 2` → có hậu tố `(nhắc lần 2)`. `attempt: 1` → không có.
  - `lines: []` → `null`.
  - `client.test.ts`: dùng `chat` API giả. `postToUserDm('users/x', 't')` gọi `spaces.findDirectMessage({name:'users/x'})` rồi `spaces.messages.create({parent: <space>, requestBody:{text:'t'}})`.
- [ ] **Step 2:** FAIL. **Step 3:** Viết code. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: chat sender and morning message`.

---

### Task 6: Job nhắc việc 9h

**Files:**
- Create: `src/jobs/deps.ts`, `src/jobs/morning.ts`
- Test: `tests/jobs/morning.test.ts` (PGlite + Backlog giả + `ChatSender` giả)

**Interfaces:**
- Consumes: repo (Task 2), `BacklogClient` (Task 3), status/classify (Task 4), `buildMorningMessage`, `ChatSender` (Task 5)
- Produces:

```ts
interface Deps {
  db: Db;
  backlog: (apiKey: string, baseUrl: string) => Pick<BacklogClient, 'listIssues' | 'listStatuses' | 'getProject' | 'listProjectUsers'>;
  chat: ChatSender;
  now: () => Date;
}
interface ProjectRunResult { projectKey: string; status: 'sent' | 'empty' | 'skipped' | 'failed'; error?: string }
runMorning(deps: Deps, date: string): Promise<ProjectRunResult[]>
```

- Cách làm: với mỗi dự án đang bật, `claimRun(projectKey,'morning',date)` (false → `skipped`). Sau đó đọc issue trong nhóm `open` → phân loại → tính `attempt` cho task trễ (task hạn hôm nay luôn là 1) → soạn tin → đăng nếu khác null → `insertReminders` → `finishRun(ok)`. Mỗi dự án bọc trong try/catch riêng. Khi lỗi thì `finishRun(false, message)` và trả `failed`. Thiếu API key → mọi dự án `failed` với lỗi `'Chưa cấu hình Backlog API key'`.

- [ ] **Step 1: Test đang fail**
  - 2 dự án, Backlog của dự án A ném `BacklogError(401)` → A `failed`. B vẫn `sent`, chat nhận đúng 1 tin vào space của B. (Review Focus 4)
  - Gọi `runMorning` hai lần cùng ngày → lần 2 B là `skipped` và chat không nhận thêm tin. (Review Focus 3)
  - Hôm qua có reminder attempt 1 cho task trễ và task chưa được cập nhật → hôm nay tin có `(nhắc lần 2)` và bảng `reminders` có attempt 2.
  - Không có task cần nhắc → `empty`, không đăng tin, `cron_runs` ghi success.
- [ ] **Step 2:** FAIL. **Step 3:** Viết code. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: morning reminder job`.

---

### Task 7: Báo cáo 17h

**Files:**
- Create: `src/domain/report.ts`, `src/ai/summarize.ts`, `src/jobs/report.ts`
- Test: `tests/domain/report.test.ts`, `tests/jobs/report.test.ts`, `tests/ai/summarize.test.ts`

**Interfaces:**
- Produces:

```ts
interface ProjectDaily {
  projectKey: string; projectName: string;
  ok: boolean; error?: string;
  doneToday: { issueKey: string; summary: string; assigneeName: string | null }[];
  overdue: { issueKey: string; summary: string; assigneeName: string | null; daysLate: number }[];
  silent: { issueKey: string; summary: string; assigneeName: string | null; attempt: number }[];  // trễ, đã nhắc hôm nay, chưa cập nhật từ lúc nhắc
  milestoneRisks: { milestone: string; releaseDueDate: string; overdueCount: number }[];        // milestone hạn trong 7 ngày tới mà đang có task trễ
}
interface DailyReportData { date: string; projects: ProjectDaily[]; aiSummary: string | null }
collectProjectDaily(deps: Deps, project: Project, date: string): Promise<ProjectDaily>
buildDigest(data: DailyReportData, appUrl: string): string
summarizeRisks(client: Anthropic, data: DailyReportData): Promise<string | null>  // lỗi hoặc timeout 20 giây → null
runReport(deps: Deps, date: string, summarize: (d: DailyReportData) => Promise<string | null>): Promise<'sent' | 'skipped' | 'failed'>
```

- `doneToday`: dùng `listIssues({projectId, statusIds: done∪closed, updatedSince: date})`. Đây là ước lượng gần đúng cho "chuyển sang xong trong ngày", vì Backlog không có bộ lọc theo ngày đổi trạng thái.
- Định dạng digest (nội dung cố định):

```
📊 *Báo cáo cuối ngày {dd/MM}*
✅ {tổng xong} xong · ⚠️ {tổng trễ} trễ · 🔕 {tổng silent} chưa phản hồi

{aiSummary — bỏ dòng này nếu null}

*{projectName}*: ✅ {n} · ⚠️ {n} · 🔕 {n}
❗ *{projectName}*: lỗi — {error}            ← dự án ok=false
…
Chi tiết: {APP_URL}/reports/{date}
```

- `runReport`: `claimRun('digest','report',date)` → với mỗi dự án đang bật chạy `collectProjectDaily` (bắt lỗi riêng từng dự án, để `ok:false`) → `summarize` (thật: `d => summarizeRisks(new Anthropic(), d)`, lắp trong `handleTick`) → `saveReport` → `chat.postToUserDm(settings.pmChatUserId ?? 'users/' + PM_EMAIL, digest)` → `finishRun`.
- Prompt của `summarizeRisks` (model đặt trong hằng `CLAUDE_MODEL` của `src/ai/summarize.ts`, builder chọn): đưa vào JSON `DailyReportData` (bỏ `aiSummary`). Yêu cầu: "Viết tối đa 3 gạch đầu dòng tiếng Việt nêu rủi ro lớn nhất cho tiến độ, mỗi dòng ≤ 25 từ, không lặp lại số liệu đã có, không chào hỏi."

- [ ] **Step 1: Test đang fail**
  - `buildDigest` với 1 dự án ok + 1 dự án lỗi + `aiSummary: null` → khớp chuỗi chính xác, có dòng `❗`, không có dòng tóm tắt. (Review Focus 4)
  - `collectProjectDaily`: task trễ đã nhắc hôm nay lúc 09:00, `updated` 08:00 → nằm trong `silent`. `updated` 10:00 → không nằm trong `silent`.
  - Milestone có `releaseDueDate` sau 5 ngày và 2 task trễ → `milestoneRisks` có `overdueCount: 2`. Milestone sau 10 ngày → không có.
  - `summarizeRisks` khi client ném lỗi → `null`.
  - `runReport` chạy 2 lần → lần 2 `skipped`, DM chỉ gửi 1 lần. `reports` có dòng của ngày đó.
- [ ] **Step 2:** FAIL. **Step 3:** Viết code. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: daily report job`.

---

### Task 8: Endpoint tick + "Chạy ngay"

**Files:**
- Create: `src/jobs/tick.ts`, `src/app/api/cron/tick/route.ts`, `src/app/api/admin/run/route.ts`, `src/jobs/make-deps.ts` (tạo `Deps` thật từ env/DB)
- Test: `tests/jobs/tick.test.ts`, `tests/api/tick-route.test.ts`

**Interfaces:**
- Produces:

```ts
handleTick(deps: Deps, opts?: { slot?: Slot }): Promise<{ slot: Slot | null; date: string; skippedReason?: 'no-slot' | 'non-working-day'; result?: unknown }>
makeDeps(): Deps
```

- `POST /api/cron/tick`: header `Authorization: Bearer ${CRON_SECRET}`, sai → 401. Đúng → `after(() => handleTick(makeDeps()))` và trả `202 {accepted:true}`. Đặt `export const maxDuration = 60`.
- `POST /api/admin/run` với body `{ slot: 'morning' | 'report' }`: cần session PM (Task 9), gọi `handleTick(deps, { slot })`, bỏ qua kiểm tra giờ nhưng **vẫn** kiểm tra `claimRun`. Trả 202.

- [ ] **Step 1: Test đang fail**
  - `handleTick` với now = thứ 7 9:00 ICT → `skippedReason: 'non-working-day'`, không gọi chat.
  - now = 13:00 ICT → `'no-slot'`.
  - now = thứ 5 9:02 ICT → gọi `runMorning` với date `'2026-12-03'`.
  - Route: thiếu hoặc sai bearer → 401. Đúng → 202 (mock `after` và `handleTick`).
- [ ] **Step 2:** FAIL. **Step 3:** Viết code. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: cron tick endpoint and manual run`.

---

### Task 9: Đăng nhập + trang Cài đặt

**Files:**
- Create: `src/auth.ts`, `src/middleware.ts`, `src/app/(pm)/layout.tsx`, `src/app/(pm)/settings/page.tsx`, `src/app/(pm)/settings/actions.ts`
- Test: `tests/auth.test.ts`, `tests/settings/actions.test.ts`

**Interfaces:**
- Produces:
  - `isAllowedEmail(email: string | null | undefined): boolean`, so với `PM_EMAIL` (không phân biệt hoa thường). Callback `signIn` của Auth.js dùng hàm này.
  - Server actions (đều kiểm tra session trước):
    - `saveBacklogConfig(form: { spaceUrl: string; apiKey?: string })`: nếu có apiKey thì mã hoá rồi lưu. Ô trống thì giữ key cũ. Sau khi lưu, gọi thử `getProject` cho dự án đầu tiên (nếu có) và trả `{ ok, message }`.
    - `addProject(form: { backlogProjectKey: string; chatSpaceName: string })`: gọi `getProject` và `listStatuses` để lấy id, tên và `defaultStatusMap`. `chatSpaceName` phải khớp `^spaces/[\w-]+$`.
    - `updateProject(id, patch: { enabled?; chatSpaceName?; statusMap? })`
    - `syncMembers(projectId)`: `listProjectUsers` → upsert `members` và `project_members` (giữ nguyên `chatUserId` đã nhập).
    - `updateMember(id, patch: { chatUserId?: string | null; role?: string })`. `chatUserId` phải khớp `^users/\d+$` hoặc để rỗng.
    - `updateSchedule(form: { workingDays: number[]; holidays: string[]; pmChatUserId?: string | null })`
- Trang Cài đặt gồm các khối: **Backlog** (URL, API key dạng password, nút Kiểm tra) · **Dự án** (bảng: key, tên, space, bật/tắt, bảng ánh xạ trạng thái với dropdown open/done/closed cho từng trạng thái) · **Thành viên** (theo dự án, nút "Đồng bộ từ Backlog", ô Chat user id, ô vai trò) · **Lịch** (ngày làm việc, danh sách ngày nghỉ, PM chat user id) · **Chạy ngay** (2 nút gọi `/api/admin/run`).

- [ ] **Step 1: Test đang fail**
  - `isAllowedEmail('PM@acme.com')` → true khi `PM_EMAIL='pm@acme.com'`. Email khác → false. `null` → false.
  - `addProject` với `chatSpaceName: 'abc'` → lỗi validate, DB không đổi.
  - `syncMembers` chạy 2 lần → không tạo trùng, `chatUserId` đã nhập vẫn còn.
  - `saveBacklogConfig({spaceUrl, apiKey:''})` → key cũ giữ nguyên (`getBacklogApiKey` vẫn trả key cũ).
- [ ] **Step 2:** FAIL. **Step 3:** Viết code (UI dùng HTML form + server actions, CSS tối giản). **Step 4:** PASS.
- [ ] **Step 5:** `npm run build` → build thành công.
- [ ] **Step 6:** Commit `feat: pm auth and settings page`.

---

### Task 10: Trang Báo cáo + runbook triển khai

**Files:**
- Create: `src/app/(pm)/reports/page.tsx` (danh sách ngày), `src/app/(pm)/reports/[date]/page.tsx`, `README.md`, `.env.example` (đủ biến của Task 1)
- Test: `tests/reports/page-data.test.ts`

**Interfaces:**
- Consumes: `getReport`, `listReportDates` (Task 2), `DailyReportData` (Task 7)
- Produces: `filterReport(data: DailyReportData, projectKey?: string): DailyReportData`

- Trang chi tiết: tóm tắt AI, rồi mỗi dự án một mục với 4 bảng (Xong hôm nay / Đang trễ / Chưa phản hồi / Rủi ro milestone). Mỗi `issueKey` là link `{backlogSpaceUrl}/view/{issueKey}`. Có bộ lọc dự án (query `?project=KEY`). Ngày chưa có báo cáo → hiện "Chưa có báo cáo cho ngày này".
- `README.md` (runbook, viết tiếng Việt), theo đúng thứ tự:
  1. Google Cloud: tạo project, bật Google Chat API, tạo service account và tải JSON (dán vào `GOOGLE_SERVICE_ACCOUNT_JSON`). Trong cấu hình Chat app: đặt tên "subPM", chọn *HTTP endpoint* = `{APP_URL}/api/chat` (Kế hoạch 2 mới dùng, có thể để trước), giới hạn hiển thị trong domain.
  2. Admin Workspace cho phép app. Thêm bot vào từng group. Lấy `spaces/…` từ URL group. **PM mở tin nhắn riêng với bot một lần** (bot chỉ DM được người đã mở chat với nó).
  3. OAuth client (Web) cho đăng nhập: redirect `{APP_URL}/api/auth/callback/google`.
  4. Neon: tạo DB, chạy `npx drizzle-kit migrate`.
  5. Vercel: import repo, nhập env. **Không** cấu hình Vercel cron. Ghi chú về gói Hobby (chỉ phi thương mại) và khuyến nghị lên Pro khi dùng thật.
  6. cron-job.org: tạo 2 job, `POST {APP_URL}/api/cron/tick`, header `Authorization: Bearer <CRON_SECRET>`, timezone `Asia/Ho_Chi_Minh`, lúc `9:00` và `17:00`, thứ 2–6, bật email khi lỗi.
  7. Web: Cài đặt → Backlog → Dự án → Đồng bộ thành viên → nhập Chat user id → bấm "Chạy ngay" để thử.

- [ ] **Step 1: Test đang fail:** `filterReport(data,'PRJ')` chỉ còn dự án PRJ, `aiSummary` giữ nguyên.
- [ ] **Step 2:** FAIL. **Step 3:** Viết trang + README. **Step 4:** `npm test` và `npm run build` → đều pass.
- [ ] **Step 5: Kiểm tra end-to-end trên môi trường thật** (PM cùng làm): deploy preview, cấu hình 1 dự án thử, bấm "Chạy ngay → morning" → group nhận tin đúng định dạng. Bấm lại → không có tin thứ hai. "Chạy ngay → report" → PM nhận DM có link mở được.
- [ ] **Step 6:** Commit `feat: reports pages and deployment runbook`.

---

## Ngoài phạm vi kế hoạch này

- `/api/chat`, phân loại tin member, đề xuất, duyệt (kể cả dây chuyền), comment `[subPM Bot]` → **Kế hoạch 2**. Kế hoạch 2 cũng tự liên kết `chatUserId` qua email khi member nhắn bot, để PM bớt phải nhập tay.
- Trang Nhập yêu cầu / Duyệt task, tạo issue → **Kế hoạch 3**.
