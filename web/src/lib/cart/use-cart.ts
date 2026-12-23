"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  addToCart,
  removeLine,
  setQuantity as setLineQuantity,
  type AddToCartResult,
  type CartProductSnapshot,
} from "./cart";
import {
  EMPTY_CART,
  getPersistFailedSnapshot,
  getServerPersistFailedSnapshot,
  getServerSnapshot,
  getSnapshot,
  replaceLines,
  subscribe,
} from "./cart-store";

// "Đã hydrate xong chưa": server và lần render đầu của client là false, các lần sau là true. Dùng để /cart không
// hiện "Giỏ hàng trống" sai trong lúc chưa đọc được localStorage. Không có gì thay đổi nên subscribe là hàm rỗng.
const subscribeNever = () => () => {};
const getHydratedSnapshot = () => true;
const getServerHydratedSnapshot = () => false;

export function useCart() {
  const lines = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const persistFailed = useSyncExternalStore(subscribe, getPersistFailedSnapshot, getServerPersistFailedSnapshot);
  const hydrated = useSyncExternalStore(subscribeNever, getHydratedSnapshot, getServerHydratedSnapshot);

  // Các hàm dưới đọc giỏ hiện tại từ store ở thời điểm gọi (không dùng `lines` của lần render cũ) để không bị
  // dữ liệu cũ khi bấm liên tiếp hoặc khi tab khác vừa đổi giỏ.
  const add = useCallback((product: CartProductSnapshot, quantity?: number): AddToCartResult => {
    const { lines: next, result } = addToCart(getSnapshot(), product, quantity);

    replaceLines(next);

    return result;
  }, []);

  const setQuantity = useCallback((productId: string, quantity: number) => {
    replaceLines(setLineQuantity(getSnapshot(), productId, quantity));
  }, []);

  const remove = useCallback((productId: string) => {
    replaceLines(removeLine(getSnapshot(), productId));
  }, []);

  // Xóa toàn bộ giỏ. Chỉ gọi sau khi đặt hàng thành công (server trả 201), không gọi khi lỗi.
  const clear = useCallback(() => {
    replaceLines(EMPTY_CART);
  }, []);

  return { lines, hydrated, persistFailed, add, setQuantity, remove, clear };
}
