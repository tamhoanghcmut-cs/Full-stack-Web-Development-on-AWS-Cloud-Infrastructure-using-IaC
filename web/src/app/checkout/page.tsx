import { CheckoutForm } from "../../components/checkout/CheckoutForm";
import styles from "../../components/home/home.module.css";

// Server Component: chỉ dựng khung trang. Phần đọc giỏ (localStorage) và gửi đơn nằm trong CheckoutForm (Client Component).
export default function Page() {
  return (
    <div className={styles.home}>
      <div className={styles.container}>
        <div className={styles.section}>
          <CheckoutForm />
        </div>
      </div>
    </div>
  );
}
