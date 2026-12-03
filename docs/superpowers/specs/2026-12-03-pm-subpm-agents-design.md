# Thiết kế: PM agent & subPM agent (pm_tool)

Ngày: 2026-12-03 · Trạng thái: đã qua review, chờ PM duyệt

> Ký hiệu: **[PM chốt]** = người dùng đã quyết trong buổi trao đổi. **[Claude đề xuất]** = quyết định do Claude tự điền, PM có thể sửa.

## 1. Mục đích và lý do

Hiện nay PM (một người) phải tự vào Backlog (Nulab, backlog.com) mỗi ngày để xem ai đang làm gì, task nào trễ. Việc này tốn nhiều thời gian. **[PM chốt]**

Mục tiêu có hai tầng:
1. **Trước mắt:** PM không phải mở Backlog để theo dõi nữa. Hệ thống tự đọc Backlog, nhắc từng member việc trong ngày và việc trễ, rồi gửi PM báo cáo tổng hợp lúc 17h (giờ Việt Nam).
2. **Đích cuối:** member nhận điều phối trực tiếp từ agent trong group Google Chat. Agent đóng vai **trợ lý dự án**: được tự xử lý việc vặt, nhưng mọi thay đổi ảnh hưởng tới kế hoạch chung đều phải trình PM duyệt trước. **[PM chốt]**

## 2. Vai trò

| Vai trò | Ai | Làm gì |
|---|---|---|
| PM | Một người duy nhất (người dùng) | Nhập yêu cầu, duyệt task, duyệt đề xuất, đọc báo cáo. **Là người duy nhất có quyền duyệt.** [PM chốt] |
| Member | Dev, tester… trong group Google Chat | Nhận nhắc việc, báo tiến độ / vướng mắc / xin thay đổi bằng cách tag bot |
| PM agent | Phần mềm | Tách yêu cầu thành danh sách task → chờ PM duyệt → tạo issue trên Backlog và assign đúng người |
| subPM agent | Phần mềm | Nhắc việc 9h, nghe member trả lời, ghi nhận lên Backlog, tạo đề xuất cho PM, báo cáo 17h |

## 3. Goals / Non-goals / Anti-goals

**Goals**
- PM không cần mở Backlog chỉ để kiểm tra tiến độ.
- Mỗi ngày làm việc lúc 9h, group nhận một tin nhắc: việc hạn hôm nay và việc đã trễ, có tag đúng người.
- Member báo tiến độ hoặc vướng mắc bằng cách tag bot ngay trong group (giao tiếp hai chiều, "hướng B"). [PM chốt]
- Mọi thay đổi kế hoạch đều đi qua PM duyệt.
- Lúc 17h, PM nhận báo cáo tổng hợp của ngày. [PM chốt]
- PM agent tạo task trên Backlog chỉ sau khi PM duyệt danh sách. [PM chốt]

**Non-goals (giai đoạn này)**
- Không thay Backlog bằng hệ quản lý task khác. Backlog vẫn là nơi lưu task chính.
- Không nghe toàn bộ tin nhắn trong group. Bot chỉ xử lý tin có @tag bot và tin nhắn riêng với bot. [Claude đề xuất]
- Không hỗ trợ nhiều PM hay phân quyền nhiều cấp.
- Không hỗ trợ nền tảng chat khác (Slack, Zalo…).

**Anti-goals: những tình huống mà hệ thống vẫn chạy đúng kỹ thuật nhưng coi như thất bại**
- Agent tự đổi deadline, người làm, độ ưu tiên hoặc phạm vi mà PM không duyệt.
- Bot nhắc sai người hoặc nhắc sai task, khiến member mất niềm tin và lờ tin của bot.
- Bot spam group: tin quá dài, quá nhiều, hoặc nhắc lặp lại vô ích.
- PM phải quay lại tự mở Backlog vì báo cáo thiếu hoặc không đáng tin.

## 4. Ràng buộc

