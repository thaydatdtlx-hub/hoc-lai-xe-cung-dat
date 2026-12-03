# Phạm vi sao lưu nghiệp vụ v2

- Snapshot SQL chỉ đọc, nhất quán trong một câu lệnh, SECURITY INVOKER, chỉ service_role có quyền gọi.
- Bản tra cứu Google Sheets và bản mã hóa dùng cùng snapshot v2, gồm 21 bảng đã chọn cột; không phải bản phục hồi hoàn chỉnh.
- Loại trừ mật khẩu/hash, phiên đăng nhập, OTP, token OAuth, push subscription, Telegram, khóa API, nội dung thông báo, nhật ký chi tiết, trường ảnh/CCCD/địa chỉ/ghi chú, progress_data JSON, cấu hình website chưa phân loại và tệp Storage/Blob.
- Không tự động xóa, không ghi ngược dữ liệu, chưa kích hoạt lịch.
- Snapshot v1 được giữ nguyên để tương thích. Mở rộng phải kiểm tra số bản ghi và dung lượng trước phát hành.
