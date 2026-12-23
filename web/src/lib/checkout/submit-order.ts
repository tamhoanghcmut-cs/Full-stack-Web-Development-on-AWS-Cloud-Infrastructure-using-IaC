// Gửi đơn hàng COD tới POST /api/orders theo api-contract.md. Module thuần: không dùng React, không đụng DOM.
//
// Nguyên tắc:
// - Chỉ gửi customerName, phone, shippingAddress và items [{ productId, quantity }]. KHÔNG gửi giá, tên sản phẩm, ảnh
//   hay tồn kho từ giỏ: giá và tồn do server tự lấy từ DB (api-contract.md).
// - Hàm không bao giờ ném lỗi: mọi tình huống đều thành một `kind` trong SubmitOrderResult.
// - Không ghi console và không trả lại nguyên văn `error.message` của server (UI dùng thông báo cố định theo `kind`).
//   Kết quả chỉ chứa `code` và `status` để UI ghi log, không chứa số điện thoại hay địa chỉ.
//
// TODO(WEB-04, owner=Phát): API hiện chưa có cơ chế chống gửi trùng (idempotency) và cũng không có API tra đơn. Vì vậy
// khi `timeout` hoặc `network`, đơn có thể ĐÃ được tạo ở server dù UI không nhận được phản hồi. Không gửi Idempotency-Key
// cho tới khi Nhật và Tâm chốt cơ chế chống gửi trùng trong contract.

export const DEFAULT_SUBMIT_TIMEOUT_MS = 20_000;

const ORDERS_ENDPOINT = "/api/orders";

export type SubmitOrderItem = {
  productId: string;
  quantity: number;
};

// Giá trị đã chuẩn hóa từ validate.ts và items từ giỏ hàng.
export type SubmitOrderInput = {
  customerName: string;
  phone: string;
  shippingAddress: string;
  items: readonly SubmitOrderItem[];
};

export type SubmitOrderOptions = {
  // Mặc định là fetch toàn cục. Cho phép truyền vào để thử mà không cần mạng.
  fetchImpl?: typeof fetch;
  // Mặc định 20 giây (DEFAULT_SUBMIT_TIMEOUT_MS).
  timeoutMs?: number;
};

export type SubmitOrderResult =
  // 201. orderId/totalVnd có thể thiếu nếu thân phản hồi không đọc được: đơn vẫn đã được tạo.
  | { kind: "ok"; orderId?: string; totalVnd?: number }
  // Hết hàng (mã OUT_OF_STOCK/INSUFFICIENT_STOCK hoặc 409). productId/available chỉ có khi server trả đúng kiểu.
  | { kind: "outOfStock"; status: number; code?: string; productId?: string; available?: number }
  // Sản phẩm không tồn tại (mã PRODUCT_NOT_FOUND, hoặc 404 có thân JSON chứa error.code).
  | { kind: "productNotFound"; status: number; code?: string; productId?: string }
  // Dữ liệu gửi lên bị từ chối (các lỗi 400 còn lại).
  | { kind: "validation"; status: number; code?: string }
  // Lỗi phía server hoặc phản hồi không hiểu được (5xx, 501, thân không phải JSON, mã lạ, 2xx khác 201...).
  | { kind: "server"; status: number; code?: string }
  // fetch ném lỗi không do hủy (mất mạng, bị chặn...).
  | { kind: "network" }
  // Quá hạn timeoutMs và đã hủy yêu cầu.
  | { kind: "timeout" };

