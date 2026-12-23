import Link from "next/link";
import type { Product } from "../../lib/catalog/product";
import { formatPriceVnd } from "../../lib/format/price";
import { AddToCartButton } from "./AddToCartButton";
import styles from "./products.module.css";

export function ProductDetail({ product }: { product: Product }) {
  const soldOut = product.stockQuantity <= 0;

  return (
    <article className={styles.detail} aria-labelledby="product-title">
      <Link href="/products" className={styles.back}><span aria-hidden="true">←</span> Quay lại danh sách sản phẩm</Link>
      <div className={styles.layout}>
        <div className={styles.art}>
          {product.imageUrl ? (
            // Ảnh catalog có thể nằm ở origin media được duyệt, không phụ thuộc Next image optimizer (giống ProductCard).
            // eslint-disable-next-line @next/next/no-img-element
            <img src={product.imageUrl} alt={product.name} />
          ) : (
            <span className={styles.noImage}>Chưa có ảnh</span>
          )}
        </div>
        <div className={styles.info}>
          <h1 id="product-title" className={styles.name}>{product.name}</h1>
          <p className={styles.price}>{formatPriceVnd(product.priceVnd)}</p>
          <p className={soldOut ? `${styles.stock} ${styles.soldOut}` : styles.stock}>{soldOut ? "Hết hàng" : "Còn hàng"}</p>
          <p className={styles.description}>{product.description}</p>
          <AddToCartButton
            product={{
              id: product.id,
              name: product.name,
              priceVnd: product.priceVnd,
              imageUrl: product.imageUrl,
              stockQuantity: product.stockQuantity,
            }}
          />
        </div>
      </div>
    </article>
  );
}
