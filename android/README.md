# HỌC LÁI XE CÙNG ĐẠT — Android 2.0.1
Bản chuẩn bị CH Play, chưa phát hành.

Ứng dụng TWA dùng website chính thức https://www.hoclaixecungdat.com/?login=1
với mã ứng dụng com.hoclaixecungdat.app, versionCode 6, target SDK 36,
min SDK 24 (Android 7.0+). Có màn hình gốc kiểm tra kết nối ngay lần mở đầu tiên, nút thử lại và kiểm tra đích HTTPS trước khi mở TWA. Không tạo cơ sở dữ liệu mới và không nhúng bản sao dữ liệu
học viên. Chức năng website được phục vụ trực tiếp qua HTTPS. Giao diện,
tài khoản, quyền và dữ liệu vận hành tiếp tục thuộc website chính.

## Build
JDK 17, Gradle 8.13, Android SDK Platform 36 và Build Tools 36.
Tại thư mục android: `gradle :app:bundleRelease :app:assembleDebug`.
GitHub Actions trên nhánh android-play-preparation tạo hai gói:
- AAB release chưa ký, không thể tải lên Play Console cho tới khi ký.
- APK test ký debug, package com.hoclaixecungdat.app.test, cài riêng không
  ghi đè APK 1.1.2. Có thể hiển thị thanh trình duyệt trong chế độ test.

## Chuẩn bị phát hành
1. Tạo và xác minh tài khoản Google Play Console; tạo ứng dụng Education,
   miễn phí (đề xuất), tên HỌC LÁI XE CÙNG ĐẠT.
2. Xác nhận khóa ký bản APK 1.1.2 từ bản sao lưu cá nhân của chủ sở hữu,
   lưu khóa riêng an toàn, không đưa vào Git hoặc gửi qua chat.
3. Chọn Play App Signing phù hợp. Nếu muốn cập nhật bản 1.1.2 đã cài mà
   không gỡ ứng dụng, đối chiếu chữ ký bản phân phối Google Play với
   chứng thư cũ; cần dùng cùng khóa ký hoặc cơ chế chuyển đổi hợp lệ.
   Ký AAB bằng khóa tải lên chính xác trên máy bảo mật.
4. Khi có SHA-256 của chứng thư ký ứng dụng từ Play Console, cấu hình
   Digital Asset Links tại website HTTPS, đường dẫn
   /.well-known/assetlinks.json. Mẫu chứng thư cũ trong play-store/
   không tự động thay cho chứng thư Play. Nếu thiếu hoặc sai liên kết,
   TWA hiện thanh trình duyệt thay vì toàn màn hình.
5. Kiểm tra chính sách bảo mật, Data Safety (phản ánh luồng dữ liệu thực),
   yêu cầu xóa tài khoản nếu ứng dụng tạo tài khoản, App access cho người
   duyệt, độ tuổi, quảng cáo, quyền và nội dung. Dùng tài khoản demo
   riêng, không cấp quyền quản trị thật hoặc thông tin học viên thật.
6. Kiểm thử cài đặt/khởi động trên Android thực: Android 12 và 16; đăng nhập
   cả học viên, nhân viên, quản trị; lịch thi lần 1/lần 2 và ngày đậu,
   học phí, học lý thuyết, mô phỏng, thông báo, mất mạng, nút quay lại;
   kiểm tra TWA trên Chrome và trình duyệt dự phòng, bảo mật thoát tài khoản.
   Xác nhận push nếu website hỗ trợ, và cấp quyền khi cần.
7. Chuẩn bị ảnh chụp màn hình Android thật. Điền danh mục, chính sách,
   thông tin liên hệ và mô tả. Thực hiện kiểm thử đóng theo yêu cầu tài
   khoản mới (nếu áp dụng), sau đó xin quyền phát hành production.
8. Chỉ công bố sau khi người dùng phê duyệt, Google duyệt và bản Play
   thực tế đã qua kiểm thử.

## Tài liệu
https://developer.chrome.com/docs/android/trusted-web-activity/quick-start
https://developer.chrome.com/docs/android/trusted-web-activity/android-for-web-devs
https://support.google.com/googleplay/android-developer/answer/13327111
