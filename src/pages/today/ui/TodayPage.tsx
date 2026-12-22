import { Link } from "react-router-dom";

import { DayView } from "@/widgets/day-view";
import { LogoutButton } from "@/features/logout";
import { selectSessionProfile } from "@/entities/session";
import { appRoutes } from "@/shared/config/routes";
import { todayInTimeZone } from "@/shared/lib/date";
import { useAppSelector } from "@/shared/lib/redux";

import styles from "./TodayPage.module.css";

const SESSION_EXPIRY_NOTICE =
  "Сессия скоро истечёт. Войдите заново, чтобы открыть план без формы.";

const DAY_MS = 24 * 60 * 60 * 1000;

function isSessionExpiringSoon(expiresAt: string, now = Date.now()): boolean {
  const expires = Date.parse(expiresAt);
  const remaining = expires - now;

  return remaining > 0 && remaining <= DAY_MS;
}

function TodayPage() {
  const profile = useAppSelector(selectSessionProfile);

  if (!profile?.athleteId) {
    return null;
  }

  const today = todayInTimeZone(profile.timeZone, new Date());
  const showExpiryNotice = isSessionExpiringSoon(profile.expiresAt);

  return (
    <main className={styles.root}>
      <DayView
        date={today}
        athleteId={profile.athleteId}
        density="today"
        cacheToday
      />
      {showExpiryNotice ? (
        <p className={styles.expiry}>{SESSION_EXPIRY_NOTICE}</p>
      ) : null}
      <Link className={styles.link} to={appRoutes.plan}>
        Другие дни
      </Link>
      <Link className={styles.link} to={appRoutes.workouts}>
        Мои тренировки
      </Link>
      <Link className={styles.link} to={appRoutes.settings}>
        Профиль
      </Link>
      <div className={styles.logout}>
        <LogoutButton />
      </div>
    </main>
  );
}

export default TodayPage;
