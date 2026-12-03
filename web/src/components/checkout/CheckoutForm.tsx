"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { cartTotal, lineTotal } from "../../lib/cart/cart";
import { useCart } from "../../lib/cart/use-cart";
import {
  validateCheckoutForm,
  type CheckoutField,
  type CheckoutFieldErrors,
  type CheckoutFormValues,
} from "../../lib/checkout/validate";
import { submitOrder, type SubmitOrderResult } from "../../lib/checkout/submit-order";
import { formatPriceVnd } from "../../lib/format/price";
import styles from "./checkout.module.css";

type SubmitFailure = Exclude<SubmitOrderResult, { kind: "ok" }>;

const EMPTY_VALUES: CheckoutFormValues = { customerName: "", phone: "", shippingAddress: "" };
const FIELD_ORDER: readonly CheckoutField[] = ["customerName", "phone", "shippingAddress"];
const FIELD_LABELS: Record<CheckoutField, string> = {
  customerName: "Họ và tên",
  phone: "Số điện thoại",
  shippingAddress: "Địa chỉ giao hàng",
};

// Thông báo cố định theo loại lỗi. Không hiển thị `message` của server cho người dùng.
// TODO(WEB-04, owner=Phát): Hoàn thiện outOfStock/productNotFound khi API trả chi tiết productId và số tồn còn lại
// (hiện chỉ dùng được phần có sẵn: nêu tên sản phẩm nếu productId khớp một dòng trong giỏ).
// TODO(WEB-04, owner=Phát): Bổ sung kênh liên hệ hoặc trang tra cứu đơn khi có, để người dùng kiểm tra đơn sau lỗi mạng.
const OUT_OF_STOCK_MESSAGE = "Một số sản phẩm không đủ tồn kho hoặc không còn bán. Vui lòng kiểm tra lại giỏ hàng.";
const SUBMIT_ERROR_MESSAGES: Record<SubmitFailure["kind"], ReactNode> = {
  outOfStock: OUT_OF_STOCK_MESSAGE,
  productNotFound: OUT_OF_STOCK_MESSAGE,
  validation: "Thông tin đặt hàng chưa hợp lệ. Vui lòng kiểm tra lại các trường.",
  server: "Hệ thống đang gặp sự cố. Vui lòng thử lại sau.",
  network: (
    <>
      Chưa nhận được phản hồi từ máy chủ, có thể do mất kết nối. <strong>Đơn hàng có thể đã được tạo.</strong> Vui lòng chờ
      một lúc và kiểm tra lại trước khi đặt lại để tránh trùng đơn. Giỏ hàng và thông tin của bạn vẫn được giữ nguyên.
    </>
  ),
  timeout: (
    <>
      Máy chủ phản hồi quá lâu nên chưa rõ đơn hàng đã được tạo hay chưa. <strong>Đơn hàng có thể đã được tạo.</strong> Vui
      lòng chờ một lúc và kiểm tra lại trước khi đặt lại để tránh trùng đơn. Giỏ hàng và thông tin của bạn vẫn được giữ
      nguyên.
    </>
  ),
};

// Chỉ ghi kind, status và code (không ghi tên, số điện thoại hay địa chỉ).
function logFailure(result: SubmitFailure) {
  console.error("Checkout failed", {
    kind: result.kind,
    status: "status" in result ? result.status : undefined,
    code: "code" in result ? result.code : undefined,
  });
}

type Confirmation = { orderId?: string; totalVnd?: number };