- Task nằm trên **Backlog (Nulab)**, và hệ thống truy cập qua Backlog REST API bằng API key. [PM chốt]
- Kênh giao tiếp là **Google Chat**. Cần tài khoản Google Workspace (Business/Enterprise), một Google Cloud project có bật Chat API, và admin cho phép cài Chat app nội bộ.
- Hệ thống chạy trên **Vercel**. [PM chốt]
- **Không dùng cron của Vercel.** Lịch chạy được kích hoạt từ **cron-job.org** gọi vào một endpoint duy nhất. [PM chốt] cron-job.org cắt request sau 30 giây, nên endpoint phải trả lời ngay rồi xử lý ở nền.
- Google Chat yêu cầu app phản hồi sự kiện trong khoảng 30 giây. Phần việc dài (gọi Claude, ghi Backlog) phải xử lý sau khi đã trả lời Google, rồi gửi kết quả qua Chat API.
- Môi trường đã xác nhận [PM chốt]: Google Workspace bản **Business**, có admin duyệt Chat app nội bộ, **mọi member cùng domain công ty**.
- **Vercel gói Hobby** [PM chốt]. ⚠️ Theo điều khoản của Vercel, gói Hobby chỉ dành cho mục đích cá nhân, phi thương mại. Công cụ nội bộ của công ty có thể bị coi là sử dụng thương mại. Ngoài ra Hobby còn giới hạn thời gian chạy function chặt hơn. Kiến nghị: dựng và chạy thử trên Hobby, rồi chuyển lên Pro (20 USD/tháng) trước khi dùng thật cho team. Code phải chạy được trên cả hai gói, nên mỗi lượt xử lý ở nền cần đủ ngắn để không vượt giới hạn thời gian của Hobby.
- **Nhiều dự án**: mỗi Backlog project gắn với **một group Google Chat riêng**. [PM chốt]
- Agent ghi lên Backlog bằng **API key của PM** (tạm thời; sau này có thể đổi sang user bot riêng). [PM chốt] Vì vậy mọi comment do agent ghi phải có tiền tố `[subPM Bot]` để phân biệt với comment do PM tự viết, và API key phải đổi được trong Cài đặt mà không cần sửa code. [Claude đề xuất]
- Dùng Claude API để hiểu ngôn ngữ và soạn nội dung. Toàn bộ nội dung hiển thị cho người dùng viết bằng **tiếng Việt**. [Claude đề xuất]

## 5. Các phương án đã cân nhắc

### 5.1 Mức độ tương tác của agent
- **A. Chỉ thông báo một chiều:** đơn giản, nhưng member không trả lời bot được.
- **B. Hai chiều, mọi thay đổi kế hoạch phải PM duyệt:** ✅ **PM chọn.**
- **C. Agent tự quyết thay đổi kế hoạch:** loại, vì đi ngược nguyên tắc PM giữ quyền quyết định.

### 5.2 Nền tảng chạy
- **Google Apps Script:** miễn phí và nằm sẵn trong Workspace, nhưng bị giới hạn khoảng 6 phút mỗi lần chạy, lưu trạng thái kém, và code sẽ chật khi logic hai chiều phình ra.
- **Service riêng trên Cloud Run hoặc VPS:** linh hoạt, nhưng phải tự vận hành.
- **Vercel V2, poll tin nhắn bằng tài khoản PM và trả lời qua incoming webhook:** bot phản hồi chậm, cần chạy lịch dày (Vercel Hobby không làm được), phải đọc group bằng tài khoản cá nhân, và webhook không gửi được nút bấm.
- **Vercel V1, Vercel làm HTTP endpoint của một Google Chat app, kèm web duyệt và Postgres:** ✅ **PM chọn.** Google đẩy sự kiện sang ngay khi có tin nên không cần poll, và web là chỗ PM duyệt và xem báo cáo.

### 5.3 Lập lịch
- **G1. Một endpoint `/api/cron/tick` được dịch vụ ngoài gọi lúc 9h và 17h:** ✅ **PM chọn.** Không phụ thuộc cron của Vercel, chạy đúng giờ hơn, thêm mốc mới dễ.
  - Bên gọi là GitHub Actions: loại. Lịch chạy hay trễ (có khi 30 phút trở lên lúc cao điểm), có thể bị bỏ mà không báo lỗi, và tự tắt nếu repo 60 ngày không có hoạt động. PM cũng từng gặp trễ khi dùng.
  - Bên gọi là **cron-job.org**: ✅ **PM chọn.** Chỉ trễ vài giây, có email báo khi job lỗi, đặt lịch theo giờ VN, miễn phí. Không dùng GitHub làm dự phòng. [PM chốt]
