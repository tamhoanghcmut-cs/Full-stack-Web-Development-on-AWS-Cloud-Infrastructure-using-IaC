import type { Product } from "../catalog/product";

// Logic giỏ hàng thuần: không dùng localStorage, window hay React nên chạy được ở cả server lẫn client.
// Việc đọc/ghi localStorage nằm ở cart-store.ts (bước sau).
//
// TODO(WEB-02B, owner=Phát): Tên, giá và tồn kho trong giỏ chỉ là ảnh chụp lúc thêm. Khi nối API thật, kiểm lại
// giá và tồn kho từ catalog trước khi hiển thị/đặt hàng. Giá cuối cùng do server tính lúc đặt đơn (api-contract.md).

// Dữ liệu lưu dạng { "v": 1, "lines": [...] } ở key j7.cart.v1. Đổi cấu trúc thì tăng v và viết bước nâng cấp.
export const CART_STORAGE_KEY = "j7.cart.v1";
export const CART_VERSION = 1;

// Chặn dữ liệu bị sửa tay quá lớn.
const MAX_LINES = 100;

export type CartLine = {
  productId: string;
  quantity: number;
  // Ảnh chụp nhanh tại thời điểm thêm vào giỏ.
  name: string;
  priceVnd: number;
  imageUrl: string | null;
  stockQuantity: number;
};

// Các trường của sản phẩm được chụp nhanh vào giỏ (đủ để hiển thị giỏ mà không gọi server).
export type CartProductSnapshot = Pick<Product, "id" | "name" | "priceVnd" | "imageUrl" | "stockQuantity">;

// added: đã thêm đủ. capped: chạm tồn kho tối đa (chỉ thêm được một phần hoặc không thêm được). soldOut: hết hàng.
export type AddToCartResult = "added" | "capped" | "soldOut";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Chỉ nhận ảnh https, đường dẫn tuyệt đối trong site (/...) hoặc data:image/. Còn lại coi như không có ảnh.
// "//host/..." (protocol-relative) bị loại vì có thể trỏ ra ngoài.
function normalizeImageUrl(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  if (value.startsWith("https://") || value.startsWith("data:image/")) {
    return value;
  }

  if (value.startsWith("/") && !value.startsWith("//")) {
    return value;
  }

  return null;
}

// Kiểm tra một dòng đọc từ localStorage. Trả null nếu dòng không hợp lệ (dòng đó bị bỏ).
function parseLine(candidate: unknown): CartLine | null {
  if (!isRecord(candidate)) {
    return null;
  }

  const { productId, quantity, name, priceVnd, imageUrl, stockQuantity } = candidate;

  if (typeof productId !== "string" || productId === "" || typeof name !== "string") {
    return null;
  }

  // Giá: số nguyên VND không âm. Tồn kho: số nguyên >= 1 (hết hàng thì không thể nằm trong giỏ).
  if (typeof priceVnd !== "number" || !Number.isSafeInteger(priceVnd) || priceVnd < 0) {
    return null;
  }

  if (typeof stockQuantity !== "number" || !Number.isSafeInteger(stockQuantity) || stockQuantity < 1) {
    return null;
  }

  // Số lượng: phải là số nguyên; nếu ngoài khoảng 1..stockQuantity thì kẹp lại thay vì bỏ dòng.
  if (typeof quantity !== "number" || !Number.isInteger(quantity)) {
    return null;
  }

  const clampedQuantity = Math.min(Math.max(quantity, 1), stockQuantity);

  // Thành tiền phải tính được chính xác.
  if (!Number.isSafeInteger(priceVnd * clampedQuantity)) {
    return null;
  }

  return { productId, quantity: clampedQuantity, name, priceVnd, imageUrl: normalizeImageUrl(imageUrl), stockQuantity };
}

