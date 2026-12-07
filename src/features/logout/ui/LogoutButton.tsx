import { useNavigate } from "react-router-dom";

import { persistSession, useLogoutMutation } from "@/entities/session";
import { appRoutes } from "@/shared/config/routes";

import styles from "./LogoutButton.module.css";

function LogoutButton() {
  const navigate = useNavigate();
  const [logout, { isLoading }] = useLogoutMutation();

  async function onClick() {
    try {
      await logout().unwrap();
      persistSession(null);
      navigate(appRoutes.login, { replace: true });
    } catch {
      // Сессия остаётся, пока выход не подтверждён.
    }
  }

  return (
    <button
      className={styles.button}
      type="button"
      onClick={() => void onClick()}
      disabled={isLoading}
    >
      Выйти
    </button>
  );
}

export default LogoutButton;
