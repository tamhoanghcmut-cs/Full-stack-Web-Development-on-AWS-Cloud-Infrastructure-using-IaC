"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import { cartTotal, lineTotal, type CartLine } from "../../lib/cart/cart";
import { useCart } from "../../lib/cart/use-cart";
import { formatPriceVnd } from "../../lib/format/price";
import styles from "./cart.module.css";

export function CartView() {
  const { lines, hydrated, persistFailed, setQuantity, remove } = useCart();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const checkoutNoteId = useId();
  // `n` đổi sau mỗi thông báo để thông báo giống hệt lần trước vẫn được trình đọc màn hình đọc lại.
  const [status, setStatus] = useState<{ text: string; n: number } | null>(null);

  function announce(text: string) {
    setStatus((previous) => ({ text, n: (previous?.n ?? 0) + 1 }));
  }

  // Nút −/+ ở biên dùng aria-disabled (không dùng disabled) nên vẫn bấm được: ở đây chặn và báo lý do.
  function changeQuantity(line: CartLine, next: number) {
    if (next < 1) {
      announce("Số lượng tối thiểu là 1. Dùng nút Xóa để bỏ sản phẩm khỏi giỏ.");
      return;
    }

    if (next > line.stockQuantity) {
      announce(`Đã đạt số lượng tối đa còn hàng của ${line.name}.`);
      return;
    }

    setQuantity(line.productId, next);
    announce(`Số lượng ${line.name}: ${next}.`);
  }

  function removeFromCart(line: CartLine) {
    remove(line.productId);
    announce(`Đã xóa ${line.name} khỏi giỏ.`);
    // Dòng vừa xóa (kèm nút đang focus) biến mất, đưa focus về tiêu đề để người dùng bàn phím không mất vị trí.
    headingRef.current?.focus();
  }

  return (
    <div className={styles.cart}>
      <h1 ref={headingRef} tabIndex={-1} className={styles.title}>Giỏ hàng</h1>
      {/* Vùng thông báo luôn có mặt trong DOM để thay đổi nội dung được đọc ra. */}
      <div role="status" className={styles.statusRegion}>
        {status && <p key={status.n} className={styles.message}>{status.text}</p>}
      </div>
      {persistFailed && (
        <p className={styles.warning} role="alert">
          Không lưu được giỏ hàng trên trình duyệt này, giỏ sẽ mất khi tải lại trang.
        </p>
      )}
      {!hydrated ? (
        // Server và lần render đầu của client chưa đọc được localStorage: không hiện "Giỏ hàng trống" sai.
        <p className={styles.loading} role="status">Đang tải giỏ hàng…</p>
      ) : lines.length === 0 ? (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>Giỏ hàng trống</p>
          <Link href="/products" className={styles.primaryLink}>Xem sản phẩm</Link>
        </div>
      ) : (
        <>
          <ul className={styles.lines}>
            {lines.map((line) => (
              <li key={line.productId} className={styles.line}>
                <div className={styles.art}>
                  {line.imageUrl ? (
                    // Ảnh catalog có thể nằm ở origin media được duyệt, không phụ thuộc Next image optimizer.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={line.imageUrl} alt={line.name} loading="lazy" />
                  ) : (
                    <span className={styles.noImage}>Chưa có ảnh</span>
                  )}
                </div>
                <div className={styles.info}>
                  <Link href={`/products/${encodeURIComponent(line.productId)}`} className={styles.name}>{line.name}</Link>
                  <p className={styles.unitPrice}>{formatPriceVnd(line.priceVnd)}</p>
                </div>
                <div className={styles.controls}>
                  <div className={styles.stepper} role="group" aria-label={`Số lượng ${line.name}`}>
                    <button
                      type="button"
                      className={styles.stepButton}
                      aria-label={`Giảm số lượng ${line.name}`}
                      aria-disabled={line.quantity <= 1 ? true : undefined}
                      onClick={() => changeQuantity(line, line.quantity - 1)}
                    >
                      −
                    </button>
                    <span className={styles.quantity}>{line.quantity}</span>
                    <button
                      type="button"
                      className={styles.stepButton}
                      aria-label={`Tăng số lượng ${line.name}`}
                      aria-disabled={line.quantity >= line.stockQuantity ? true : undefined}
                      onClick={() => changeQuantity(line, line.quantity + 1)}
                    >
                      +
                    </button>
                  </div>
                  <p className={styles.lineTotal}>{formatPriceVnd(lineTotal(line))}</p>
                  <button
                    type="button"
                    className={styles.remove}
                    aria-label={`Xóa ${line.name} khỏi giỏ`}
                    onClick={() => removeFromCart(line)}
                  >
                    Xóa
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <div className={styles.summary}>
            <p className={styles.totalLabel}>Tạm tính</p>
            <p className={styles.total}>{formatPriceVnd(cartTotal(lines))}</p>
            <p className={styles.totalNote}>Giá cuối cùng do máy chủ tính khi đặt hàng.</p>
            {/* TODO(WEB-04, owner=Phát): Nối nút "Đặt hàng" với checkout COD. Nghiệm thu: giỏ chỉ được xóa khi nhận 201, lỗi 409 giữ giỏ. */}
            <button type="button" className={styles.checkout} disabled aria-describedby={checkoutNoteId}>Đặt hàng</button>
            <p id={checkoutNoteId} className={styles.note}>Sắp có</p>
          </div>
        </>
      )}
    </div>
  );
}