type ErrorDetails = {
  hasCode: boolean;
  code?: string;
  productId?: string;
  available?: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// `code` chỉ dùng để ghi log, nên chỉ nhận chuỗi ngắn gồm chữ, số và _ . - (loại nội dung lạ).
function readCode(value: unknown): string | undefined {
  return typeof value === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(value) ? value : undefined;
}

function readProductId(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" && value.length <= 200 ? value : undefined;
}

function readAvailable(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

// Đọc cấu trúc lỗi { "error": { "code", ... } }. Không giả định đúng dạng. productId/available (nếu server có trả) có
// thể nằm trực tiếp trong `error` hoặc trong `error.details`; chỉ dùng khi đúng kiểu.
function readErrorDetails(data: unknown): ErrorDetails {
  if (!isRecord(data) || !isRecord(data.error)) {
    return { hasCode: false };
  }

  const error = data.error;
  const details = isRecord(error.details) ? error.details : undefined;
  const code = readCode(error.code);

  return {
    hasCode: code !== undefined,
    code,
    productId: readProductId(error.productId) ?? readProductId(details?.productId),
    available: readAvailable(error.available) ?? readAvailable(details?.available),
  };
}

// Đọc thân phản hồi an toàn: không giả định JSON, không ném lỗi. Thân rỗng/hỏng/không đọc được -> undefined.
async function readJsonBody(response: Response): Promise<unknown> {
  try {
    const text = await response.text();

    return text === "" ? undefined : (JSON.parse(text) as unknown);
  } catch {
    return undefined;
  }
}

function readOkBody(data: unknown): { kind: "ok"; orderId?: string; totalVnd?: number } {
  if (!isRecord(data)) {
    return { kind: "ok" };
  }

  const orderId = typeof data.orderId === "string" && data.orderId !== "" && data.orderId.length <= 200 ? data.orderId : undefined;
  const totalVnd =
    typeof data.totalVnd === "number" && Number.isSafeInteger(data.totalVnd) && data.totalVnd >= 0 ? data.totalVnd : undefined;

  return { kind: "ok", orderId, totalVnd };
}

// Ưu tiên error.code, sau đó mới xét mã trạng thái. Nhờ vậy 400 hay 409 đều là "hết hàng" khi code là
// INSUFFICIENT_STOCK/OUT_OF_STOCK, kể cả khi API chưa khớp contract.
function classify(status: number, data: unknown): SubmitOrderResult {
  if (status === 201) {
    return readOkBody(data);
  }

  if (status >= 200 && status < 300) {
    return { kind: "server", status };
  }

  const { hasCode, code, productId, available } = readErrorDetails(data);

  if (code === "OUT_OF_STOCK" || code === "INSUFFICIENT_STOCK") {
    return { kind: "outOfStock", status, code, productId, available };
  }

  if (code === "PRODUCT_NOT_FOUND") {
    return { kind: "productNotFound", status, code, productId };
  }

  // Contract: 409 là xung đột tồn kho hoặc trạng thái.
  if (status === 409) {
    return { kind: "outOfStock", status, code, productId, available };
  }

  // 404 chỉ coi là "sản phẩm không tồn tại" khi có thân JSON với error.code; 404 trần (ví dụ route không có) là lỗi server.
  if (status === 404) {
    return hasCode ? { kind: "productNotFound", status, code, productId } : { kind: "server", status, code };
  }

  if (status === 400) {
    return { kind: "validation", status, code };
  }

  return { kind: "server", status, code };
}

async function send(input: SubmitOrderInput, fetchImpl: typeof fetch, signal: AbortSignal): Promise<SubmitOrderResult> {
  try {
    // Chỉ lấy đúng các trường của contract: mọi trường lạ (giá, tên sản phẩm, ảnh, tồn kho...) bị loại ở đây.
    const body = JSON.stringify({
      customerName: input.customerName,
      phone: input.phone,
      shippingAddress: input.shippingAddress,
      items: input.items.map((item) => ({ productId: item.productId, quantity: item.quantity })),
    });

    const response = await fetchImpl(ORDERS_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal,
    });

    const data = await readJsonBody(response);

    // Đã quá hạn trong lúc đọc thân phản hồi.
    if (signal.aborted) {
      return { kind: "timeout" };
    }

    return classify(response.status, data);
  } catch {
    return signal.aborted ? { kind: "timeout" } : { kind: "network" };
  }
}

export async function submitOrder(input: SubmitOrderInput, options: SubmitOrderOptions = {}): Promise<SubmitOrderResult> {
  const fetchImpl: typeof fetch = options.fetchImpl ?? ((url, init) => fetch(url, init));
  const timeoutMs =
    typeof options.timeoutMs === "number" && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_SUBMIT_TIMEOUT_MS;

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  // Quá hạn thì hủy yêu cầu và trả "timeout" ngay, kể cả khi fetchImpl không tôn trọng tín hiệu hủy.
  const timedOut = new Promise<SubmitOrderResult>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve({ kind: "timeout" });
    }, timeoutMs);
  });

  try {
    return await Promise.race([send(input, fetchImpl, controller.signal), timedOut]);
  } catch {
    // send() không ném lỗi; nhánh này chỉ để đảm bảo hàm không bao giờ ném ra ngoài.
    return { kind: "network" };
  } finally {
    clearTimeout(timer);
  }
}
