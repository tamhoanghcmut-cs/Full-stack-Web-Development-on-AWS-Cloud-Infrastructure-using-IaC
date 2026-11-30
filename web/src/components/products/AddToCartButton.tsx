"use client";

import Link from "next/link";
import { useId, useState } from "react";
import type { AddToCartResult, CartProductSnapshot } from "../../lib/cart/cart";
import { useCart } from "../../lib/cart/use-cart";
import styles from "./products.module.css";

const messages: Record<AddToCartResult, string> = {
  added: "Đã thêm vào giỏ.",
  capped: "Giỏ đã có tối đa số lượng còn hàng.",
  soldOut: "Sản phẩm đã hết hàng.",
};

// Chỉ nhận các trường cần cho ảnh chụp nhanh trong giỏ, để dữ liệu truyền từ Server Component gọn.
export function AddToCartButton({ product }: { product: CartProductSnapshot }) {
  const { add, persistFailed } = useCart();
  const noteId = useId();
  const soldOut = product.stockQuantity <= 0;
  // `clicks` đổi sau mỗi lần bấm để thông báo giống hệt lần trước vẫn được trình đọc màn hình đọc lại.
  const [feedback, setFeedback] = useState<{ result: AddToCartResult; clicks: number } | null>(null);

  function handleClick() {
    const result = add(product);

    setFeedback((previous) => ({ result, clicks: (previous?.clicks ?? 0) + 1 }));
  }

  return (
    <>
      <div className={styles.actions}>
        {/* Không tắt nút khi chạm trần (chỉ hiện thông báo): nút disabled sẽ làm mất focus bàn phím ngay lúc bấm. */}
        <button
          type="button"
          className={styles.addToCart}
          disabled={soldOut}
          aria-describedby={soldOut ? noteId : undefined}
          onClick={handleClick}
        >
          Thêm vào giỏ
        </button>
        {soldOut && <p id={noteId} className={styles.note}>Hết hàng</p>}
      </div>
      {/* Vùng thông báo luôn có mặt trong DOM để thay đổi nội dung được đọc ra. */}
      <div className={styles.cartStatus} role="status">
        {feedback && (
          <p key={feedback.clicks} className={styles.message}>
            {messages[feedback.result]}
            {feedback.result === "added" && (
              <>
                {" "}
                <Link href="/cart" className={styles.cartLink}>Xem giỏ hàng</Link>
              </>
            )}
          </p>
        )}
      </div>
      {persistFailed && (
        <p className={styles.warning} role="alert">
          Không lưu được giỏ hàng trên trình duyệt này, giỏ sẽ mất khi tải lại trang.
        </p>
      )}
    </>
  );
}
