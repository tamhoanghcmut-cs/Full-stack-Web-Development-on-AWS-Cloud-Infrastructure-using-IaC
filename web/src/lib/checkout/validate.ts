// Kiểm tra form checkout phía client (hàm thuần: không dùng trình duyệt, không dùng React).
// Chỉ để báo lỗi sớm cho người dùng. Server vẫn là nơi xác thực cuối cùng (api-contract.md: "Server xác thực input").
// Đặt ở lib/checkout/ chứ không phải lib/validators/ vì lib/validators/ là chỗ Nhật làm phần xác thực phía server.

// TODO(WEB-04, owner=Phát): Các giới hạn dưới đây là PHỎNG ĐOÁN vì api-contract.md chưa nêu độ dài, định dạng số
// điện thoại hay giới hạn nào. Chờ Tâm hoặc Nhật chốt trong contract rồi cập nhật cho khớp với server.
export const CUSTOMER_NAME_MIN_LENGTH = 2;
export const CUSTOMER_NAME_MAX_LENGTH = 100;
export const SHIPPING_ADDRESS_MIN_LENGTH = 5;
export const SHIPPING_ADDRESS_MAX_LENGTH = 255;
// Số điện thoại: đúng 10 chữ số và bắt đầu bằng 0 (ví dụ 0900000000). Chưa nhận đầu +84.
export const PHONE_DIGIT_COUNT = 10;
// Dấu cho phép giữa các chữ số, sẽ bị bỏ đi: khoảng trắng, dấu chấm, dấu gạch ngang.
const PHONE_SEPARATORS = /[\s.-]/g;

export type CheckoutFormValues = {
  customerName: string;
  phone: string;
  shippingAddress: string;
};

export type CheckoutField = keyof CheckoutFormValues;

export type CheckoutFieldErrors = Partial<Record<CheckoutField, string>>;

export type CheckoutValidation =
  | { ok: true; value: CheckoutFormValues }
  | { ok: false; errors: CheckoutFieldErrors };

// Chuẩn hóa NFC rồi mới cắt khoảng trắng đầu/cuối. NFC gộp chữ có dấu viết dạng tổ hợp (ví dụ "e" + dấu mũ + dấu
// nặng) thành một ký tự dựng sẵn, nên "ệ" gõ kiểu nào cũng được đếm là 1 ký tự và dữ liệu gửi đi nhất quán.
function normalizeText(text: string): string {
  return text.normalize("NFC").trim();
}

// Đếm theo ký tự Unicode (code point), không đếm theo đơn vị UTF-16: emoji hay ký tự ngoài BMP vẫn tính là 1 ký tự
// (nên không có chuyện cắt đôi ký tự khi giới hạn độ dài). Gọi sau normalizeText.
function countCharacters(text: string): number {
  return Array.from(text).length;
}

function validateName(raw: string): { value: string; error?: string } {
  const value = normalizeText(raw);
  const length = countCharacters(value);

  if (length === 0) {
    return { value, error: "Vui lòng nhập họ và tên, ví dụ: Nguyễn Văn An." };
  }

  if (length < CUSTOMER_NAME_MIN_LENGTH) {
    return { value, error: `Họ và tên cần ít nhất ${CUSTOMER_NAME_MIN_LENGTH} ký tự, ví dụ: Nguyễn Văn An.` };
  }

  if (length > CUSTOMER_NAME_MAX_LENGTH) {
    return { value, error: `Họ và tên tối đa ${CUSTOMER_NAME_MAX_LENGTH} ký tự (hiện có ${length}). Hãy rút gọn lại.` };
  }

  return { value };
}

function validatePhone(raw: string): { value: string; error?: string } {
  const compact = raw.normalize("NFC").trim().replace(PHONE_SEPARATORS, "");

  if (compact === "") {
    return { value: "", error: "Vui lòng nhập số điện thoại, ví dụ: 0900 000 000." };
  }

  // \d (không có cờ u/v) chỉ khớp chữ số 0-9 thường, không khớp chữ số toàn chiều rộng hay chữ số của chữ viết khác.
  if (!/^\d+$/.test(compact)) {
    return {
      value: compact,
      error:
        "Số điện thoại chỉ gồm chữ số (có thể ngăn cách bằng khoảng trắng, dấu chấm hoặc gạch ngang) " +
        "và chưa hỗ trợ đầu +84. Ví dụ: 0900 000 000.",
    };
  }

  if (!compact.startsWith("0")) {
    return { value: compact, error: "Số điện thoại phải bắt đầu bằng số 0, ví dụ: 0900 000 000." };
  }

  if (compact.length !== PHONE_DIGIT_COUNT) {
    return {
      value: compact,
      error: `Số điện thoại phải có đúng ${PHONE_DIGIT_COUNT} chữ số (hiện có ${compact.length}), ví dụ: 0900 000 000.`,
    };
  }

  return { value: compact };
}

function validateAddress(raw: string): { value: string; error?: string } {
  const value = normalizeText(raw);
  const length = countCharacters(value);

  if (length === 0) {
    return { value, error: "Vui lòng nhập địa chỉ giao hàng, ví dụ: 12 Lê Lợi, Quận 1, TP. Hồ Chí Minh." };
  }

  if (length < SHIPPING_ADDRESS_MIN_LENGTH) {
    return {
      value,
      error: `Địa chỉ cần ít nhất ${SHIPPING_ADDRESS_MIN_LENGTH} ký tự. Hãy ghi số nhà, đường, phường/xã, quận/huyện, tỉnh/thành.`,
    };
  }

  if (length > SHIPPING_ADDRESS_MAX_LENGTH) {
    return { value, error: `Địa chỉ tối đa ${SHIPPING_ADDRESS_MAX_LENGTH} ký tự (hiện có ${length}). Hãy rút gọn lại.` };
  }

  return { value };
}

// Kiểm tra cả ba trường. Hợp lệ -> trả giá trị đã chuẩn hóa (tên và địa chỉ: NFC + trim; số điện thoại: chỉ 10 chữ số).
// Không hợp lệ -> trả thông báo cho từng trường sai (trường đúng không có trong `errors`).
export function validateCheckoutForm(values: CheckoutFormValues): CheckoutValidation {
  const name = validateName(values.customerName);
  const phone = validatePhone(values.phone);
  const address = validateAddress(values.shippingAddress);

  const errors: CheckoutFieldErrors = {};

  if (name.error) {
    errors.customerName = name.error;
  }

  if (phone.error) {
    errors.phone = phone.error;
  }

  if (address.error) {
    errors.shippingAddress = address.error;
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, value: { customerName: name.value, phone: phone.value, shippingAddress: address.value } };
}
