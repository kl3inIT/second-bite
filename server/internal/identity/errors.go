package identity

import (
	"time"

	"github.com/kl3inIT/second-bite/server/internal/platform"
)

// The module's failures.
var (
	ErrEmailInvalid = platform.NewFailure("IDENTITY_EMAIL_INVALID", platform.CategoryValidation, platform.Words{
		VI: "Nhập một địa chỉ email, ví dụ ten@gmail.com.",
		EN: "Enter one email address, such as name@example.com.",
	})
	ErrCodeLimitExceeded = platform.NewFailure("IDENTITY_CODE_LIMIT_EXCEEDED", platform.CategoryLimitExceeded, platform.Words{
		VI: "Bạn đã xin quá nhiều mã cho email này. Đợi một lúc rồi thử lại.",
		EN: "Too many codes were asked for this address. Wait before asking again.",
	})
	ErrChallengeGone = platform.NewFailure("IDENTITY_CHALLENGE_GONE", platform.CategoryGone, platform.Words{
		VI: "Mã này đã hết hạn hoặc đã dùng. Gửi lại mã mới.",
		EN: "This code has expired or was already used. Ask for a new code.",
	})
	ErrCodeAttemptsExhausted = platform.NewFailure("IDENTITY_CODE_ATTEMPTS_EXHAUSTED", platform.CategoryGone, platform.Words{
		VI: "Bạn đã nhập sai quá nhiều lần. Gửi lại mã mới.",
		EN: "Too many wrong codes. Ask for a new code.",
	})
	ErrCodeIncorrect = platform.NewFailure("IDENTITY_CODE_INCORRECT", platform.CategoryValidation, platform.Words{
		VI: "Mã chưa đúng. Xem lại email mới nhất rồi nhập lại.",
		EN: "The code is not right. Check the latest email and try again.",
	})
	ErrSessionInvalid = platform.NewFailure("IDENTITY_SESSION_INVALID", platform.CategoryUnauthenticated, platform.Words{
		VI: "Phiên đăng nhập đã hết. Đăng nhập lại để tiếp tục.",
		EN: "Your session has ended. Sign in again.",
	})
	ErrSessionUnavailable = platform.NewFailure("IDENTITY_SESSION_UNAVAILABLE", platform.CategoryServiceUnavailable, platform.Words{
		VI: "Chưa kiểm tra được phiên đăng nhập. Thử lại sau giây lát.",
		EN: "Your session could not be checked. Try again shortly.",
	}).WithRetryAfter(5 * time.Second)
	ErrGoogleNotConfigured = platform.NewFailure("IDENTITY_GOOGLE_NOT_CONFIGURED", platform.CategoryServiceUnavailable, platform.Words{
		VI: "Chưa đăng nhập bằng Google được. Đăng nhập bằng mã gửi qua email.",
		EN: "Signing in with Google is not available; sign in with an emailed code.",
	})
	ErrGoogleTokenInvalid = platform.NewFailure("IDENTITY_GOOGLE_TOKEN_INVALID", platform.CategoryUnauthenticated, platform.Words{
		VI: "Google chưa xác nhận được việc đăng nhập. Thử lại.",
		EN: "Google's sign-in could not be confirmed; try again.",
	})
	ErrEmailNotVerified = platform.NewFailure("IDENTITY_EMAIL_NOT_VERIFIED", platform.CategoryNotPermitted, platform.Words{
		VI: "Google chưa xác nhận email này. Đăng nhập bằng mã gửi qua email.",
		EN: "Google has not confirmed this address; sign in with an emailed code.",
	})
	ErrGoogleLinkRequired = platform.NewFailure("IDENTITY_GOOGLE_LINK_REQUIRED", platform.CategoryConflict, platform.Words{
		VI: "Email này đã có tài khoản. Đăng nhập bằng mã chúng tôi gửi đến email này.",
		EN: "This address already has an account; sign in with the code we email to it.",
	})
	ErrAppleNotConfigured = platform.NewFailure("IDENTITY_APPLE_NOT_CONFIGURED", platform.CategoryServiceUnavailable, platform.Words{
		VI: "Chưa đăng nhập bằng Apple được. Đăng nhập bằng cách khác.",
		EN: "Signing in with Apple is not available; sign in another way.",
	})
	ErrAppleTokenInvalid = platform.NewFailure("IDENTITY_APPLE_TOKEN_INVALID", platform.CategoryUnauthenticated, platform.Words{
		VI: "Apple chưa xác nhận được việc đăng nhập. Thử lại.",
		EN: "Apple's sign-in could not be confirmed; try again.",
	})
	ErrAppleUnavailable = platform.NewFailure("IDENTITY_APPLE_UNAVAILABLE", platform.CategoryServiceUnavailable, platform.Words{
		VI: "Chưa kết nối được với Apple. Thử lại sau ít phút hoặc đăng nhập bằng cách khác.",
		EN: "Apple could not be reached. Try again in a few minutes or sign in another way.",
	})
	ErrAppleLinkRequired = platform.NewFailure("IDENTITY_APPLE_LINK_REQUIRED", platform.CategoryConflict, platform.Words{
		VI: "Email này đã có tài khoản. Đăng nhập bằng mã chúng tôi gửi đến email này.",
		EN: "This address already has an account; sign in with the code we email to it.",
	})
	ErrAddressUnproven = platform.NewFailure("IDENTITY_ADDRESS_UNPROVEN", platform.CategoryConflict, platform.Words{
		VI: "Email này chưa được xác nhận: chủ email cần đăng nhập một lần bằng mã gửi qua email, rồi thử lại.",
		EN: "This address is not confirmed yet: its owner signs in once with the code we email to it, then try again.",
	})
	ErrDisplayNameInvalid = platform.NewFailure("IDENTITY_DISPLAY_NAME_INVALID", platform.CategoryValidation, platform.Words{
		VI: "Nhập tên hiển thị từ 1 đến 50 ký tự.",
		EN: "Enter a display name of 1 to 50 characters.",
	})
	ErrAccountListInvalid = platform.NewFailure("IDENTITY_ACCOUNT_LIST_INVALID", platform.CategoryValidation, platform.Words{
		VI: "Bộ lọc danh sách tài khoản không hợp lệ: kiểm tra vai trò, từ khoá tối đa 100 ký tự, trang từ 1 và cỡ trang từ 1 đến 100.",
		EN: "The account list's filters are not valid: check the role, a query of at most 100 characters, a page from 1 and a page size of 1 to 100.",
	})
	ErrAccountNotFound = platform.NewFailure("IDENTITY_ACCOUNT_NOT_FOUND", platform.CategoryNotFound, platform.Words{
		VI: "Không tìm thấy tài khoản này.",
		EN: "The account does not exist.",
	})
	ErrUsernameInvalid = platform.NewFailure("IDENTITY_USERNAME_INVALID", platform.CategoryValidation, platform.Words{
		VI: "Tên đăng nhập gồm 3 đến 30 ký tự: chữ không dấu, số, dấu chấm, gạch dưới hoặc gạch ngang, bắt đầu và kết thúc bằng chữ hoặc số.",
		EN: "A username has 3 to 30 characters: letters without marks, digits, dots, underscores or hyphens, starting and ending with a letter or a digit.",
	})
	ErrPasswordInvalid = platform.NewFailure("IDENTITY_PASSWORD_INVALID", platform.CategoryValidation, platform.Words{
		VI: "Mật khẩu gồm 8 đến 128 ký tự và không trùng tên đăng nhập.",
		EN: "A password has 8 to 128 characters and is not the username.",
	})
	ErrUsernameTaken = platform.NewFailure("IDENTITY_USERNAME_TAKEN", platform.CategoryConflict, platform.Words{
		VI: "Tên đăng nhập này đã có người dùng. Chọn một tên khác.",
		EN: "This username is taken. Choose another.",
	})
	ErrCredentialsIncorrect = platform.NewFailure("IDENTITY_CREDENTIALS_INCORRECT", platform.CategoryValidation, platform.Words{
		VI: "Tên đăng nhập hoặc mật khẩu chưa đúng.",
		EN: "The username or the password is not right.",
	})
	ErrSignInLimitExceeded = platform.NewFailure("IDENTITY_SIGN_IN_LIMIT_EXCEEDED", platform.CategoryLimitExceeded, platform.Words{
		VI: "Bạn đã nhập sai quá nhiều lần. Đợi một lúc rồi thử lại.",
		EN: "Too many wrong attempts. Wait before trying again.",
	})
	ErrNoEmail = platform.NewFailure("IDENTITY_NO_EMAIL", platform.CategoryConflict, platform.Words{
		VI: "Tài khoản này không có email, nên không gửi mã được. Xoá tài khoản bằng mật khẩu.",
		EN: "This account has no email, so no code can be sent. Delete the account with its password.",
	})
	ErrNoPassword = platform.NewFailure("IDENTITY_NO_PASSWORD", platform.CategoryConflict, platform.Words{
		VI: "Tài khoản này đăng nhập bằng email hoặc Google, không có mật khẩu. Xoá tài khoản bằng mã gửi qua email.",
		EN: "This account signs in by email or Google and has no password. Delete it with the emailed code.",
	})
	ErrPasswordIncorrect = platform.NewFailure("IDENTITY_PASSWORD_INCORRECT", platform.CategoryValidation, platform.Words{
		VI: "Mật khẩu chưa đúng.",
		EN: "The password is not right.",
	})
	ErrAdminSelf = platform.NewFailure("IDENTITY_ADMIN_SELF", platform.CategoryConflict, platform.Words{
		VI: "Bạn không tự thu hồi quyền quản trị của mình được. Nhờ một quản trị viên khác làm việc này.",
		EN: "You cannot revoke your own admin rights. Ask another admin to.",
	})
	ErrLastAdmin = platform.NewFailure("IDENTITY_LAST_ADMIN", platform.CategoryConflict, platform.Words{
		VI: "Đây là quản trị viên cuối cùng. Cấp quyền cho một người khác trước khi thu hồi.",
		EN: "This is the last admin. Make someone else an admin before revoking.",
	})
	ErrReportKeyNameInvalid = platform.NewFailure("IDENTITY_REPORT_KEY_NAME_INVALID", platform.CategoryValidation, platform.Words{
		VI: "Đặt tên cho khóa, tối đa 100 ký tự.",
		EN: "Name the key, in at most 100 characters.",
	})
	ErrReportKeyNotFound = platform.NewFailure("IDENTITY_REPORT_KEY_NOT_FOUND", platform.CategoryNotFound, platform.Words{
		VI: "Không tìm thấy khóa báo cáo này.",
		EN: "The report key does not exist.",
	})
)
