# Tự động DATA v1
- Supabase cron mỗi 5 phút; ngày Asia/Ho_Chi_Minh. Ban đầu enabled=false.
- Chỉ gửi mã kích hoạt một lần qua pg_net; không gửi API key, Google token, phiên đăng nhập hay hồ sơ học viên. Lease 4 phút.
- DATA đúng 25 cột/2 sheet, chỉ học viên chưa xóa, kiểm tra số lượng. Chỉ ghi vào Drive riêng tư và xác minh từng ô.
- LATEST: tạo bản mới đã xác minh rồi cập nhật con trỏ trước khi chuyển bản cũ vào thùng rác; bỏ qua khi không đổi.
- Mỗi ngày Việt Nam giữ một bản đầu tiên thành công; không ghi đè bản daily. Tùy chọn retention 365 ngày, chỉ bản tự động đã xác minh, tối đa 10 file/lần. Không xóa bản thủ công.
- Phải có DATA thủ công đã xác minh trước khi bật. Cần test thực tế; lịch không bảo đảm đúng từng giây khi gián đoạn.
- Chưa tự động sao lưu bản mã hóa, 22 tab, ảnh/Storage/Blob, Telegram và khôi phục.
