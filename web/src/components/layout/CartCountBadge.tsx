"use client";

import { cartItemCount } from "../../lib/cart/cart";
import { useCart } from "../../lib/cart/use-cart";
import styles from "./layout.module.css";

// Số lớn hơn ngưỡng này hiển thị "99+" cho gọn; chữ ẩn cho trình đọc màn hình vẫn đọc số thật.
const MAX_DISPLAY_COUNT = 99;

// "link": đặt trong link "Giỏ hàng" -> trình đọc màn hình đọc "Giỏ hàng, N sản phẩm".
// "menu": đặt trong nút Menu (màn hình hẹp) -> đọc "Menu, giỏ hàng có N sản phẩm".
// Vị trí của chấm số do CSS quyết định theo phần tử cha (link hoặc nút Menu), nên prop chỉ đổi chữ ẩn.
export function CartCountBadge({ variant }: { variant: "link" | "menu" }) {
  const { lines, hydrated } = useCart();
  const count = cartItemCount(lines);

  // Server và lần render đầu của client (chưa hydrate) đều trả null nên HTML khớp nhau, không lệch hydration.
  // Giỏ rỗng cũng không hiện gì (không hiện số 0).
  if (!hydrated || count === 0) {
    return null;
  }

  const displayCount = count > MAX_DISPLAY_COUNT ? `${MAX_DISPLAY_COUNT}+` : String(count);
  const spokenText = variant === "link" ? `, ${count} sản phẩm` : `, giỏ hàng có ${count} sản phẩm`;

  return (
    <>
      <span className={styles.cartBadge} aria-hidden="true">{displayCount}</span>
      <span className={styles.visuallyHidden}>{spokenText}</span>
    </>
  );
}
