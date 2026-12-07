import { LoginForm } from "@/features/login";

import styles from "./LoginPage.module.css";

function LoginPage() {
  return (
    <main className={styles.page}>
      <LoginForm />
    </main>
  );
}

export default LoginPage;
