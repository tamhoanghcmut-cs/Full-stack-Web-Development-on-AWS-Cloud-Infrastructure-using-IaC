import { CART_STORAGE_KEY, parseCart, serializeCart, type CartLine } from "./cart";

// Store giỏ hàng ở mức module, dùng với useSyncExternalStore (xem use-cart.ts).
// Chỉ import file này từ Client Component. Không đụng localStorage hay window lúc import hoặc lúc render ở server:
// mọi truy cập nằm trong hàm và trong try/catch (localStorage có thể bị chặn hoặc đầy, nhất là ở chế độ riêng tư).

type Cart = readonly CartLine[];

// Giỏ rỗng cố định. Luôn trả đúng hằng số này (không tạo mảng [] mới) mỗi khi giỏ rỗng.
export const EMPTY_CART: Cart = [];

const listeners = new Set<() => void>();

// Cache theo chuỗi thô đã đọc từ localStorage.
// VÌ SAO SNAPSHOT PHẢI ỔN ĐỊNH: useSyncExternalStore gọi getSnapshot() nhiều lần mỗi lần render và so sánh kết quả
// bằng Object.is. Nếu mỗi lần gọi lại parse ra một mảng mới thì hai lần gọi liên tiếp luôn "khác nhau", React cho
// rằng dữ liệu vừa đổi và render lại mãi (lặp vô hạn, báo "The result of getSnapshot should be cached").
// Vì vậy chỉ parse lại khi chuỗi thô thật sự đổi, còn lại trả đúng mảng đã cache.
let cacheValid = false;
let cachedRaw: string | null = null;
let cachedLines: Cart = EMPTY_CART;

// Khi ghi localStorage lỗi, giữ giỏ trong bộ nhớ của phiên (mất khi tải lại trang) và bật cờ để giao diện cảnh báo.
let memoryLines: Cart | null = null;
let persistFailed = false;

function readRaw(): string | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return window.localStorage.getItem(CART_STORAGE_KEY);
  } catch {
    // localStorage bị chặn: coi như chưa có dữ liệu đã lưu.
    return null;
  }
}

function notify() {
  listeners.forEach((listener) => listener());
}

export function getSnapshot(): Cart {
  if (memoryLines !== null) {
    return memoryLines;
  }

  const raw = readRaw();

  if (cacheValid && raw === cachedRaw) {
    return cachedLines;
  }

  const parsed = parseCart(raw);

  cacheValid = true;
  cachedRaw = raw;
  cachedLines = parsed.length === 0 ? EMPTY_CART : parsed;

  return cachedLines;
}

// Trên server (và lần render đầu khi hydrate) luôn là giỏ rỗng để HTML khớp, không lệch hydration.
export function getServerSnapshot(): Cart {
  return EMPTY_CART;
}

// Cờ "không lưu được" cũng là giá trị nguyên thủy nên tự ổn định.
export function getPersistFailedSnapshot(): boolean {
  return persistFailed;
}

export function getServerPersistFailedSnapshot(): boolean {
  return false;
}

// Ghi giỏ mới: lưu vào localStorage, cập nhật cache rồi báo cho mọi nơi đang lắng nghe (cùng tab).
// Truyền đúng mảng đang có (cùng tham chiếu) thì bỏ qua, không ghi và không báo.
export function replaceLines(next: Cart): void {
  if (next === getSnapshot()) {
    return;
  }

  const normalized = next.length === 0 ? EMPTY_CART : next;

  try {
    let raw: string | null = null;

    if (normalized.length === 0) {
      window.localStorage.removeItem(CART_STORAGE_KEY);
    } else {
      raw = serializeCart(normalized);
      window.localStorage.setItem(CART_STORAGE_KEY, raw);
    }

    memoryLines = null;
    persistFailed = false;
    // Cache đúng mảng vừa ghi để lần getSnapshot() tiếp theo trả cùng tham chiếu mà không phải parse lại.
    cacheValid = true;
    cachedRaw = raw;
    cachedLines = normalized;
  } catch {
    memoryLines = normalized;
    persistFailed = true;
  }

  notify();
}

// Sự kiện "storage" chỉ bắn ở các tab khác khi localStorage đổi; key === null nghĩa là bị xóa toàn bộ.
// Tab khác ghi được nghĩa là localStorage đang dùng được, nên bỏ bản giữ trong bộ nhớ và đọc lại.
function handleStorage(event: StorageEvent) {
  if (event.key !== null && event.key !== CART_STORAGE_KEY) {
    return;
  }

  memoryLines = null;
  persistFailed = false;
  notify();
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  if (listeners.size === 1) {
    window.addEventListener("storage", handleStorage);
  }

  return () => {
    listeners.delete(listener);

    if (listeners.size === 0) {
      window.removeEventListener("storage", handleStorage);
    }
  };
}