- **G2. Cron Vercel lúc 9h tự hẹn lượt 17h qua Upstash QStash:** thêm dịch vụ ngoài, và lượt 17h hỏng theo nếu lượt 9h lỗi.
- **G3. Gộp báo cáo vào lượt 9h sáng hôm sau:** PM mất khoảng thời gian cuối ngày để điều phối.

## 6. Kiến trúc

```
                 ┌────────────────────── cron-job.org ───────────────────────┐
                 │  9:00 & 17:00 ICT, thứ 2–6 → POST /api/cron/tick + secret │
                 └──────────────────────────────┬────────────────────────────┘
                                                ▼
Google Chat ── sự kiện (tag bot, DM, bấm nút) ─▶ Vercel (Next.js)
  ▲   group của team                             ├─ /api/chat        nhận sự kiện Chat
  │   DM với PM                                  ├─ /api/cron/tick   chạy việc theo giờ
  └──── Chat API (bot gửi tin) ◀─────────────────├─ Web cho PM (đăng nhập Google)
                                                 ├─ Postgres (Neon/Supabase)
                                                 ├─ Backlog REST API
                                                 └─ Claude API
```

Stack: Next.js (TypeScript) trên Vercel, Postgres qua Neon hoặc Supabase. [Claude đề xuất]

## 7. Các luồng

### ① PM agent: từ yêu cầu đến task trên Backlog
1. PM dán yêu cầu hoặc spec dạng văn bản vào trang **Nhập yêu cầu** và chọn Backlog project.
2. Claude tách yêu cầu thành danh sách task nháp. Mỗi task có: tiêu đề, mô tả, loại (issue type), người làm đề xuất, ngày hạn, độ ưu tiên, ước lượng (nếu có). Claude dựa vào danh sách member, vai trò (dev/tester…) và lượng task đang mở của từng người để đề xuất người làm.
3. Trang **Duyệt task**: PM sửa, xoá, thêm rồi bấm Duyệt (duyệt cả lô hoặc từng task).
4. Hệ thống tạo issue trên Backlog, assign người làm, rồi lưu mã issue (vd PRJ-41) vào DB.
5. Bot báo vào group: số task mới và ai nhận gì.

### ② 9h: nhắc việc trong group
1. `/api/cron/tick` xác định đang ở mốc "morning", rồi lặp qua **từng dự án đang bật**. Mỗi dự án xử lý độc lập: một dự án lỗi không làm hỏng các dự án khác.
2. Với mỗi dự án: đọc các issue đang ở nhóm "mở" trên Backlog project đó, lọc ra (a) task có hạn hôm nay và (b) task đã quá hạn.
3. Bot đăng **một** tin vào group của dự án đó, nhóm theo người, @tag đúng tài khoản Chat của từng người. Tin ngắn gọn, mỗi task một dòng gồm mã, tên, hạn và số ngày trễ.
4. Nếu không có gì cần nhắc, bot đăng một dòng ngắn hoặc bỏ qua không đăng. [Claude đề xuất: bỏ qua]

### ③ Member trả lời bot
1. Member @tag bot trong group (hoặc nhắn riêng cho bot).
2. `/api/chat` nhận sự kiện, trả lời Google ngay ("Đã nhận…"), rồi xử lý tiếp ở nền.
3. Claude phân loại tin nhắn, xác định task liên quan (theo mã task, hoặc suy ra từ ngữ cảnh và các task đang mở của người đó):
   - **Cập nhật tiến độ / báo vướng** → agent tự ghi comment lên issue Backlog, bot xác nhận trong thread.
   - **Xin thay đổi kế hoạch** → tạo **đề xuất**, bot trả lời "Đã chuyển PM duyệt".
   - **Không rõ ý hoặc không biết task nào** → bot hỏi lại.
4. Mọi tin nhắn và quyết định phân loại đều được lưu lại để đưa vào báo cáo và để kiểm tra lại khi cần.

