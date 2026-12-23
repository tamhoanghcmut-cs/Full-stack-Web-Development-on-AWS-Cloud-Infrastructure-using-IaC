// Định dạng giá VND, ví dụ 590000 -> "590.000 ₫". Giá trong dự án là số nguyên VND (api-contract.md).
const priceFormatter = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });

export function formatPriceVnd(amountVnd: number): string {
  return priceFormatter.format(amountVnd);
}