export function CheckoutForm() {
  const { lines, hydrated, persistFailed, remove, clear } = useCart();
  const baseId = useId();
  const ids = {
    summaryTitle: `${baseId}-summary-title`,
    customerName: `${baseId}-customer-name`,
    phone: `${baseId}-phone`,
    phoneHint: `${baseId}-phone-hint`,
    shippingAddress: `${baseId}-shipping-address`,
    error: (field: CheckoutField) => `${baseId}-${field}-error`,
  };

  const [values, setValues] = useState<CheckoutFormValues>(EMPTY_VALUES);
  const [fieldErrors, setFieldErrors] = useState<CheckoutFieldErrors>({});
  // Các trường sai ở lần bấm "Đặt hàng" gần nhất (chỉ đổi khi bấm lại, để vùng tóm tắt không bị đọc lại mỗi lần gõ).
  const [invalidFields, setInvalidFields] = useState<readonly CheckoutField[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<SubmitFailure | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  // Cờ chặn gửi trùng (kể cả bấm Enter liên tục). Dùng ref để có hiệu lực ngay, không đợi render lại.
  const submittingRef = useRef(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const confirmTitleRef = useRef<HTMLHeadingElement>(null);
  const errorBoxRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const addressRef = useRef<HTMLTextAreaElement>(null);

  // Đặt hàng thành công: đưa focus vào tiêu đề xác nhận.
  useEffect(() => {
    if (confirmation) {
      confirmTitleRef.current?.focus();
    }
  }, [confirmation]);

  // Gửi đơn thất bại: nếu hộp lỗi đang ngoài khung hình thì cuộn vào tầm nhìn (không cuộn nếu đã thấy).
  useEffect(() => {
    if (submitError) {
      errorBoxRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [submitError]);

  function focusField(field: CheckoutField) {
    const target = field === "customerName" ? nameRef.current : field === "phone" ? phoneRef.current : addressRef.current;

    target?.focus();
  }

  function updateField(field: CheckoutField, value: string) {
    setValues((previous) => ({ ...previous, [field]: value }));
    // Người dùng đang sửa trường này: bỏ lỗi của riêng trường đó.
    setFieldErrors((previous) => {
      if (!previous[field]) {
        return previous;
      }

      const next = { ...previous };
      delete next[field];

      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submittingRef.current || lines.length === 0) {
      return;
    }

    setSubmitError(null);

    const validation = validateCheckoutForm(values);

    if (!validation.ok) {
      const invalid = FIELD_ORDER.filter((field) => validation.errors[field] !== undefined);

      setFieldErrors(validation.errors);
      setInvalidFields(invalid);
      focusField(invalid[0]);

      return;
    }

    setFieldErrors({});
    setInvalidFields([]);
    submittingRef.current = true;
    setSubmitting(true);

    try {
      // Chỉ gửi productId và quantity; giá và tồn kho do server tự lấy từ DB.
      const result = await submitOrder({
        ...validation.value,
        items: lines.map(({ productId, quantity }) => ({ productId, quantity })),
      });

      if (result.kind === "ok") {
        // Xác nhận được ưu tiên hơn "giỏ trống" nên đặt trước khi xóa giỏ. Xóa giỏ CHỈ khi nhận 201.
        setConfirmation({ orderId: result.orderId, totalVnd: result.totalVnd });
        setValues(EMPTY_VALUES);
        clear();
      } else {
        logFailure(result);
        setSubmitError(result);
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  function removeRelatedProduct(productId: string) {
    remove(productId);
    setSubmitError(null);
    titleRef.current?.focus();
  }

  if (confirmation) {
    const { orderId, totalVnd } = confirmation;

    return (
      <div className={styles.checkout}>
        <div className={styles.confirmation}>
          <h1 ref={confirmTitleRef} tabIndex={-1} className={styles.title}>Đặt hàng thành công</h1>
          <dl className={styles.orderInfo}>
            {orderId !== undefined && (
              <>
                <dt>Mã đơn</dt>
                <dd>{orderId}</dd>
              </>
            )}
            {totalVnd !== undefined && (
              <>
                <dt>Tổng tiền</dt>
                <dd>{formatPriceVnd(totalVnd)}</dd>
              </>
            )}
            <dt>Thanh toán</dt>
            <dd>Khi nhận hàng (COD)</dd>
          </dl>
          {orderId === undefined && (
            <p className={styles.confirmNote}>
              <strong>Lưu ý:</strong> đơn hàng đã được tạo nhưng hệ thống chưa trả về mã đơn. Bạn không cần đặt lại.
            </p>
          )}
          <p className={styles.confirmNote}>
            Bạn thanh toán bằng tiền mặt cho nhân viên giao hàng khi nhận hàng. Tổng tiền cuối cùng do máy chủ tính.
          </p>
          <div className={styles.confirmActions}>
            <Link href="/products" className={styles.primaryLink}>Tiếp tục mua sắm</Link>
          </div>
        </div>
      </div>
    );
  }

  const relatedProductId =
    submitError && (submitError.kind === "outOfStock" || submitError.kind === "productNotFound")
      ? submitError.productId
      : undefined;
  const relatedLine = relatedProductId ? lines.find((line) => line.productId === relatedProductId) : undefined;
  const stockProblem = submitError?.kind === "outOfStock" || submitError?.kind === "productNotFound";

  return (
    <div className={styles.checkout}>
      <h1 ref={titleRef} tabIndex={-1} className={styles.title}>Đặt hàng COD</h1>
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
          <section className={styles.summary} aria-labelledby={ids.summaryTitle}>
            <div className={styles.summaryHeader}>
              <h2 id={ids.summaryTitle} className={styles.summaryTitle}>Đơn hàng của bạn</h2>
              <Link href="/cart" className={styles.textLink}>Sửa giỏ hàng</Link>
            </div>
            <ul className={styles.summaryList}>
              {lines.map((line) => (
                <li key={line.productId} className={styles.summaryItem}>
                  <span className={styles.itemName}>
                    {line.name} <span className={styles.itemQuantity}>× {line.quantity}</span>
                  </span>
                  <span className={styles.itemTotal}>{formatPriceVnd(lineTotal(line))}</span>
                </li>
              ))}
            </ul>
            <div className={styles.subtotal}>
              <span className={styles.subtotalLabel}>Tạm tính</span>
              <span className={styles.subtotalValue}>{formatPriceVnd(cartTotal(lines))}</span>
            </div>
            <p className={styles.note}>Giá cuối cùng do máy chủ tính khi đặt hàng.</p>
          </section>

          <form className={styles.form} onSubmit={handleSubmit} noValidate aria-busy={submitting}>
            <div className={styles.field}>
              <label htmlFor={ids.customerName} className={styles.label}>{FIELD_LABELS.customerName}</label>
              <input
                ref={nameRef}
                id={ids.customerName}
                name="customerName"
                type="text"
                autoComplete="name"
                className={styles.input}
                value={values.customerName}
                onChange={(event: ChangeEvent<HTMLInputElement>) => updateField("customerName", event.target.value)}
                aria-invalid={fieldErrors.customerName ? true : undefined}
                aria-describedby={fieldErrors.customerName ? ids.error("customerName") : undefined}
              />
              {fieldErrors.customerName && (
                <p id={ids.error("customerName")} className={styles.fieldError}>Lỗi: {fieldErrors.customerName}</p>
              )}
            </div>

            <div className={styles.field}>
              <label htmlFor={ids.phone} className={styles.label}>{FIELD_LABELS.phone}</label>
              <input
                ref={phoneRef}
                id={ids.phone}
                name="phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                className={styles.input}
                value={values.phone}
                onChange={(event: ChangeEvent<HTMLInputElement>) => updateField("phone", event.target.value)}
                aria-invalid={fieldErrors.phone ? true : undefined}
                aria-describedby={fieldErrors.phone ? `${ids.phoneHint} ${ids.error("phone")}` : ids.phoneHint}
              />
              <p id={ids.phoneHint} className={styles.hint}>Ví dụ: 0900 000 000</p>
              {fieldErrors.phone && <p id={ids.error("phone")} className={styles.fieldError}>Lỗi: {fieldErrors.phone}</p>}
            </div>

            <div className={styles.field}>
              <label htmlFor={ids.shippingAddress} className={styles.label}>{FIELD_LABELS.shippingAddress}</label>
              <textarea
                ref={addressRef}
                id={ids.shippingAddress}
                name="shippingAddress"
                rows={3}
                autoComplete="street-address"
                className={styles.input}
                value={values.shippingAddress}
                onChange={(event: ChangeEvent<HTMLTextAreaElement>) => updateField("shippingAddress", event.target.value)}
                aria-invalid={fieldErrors.shippingAddress ? true : undefined}
                aria-describedby={fieldErrors.shippingAddress ? ids.error("shippingAddress") : undefined}
              />
              {fieldErrors.shippingAddress && (
                <p id={ids.error("shippingAddress")} className={styles.fieldError}>Lỗi: {fieldErrors.shippingAddress}</p>
              )}
            </div>

            {/* Hộp lỗi nằm ngay phía trên nút "Đặt hàng". Hai hộp không bao giờ hiện cùng lúc. */}
            {invalidFields.length > 0 && (
              <div role="alert" className={styles.errorBox}>
                <p className={styles.errorTitle}>Vui lòng kiểm tra lại {invalidFields.length} trường sau:</p>
                <ul className={styles.errorList}>
                  {invalidFields.map((field) => (
                    <li key={field}>{FIELD_LABELS[field]}</li>
                  ))}
                </ul>
              </div>
            )}
            {submitError && (
              <div ref={errorBoxRef} role="alert" className={styles.errorBox}>
                <p className={styles.errorText}>{SUBMIT_ERROR_MESSAGES[submitError.kind]}</p>
                {relatedLine && (
                  <p className={styles.errorText}>
                    Sản phẩm liên quan: <strong>{relatedLine.name}</strong>.
                  </p>
                )}
                {stockProblem && (
                  <div className={styles.errorActions}>
                    <Link href="/cart" className={styles.textLink}>Về giỏ hàng</Link>
                    {submitError.kind === "productNotFound" && relatedLine && (
                      <button type="button" className={styles.secondaryButton} onClick={() => removeRelatedProduct(relatedLine.productId)}>
                        Gỡ khỏi giỏ
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* aria-disabled (không dùng disabled) để nút không mất focus khi đang gửi. */}
            <button type="submit" className={styles.submit} aria-disabled={submitting ? true : undefined}>
              {submitting ? "Đang gửi…" : "Đặt hàng"}
            </button>
            <div role="status" className={styles.statusRegion}>
              {submitting && <p className={styles.message}>Đang gửi đơn hàng…</p>}
            </div>
          </form>
        </>
      )}
    </div>
  );
}
