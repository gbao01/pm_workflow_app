# subPM

Công cụ hỗ trợ PM: mỗi ngày làm việc nhắc việc trễ trên Google Chat, gửi báo cáo cho PM và lưu lịch sử báo cáo trên web. Dữ liệu lấy từ Backlog.

## Chạy local

```bash
npm install
cp .env.example .env.local   # rồi điền giá trị thật
npx drizzle-kit migrate
npm run dev
npm test
```

## Triển khai (runbook)

Thực hiện đúng thứ tự dưới đây. `{APP_URL}` là URL gốc của web sau khi deploy (không có dấu `/` ở cuối).

### 1. Google Cloud

1. Tạo một project trên Google Cloud.
2. Bật **Google Chat API**.
3. Tạo **service account**, tạo key dạng JSON và tải về. Dán toàn bộ nội dung file vào biến `GOOGLE_SERVICE_ACCOUNT_JSON` (thành một dòng).
4. Trong trang cấu hình Chat app (Google Chat API → Configuration):
   - Tên app: `subPM`.
   - Connection settings → **HTTP endpoint URL** = `{APP_URL}/api/chat`. Hiện chưa dùng (bot chưa nghe tin nhắn, sẽ dùng ở Kế hoạch 2), có thể đặt trước.
   - Visibility: giới hạn hiển thị trong domain của công ty.

### 2. Admin Workspace và các group

1. Quản trị viên Workspace cho phép app subPM trong domain.
2. Thêm bot vào từng group Chat của dự án.
3. Lấy space id của group: mở group trên trình duyệt, URL có dạng `.../room/XXXX`, thì space id là `spaces/XXXX`.
4. **PM mở tin nhắn riêng (DM) với bot một lần.** Bot chỉ nhắn riêng được cho người đã mở chat với nó.
5. Chat user id của từng thành viên là số id người dùng Google (tìm qua Admin console hoặc People API). Hiện phải nhập tay trong trang Cài đặt.

### 3. OAuth client cho đăng nhập

Tạo OAuth client loại **Web application** trong Google Cloud. Authorized redirect URI: `{APP_URL}/api/auth/callback/google`. Điền Client ID và Secret vào `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`; đặt `PM_EMAIL` là email của PM.

### 4. Neon

Tạo database trên Neon, đặt chuỗi kết nối vào `DATABASE_URL`, rồi chạy:

```bash
npx drizzle-kit migrate
```

### 5. Vercel

Import repo vào Vercel và nhập đủ biến môi trường theo `.env.example`. **Không** cấu hình Vercel cron (việc lên lịch do cron-job.org đảm nhiệm, xem bước 6).

Lưu ý: gói Hobby chỉ dành cho mục đích phi thương mại; nên nâng lên gói Pro khi dùng thật.

### 6. cron-job.org

Tạo 2 job với cấu hình:

- Phương thức/URL: `POST {APP_URL}/api/cron/tick`
- Header: `Authorization: Bearer <CRON_SECRET>`
- Timezone: `Asia/Ho_Chi_Minh`
- Giờ chạy: `9:00` và `17:00`, thứ 2 đến thứ 6
- Bật thông báo email khi job lỗi

### 7. Cấu hình trên web

Đăng nhập, vào **Cài đặt** → Backlog → Dự án → **Đồng bộ thành viên** → nhập Chat user id cho từng thành viên → bấm **Chạy ngay** để thử.

## Giới hạn hiện tại

- Bot chưa nghe tin nhắn của thành viên (làm ở Kế hoạch 2).
- Mục "Xong hôm nay" chỉ là ước lượng dựa trên `updatedSince` của Backlog.
- Chat user id phải nhập tay (Kế hoạch 2 sẽ tự liên kết qua email).