### ④ PM duyệt đề xuất
1. Khi có đề xuất mới, bot nhắn riêng cho PM một card gồm dự án, tóm tắt, **ảnh hưởng** (các task khác hoặc milestone bị lùi theo), và các nút [Duyệt] [Từ chối] [Mở trên web].
2. Trang **Đề xuất** hiện toàn bộ đề xuất đang chờ, lọc được theo dự án. PM có thể sửa nội dung trước khi duyệt.
3. **Thay đổi dây chuyền (phương án b)** [PM chốt]: đề xuất liệt kê sẵn các task sẽ bị ảnh hưởng, mỗi task kèm thay đổi dự kiến (vd PRJ-33: hạn 12/12 → 15/12) và một ô tick. Duyệt sẽ áp dụng thay đổi chính cùng các task được tick. Task không được tick thì giữ nguyên.
   - Card trong Chat có thể chỉ hỗ trợ "Duyệt tất cả" hoặc "Chỉ thay đổi chính". Muốn chọn từng task thì PM dùng trang web.
   - Agent ghi lên Backlog lần lượt từng task. Nếu một task ghi lỗi thì dừng lại, báo cho PM những task đã đổi và những task chưa đổi, và không tự hoàn tác. [Claude đề xuất]
4. Duyệt xong → hệ thống cập nhật Backlog → bot báo kết quả trong thread gốc ở group của dự án.
   Từ chối → bot báo lại cho member, kèm lý do nếu PM có ghi.
5. Chỉ tài khoản Google của PM mới duyệt được. Mọi người khác bấm nút đều bị từ chối.

### ⑤ 17h: báo cáo tổng hợp cho PM
1. `/api/cron/tick` xác định đang ở mốc "report".
2. Tổng hợp **theo từng dự án**, rồi gộp thành **một** tin nhắn riêng cho PM: dòng tổng quan trước, sau đó mỗi dự án một mục. [Claude đề xuất] Mỗi mục gồm: task xong trong ngày, task đang trễ, vướng mắc được báo, đề xuất còn treo, member chưa phản hồi nhắc việc, và rủi ro tới milestone.
3. Bot nhắn riêng cho PM bản tóm tắt ngắn kèm link tới báo cáo đầy đủ trên trang **Báo cáo** (xem lại theo ngày, lọc theo dự án).

### Nhiều dự án [PM chốt: nhiều project, mỗi project một group]
- Một member có thể thuộc nhiều dự án. Bảng `members` là danh sách chung, còn bảng `project_members` ghi member nào thuộc dự án nào.
- Khi member nhắn trong một group, agent mặc định hiểu là tin về dự án gắn với group đó. Khi member nhắn riêng cho bot, agent xác định dự án qua mã task (vd PRJ-29). Nếu không xác định được thì hỏi lại.
- PM agent: khi nhập yêu cầu, PM chọn dự án đích.

## 8. Quyền của agent

| Agent tự làm (không hỏi) | Phải PM duyệt |
|---|---|
| Ghi comment / log tiến độ lên issue | Đổi ngày hạn |
| Hỏi lại khi member trả lời mơ hồ | Đổi người làm |
| Nhắc lại task trễ chưa có phản hồi | Đổi độ ưu tiên |
| Đọc dữ liệu Backlog | Thêm, bớt, tách task |
| | Mọi thay đổi khiến task khác hoặc milestone bị ảnh hưởng |
| | Tạo task mới từ PM agent (qua trang Duyệt task) |

Ranh giới ở bảng trên là [Claude đề xuất]. Nguyên tắc "thay đổi ảnh hưởng plan chung phải hỏi PM" là [PM chốt].

Đổi **trạng thái** issue sang Resolved khi member báo xong: [Claude đề xuất] agent được tự đổi, vì đây là cập nhật tiến độ chứ không phải thay đổi kế hoạch (chi tiết ở mục 8.2).

### 8.1 Phản hồi và nhắc lại [Claude đề xuất]
- "Đã phản hồi" được tính **theo từng task**. Bất kỳ tin nào của người được assign có nhắc tới task đó (trong group, thread hay DM với bot) đều tính là phản hồi. Member cập nhật trực tiếp trên Backlog trong ngày (comment hoặc đổi trạng thái) cũng tính.
- Không có thêm mốc giờ nào. Việc nhắc lại được gộp vào tin 9h hôm sau: task trễ mà hôm trước chưa có phản hồi sẽ mang nhãn "⚠️ nhắc lần 2", "nhắc lần 3"…
- Báo cáo 17h liệt kê những task trễ chưa có phản hồi trong ngày.

### 8.2 Trạng thái Backlog [Claude đề xuất]
- Trang Cài đặt có bảng ánh xạ trạng thái của project sang 3 nhóm: **mở**, **xong** (ngừng nhắc), **đóng**. Mặc định theo trạng thái gốc của Backlog: Open và In Progress là "mở", Resolved là "xong", Closed là "đóng".
- Task ở nhóm "xong" hoặc "đóng" không bị nhắc. "Xong hôm nay" là task chuyển sang nhóm xong hoặc đóng trong ngày.
- Khi member báo đã làm xong, agent chỉ được chuyển task sang **Resolved**. Chỉ PM hoặc tester mới được đóng (Closed).

