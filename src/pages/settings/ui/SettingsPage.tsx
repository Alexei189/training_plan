import {
  useConnectGarminMutation,
  useGetGarminConnectionQuery,
} from "@/entities/garmin-connection";

import styles from "./SettingsPage.module.css";

function isAuthorize(
  result: { authorizeUrl: string } | { status: string },
): result is { authorizeUrl: string } {
  return "authorizeUrl" in result;
}

function SettingsPage() {
  const { data } = useGetGarminConnectionQuery();
  const [connectGarmin, { isLoading }] = useConnectGarminMutation();

  async function onConnect() {
    try {
      const result = await connectGarmin().unwrap();

      if (isAuthorize(result)) {
        window.location.assign(result.authorizeUrl);
      }
    } catch {
      // Состояние на экране остаётся прежним, пока сервер не подтвердит согласие.
    }
  }

  return (
    <main className={styles.root}>
      <h1>Профиль</h1>
      {data ? (
        <>
          <p className={styles.status}>
            {data.status === "connected"
              ? "Garmin подключён"
              : "Garmin не подключён"}
          </p>
          {data.status === "disconnected" ? (
            <button
              className={styles.action}
              type="button"
              onClick={() => void onConnect()}
              disabled={isLoading}
            >
              Подключить Garmin
            </button>
          ) : null}
        </>
      ) : null}
    </main>
  );
}

export default SettingsPage;
