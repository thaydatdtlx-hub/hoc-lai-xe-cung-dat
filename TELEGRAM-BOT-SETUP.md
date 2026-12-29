# Trợ lý Telegram — HỌC LÁI XE CÙNG ĐẠT

## Phạm vi
- Dùng bot Telegram hiện có; API bot và khóa máy chủ chỉ dùng trên Vercel Production. Preview không kết nối Telegram hoặc dữ liệu Telegram thật.
- Quản trị viên và học viên chính thức phải đăng nhập website, vào **Thông báo → Trợ lý AI trên Telegram**, tạo liên kết riêng có hiệu lực 5 phút, mở Telegram và nhấn Start. Không chia sẻ liên kết xác minh. Nút **Chia sẻ link qua Zalo** chỉ dùng URL công khai t.me của bot, không chứa mã xác minh. Trên điện thoại, chọn Zalo trong hộp chia sẻ nếu ứng dụng hỗ trợ; trên máy tính sao chép rồi dán vào Zalo.
- Bot hiểu các cách hỏi tiếng Việt phổ biến thông qua nhóm ý định cố định (`/help`). Chưa sử dụng mô hình AI trả phí hoặc gửi nội dung hồ sơ đến dịch vụ AI bên ngoài.
- Quản trị viên: tổng quan, đăng ký mới, công nợ, lịch đào tạo, kết quả thi thử, tra cứu tên/mã học viên. Học viên: thông tin của chính mình. Lịch lấy từ bảng lịch đào tạo/thi có cấu trúc; mở website để đối chiếu lịch hồ sơ cũ. Không trả CCCD, điện thoại hoặc địa chỉ học viên.
- Khi có thông báo mới sau lúc kết nối, bot đẩy tiêu đề và nút mở website. Hàng đợi được kiểm tra tối đa mỗi 5 phút; không phát lại thông báo cũ, không tự gửi lại khi kết quả API không rõ để tránh trùng. Không thay đổi dữ liệu học viên hoặc trạng thái thông báo website.

## Kích hoạt chính thức (chỉ sau khi được duyệt)
1. Kiểm tra migration `CAP-NHAT-TRO-LY-AI-TELEGRAM.sql` trong môi trường thử nghiệm. Chạy migration bổ sung trên đúng Supabase của Học lái xe cùng Đạt; kiểm tra RLS, quyền gọi RPC của `anon/authenticated/service_role`, và thử khóa / liên kết bằng dữ liệu kiểm thử. Không sửa/xóa bảng hiện hành.
2. Tạo chuỗi bí mật ngẫu nhiên tối thiểu 32 byte riêng cho điều phối Telegram. Lưu ở biến Vercel Production `TELEGRAM_DISPATCH_SECRET` dạng Sensitive; lưu cùng giá trị trong Supabase Vault với tên `telegram_dispatch_secret_v2`. Không đưa giá trị vào mã nguồn hoặc giao diện.
3. Phát hành mã đã kiểm thử lên production. Xác nhận webhook `https://www.hoclaixecungdat.com/api/telegram-webhook`; nếu cần, quản trị viên dùng nút **Kích hoạt bot**, hoặc máy chủ gọi `configure_server` có xác thực bằng bí mật điều phối. Không gọi webhook setup cũ bằng GET.
4. Liên kết một tài khoản quản trị viên thật, kiểm thử tin nhắn hỏi đáp với sự đồng ý của chủ tài khoản; liên kết học viên kiểm thử riêng. Xem nhật ký không gửi trùng, kiểm chứng phân quyền/hủy liên kết.
5. Khi kiểm thử thành công, bật lịch điều phối: `select cron.schedule('hv-telegram-dispatch-v2','*/5 * * * *',$job$select public.app_telegram_dispatch_tick_v2();$job$);` Job không gọi HTTP nếu không có công việc hoặc Vault chưa cấu hình.

## Dừng
Nếu cần tạm ngừng gửi tự động, gỡ riêng cron job `hv-telegram-dispatch-v2`. Người dùng có thể hủy liên kết từ website hoặc `/disconnect`. Không khôi phục cơ chế cũ cho phép `/start` không có mã tự thay đổi người nhận quản trị viên. Bảng/binding cũ không được sử dụng ở bản v2 và không bị xóa.

## Kiểm thử
`npm run check:telegram` dùng Telegram/Supabase giả lập, không thực hiện tin nhắn thật và không chạm vào dữ liệu thật. Bản Preview không thể xác nhận webhook thật hoặc chạy migration production.
