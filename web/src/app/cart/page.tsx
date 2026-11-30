import { CartView } from "../../components/cart/CartView";
import styles from "../../components/home/home.module.css";

// Server Component: chỉ dựng khung trang. Phần đọc localStorage nằm trong CartView (Client Component).
export default function Page() {
  return (
    <div className={styles.home}>
      <div className={styles.container}>
        <div className={styles.section}>
          <CartView />
        </div>
      </div>
    </div>
  );
}