## 9. Dữ liệu (Postgres)

Các bảng chính (builder tự chi tiết hoá schema):
- `members`: Backlog user id ↔ Google Chat user id, tên hiển thị, có đang hoạt động hay không.
- `projects`: Backlog project key, Google Chat space id của group, bật/tắt, ánh xạ trạng thái.
- `project_members`: member thuộc dự án nào, vai trò trong dự án đó (dev/tester/…).
- Cài đặt chung: timezone, ngày làm việc, ngày nghỉ (dùng chung cho mọi dự án). [Claude đề xuất]
- `task_drafts` / `task_batches`: danh sách task nháp do PM agent soạn, trạng thái duyệt, mã issue sau khi tạo.
- `proposals`: đề xuất thay đổi gồm loại, task, nội dung, ảnh hưởng, người đề xuất, trạng thái (chờ / duyệt / từ chối), thread Chat gốc.
- `messages`: tin nhắn member gửi bot và kết quả phân loại.
- `reports`: báo cáo theo ngày.
- `cron_runs`: lịch sử chạy tick theo **(dự án, mốc, ngày)** kèm kết quả. Dùng để không chạy trùng, và để chạy lại riêng dự án bị lỗi.

## 10. Web cho PM

Đăng nhập bằng Google, và chỉ email của PM được vào. [Claude đề xuất]

- **Nhập yêu cầu** → **Duyệt task**
- **Đề xuất** (đang chờ, lịch sử)
- **Báo cáo** (theo ngày)
- **Cài đặt**: ghép member Backlog ↔ Google Chat, chọn Backlog project và group, giờ nhắc và giờ báo cáo, ngày làm việc

## 11. Lập lịch (G1)

- Trên cron-job.org tạo 2 job, múi giờ Asia/Ho_Chi_Minh: 9:00 và 17:00, thứ 2–6. Cả hai gọi `POST /api/cron/tick` với header chứa secret dùng chung. Bật email báo lỗi về địa chỉ của PM.
- Endpoint trả 200 trong vài giây, rồi chạy tiếp phần việc ở nền (cron-job.org cắt request sau 30 giây).
- Endpoint tự xác định mốc theo giờ ICT hiện tại (khoảng giờ gần 9h → morning, gần 17h → report). Mỗi mốc chỉ chạy **một lần mỗi ngày**: kiểm tra `cron_runs` để tránh chạy trùng khi bị gọi lại.
- Trang Cài đặt có nút "Chạy ngay" cho từng mốc, để PM chạy tay khi cần. [Claude đề xuất]
- Ngày làm việc: thứ 2–6. [Claude đề xuất] Ngày lễ: PM tắt/bật thủ công trong Cài đặt (giai đoạn này chưa có lịch lễ tự động).

## 12. Bảo mật

- Xác thực request tới `/api/chat` bằng token Google ký (verify JWT theo tài liệu Chat app).
- `/api/cron/tick` chỉ nhận request có đúng secret.
- Claude API key và Google service account để trong biến môi trường Vercel, không lưu trong code.
- Backlog API key nhập qua trang Cài đặt (để đổi được sang user bot sau này) và lưu **đã mã hoá** trong DB, với khoá mã hoá nằm trong biến môi trường. [Claude đề xuất]
- Web chỉ cho email PM đăng nhập.

## 13. Những gì để builder tự quyết

- Chi tiết schema, ORM, thư viện UI.
- Prompt cụ thể cho Claude, chọn model, định dạng output có cấu trúc (JSON).
- Cách xử lý nền sau khi trả lời Google Chat (vd `after()`/`waitUntil` của Vercel).
- Định dạng chi tiết của card và tin nhắn, miễn tuân theo anti-goals (ngắn gọn, không spam).
- Cách tính "ảnh hưởng" của một đề xuất (vd dựa trên quan hệ parent/child và milestone trong Backlog).
- Thứ tự xây dựng. Gợi ý: luồng ② và ⑤ trước (giải quyết nỗi đau chính), sau đó ③ và ④, cuối cùng ①.
