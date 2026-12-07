import { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";

import { persistSession, useLoginMutation } from "@/entities/session";
import { roleHome } from "@/shared/config/roleAccess";

import styles from "./LoginForm.module.css";

function messageOf(error: unknown): string | null {
  if (!error || typeof error !== "object" || !("status" in error)) {
    return null;
  }

  const data = (error as FetchBaseQueryError).data;

  if (
    typeof data === "object" &&
    data !== null &&
    "message" in data &&
    typeof data.message === "string"
  ) {
    return data.message;
  }

  return null;
}

function LoginForm() {
  const navigate = useNavigate();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [submitLogin, { error, isLoading }] = useLoginMutation();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    try {
      const profile = await submitLogin({ login, password }).unwrap();
      persistSession(profile);
      navigate(roleHome[profile.role], { replace: true });
    } catch {
      // Текст ошибки берётся из ответа.
    }
  }

  const message = messageOf(error);

  return (
    <form className={styles.form} onSubmit={onSubmit}>
      <label className={styles.label} htmlFor="login">
        Логин
        <input
          id="login"
          name="login"
          className={styles.input}
          autoComplete="username"
          value={login}
          onChange={(event) => setLogin(event.target.value)}
          required
        />
      </label>
      <label className={styles.label} htmlFor="password">
        Пароль
        <input
          id="password"
          name="password"
          type="password"
          className={styles.input}
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
      </label>
      {message ? (
        <p className={styles.error} role="alert">
          {message}
        </p>
      ) : null}
      <button className={styles.submit} type="submit" disabled={isLoading}>
        Войти
      </button>
    </form>
  );
}

export default LoginForm;