// Đọc chuỗi thô từ localStorage. JSON hỏng, sai phiên bản hoặc sai dạng -> giỏ rỗng.
// Từng dòng sai bị bỏ; productId trùng chỉ giữ dòng đầu tiên.
export function parseCart(raw: string | null): CartLine[] {
  if (raw === null || raw === "") {
    return [];
  }

  let data: unknown;

  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }

  if (!isRecord(data) || data.v !== CART_VERSION || !Array.isArray(data.lines)) {
    return [];
  }

  const lines: CartLine[] = [];
  const seen = new Set<string>();

  for (const candidate of data.lines) {
    if (lines.length >= MAX_LINES) {
      break;
    }

    const line = parseLine(candidate);

    if (line && !seen.has(line.productId)) {
      seen.add(line.productId);
      lines.push(line);
    }
  }

  return lines;
}

export function serializeCart(lines: readonly CartLine[]): string {
  return JSON.stringify({ v: CART_VERSION, lines });
}

// Thêm sản phẩm vào giỏ (mặc định 1 cái). Sản phẩm đã có thì cộng dồn số lượng, tối đa bằng tồn kho hiện tại
// của sản phẩm, đồng thời làm mới ảnh chụp nhanh (tên, giá, ảnh, tồn kho). Hết hàng thì không đổi gì.
export function addToCart(
  lines: readonly CartLine[],
  product: CartProductSnapshot,
  quantity = 1,
): { lines: readonly CartLine[]; result: AddToCartResult } {
  const stockQuantity = Math.floor(product.stockQuantity);

  if (!Number.isSafeInteger(stockQuantity) || stockQuantity < 1) {
    return { lines, result: "soldOut" };
  }

  const amount = Number.isInteger(quantity) && quantity >= 1 ? quantity : 1;
  const existing = lines.find((line) => line.productId === product.id);
  const wanted = (existing?.quantity ?? 0) + amount;
  const nextQuantity = Math.min(wanted, stockQuantity);
  const result: AddToCartResult = wanted > stockQuantity ? "capped" : "added";

  const nextLine: CartLine = {
    productId: product.id,
    quantity: nextQuantity,
    name: product.name,
    priceVnd: product.priceVnd,
    imageUrl: normalizeImageUrl(product.imageUrl),
    stockQuantity,
  };

  if (!existing) {
    return { lines: [...lines, nextLine], result };
  }

  return { lines: lines.map((line) => (line.productId === product.id ? nextLine : line)), result };
}

// Đặt số lượng cho một dòng, kẹp trong 1..stockQuantity của dòng đó. Giá trị không phải số hữu hạn hoặc không tìm
// thấy dòng thì không đổi. Trả về cùng mảng cũ khi không có gì thay đổi (giúp React không render lại thừa).
export function setQuantity(lines: readonly CartLine[], productId: string, quantity: number): readonly CartLine[] {
  if (!Number.isFinite(quantity)) {
    return lines;
  }

  const target = lines.find((line) => line.productId === productId);

  if (!target) {
    return lines;
  }

  const nextQuantity = Math.min(Math.max(Math.trunc(quantity), 1), target.stockQuantity);

  if (nextQuantity === target.quantity) {
    return lines;
  }

  return lines.map((line) => (line.productId === productId ? { ...line, quantity: nextQuantity } : line));
}

export function removeLine(lines: readonly CartLine[], productId: string): readonly CartLine[] {
  const next = lines.filter((line) => line.productId !== productId);

  return next.length === lines.length ? lines : next;
}

// Thành tiền một dòng = đơn giá x số lượng (VND, số nguyên).
export function lineTotal(line: CartLine): number {
  return line.priceVnd * line.quantity;
}

// Tổng tạm tính của giỏ, dựa trên giá lúc thêm (giá cuối cùng do server tính).
export function cartTotal(lines: readonly CartLine[]): number {
  return lines.reduce((sum, line) => sum + lineTotal(line), 0);
}

// Tổng số lượng hàng trong giỏ (cộng quantity của mọi dòng), ví dụ để hiện số trên Header. Giỏ rỗng trả 0.
// Đây là tổng số lượng, không phải số dòng khác nhau.
export function cartItemCount(lines: readonly CartLine[]): number {
  return lines.reduce((sum, line) => sum + line.quantity, 0);
}
