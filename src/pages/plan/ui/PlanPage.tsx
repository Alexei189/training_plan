import { Link } from "react-router-dom";

import { CalendarBar } from "@/widgets/calendar-bar";
import { DayView } from "@/widgets/day-view";
import { selectCurrentDate } from "@/features/select-day";
import { selectSessionProfile } from "@/entities/session";
import { appRoutes } from "@/shared/config/routes";
import { useAppSelector } from "@/shared/lib/redux";

import styles from "./PlanPage.module.css";

function PlanPage() {
  const profile = useAppSelector(selectSessionProfile);
  const currentDate = useAppSelector(selectCurrentDate);
  const athleteId = profile?.athleteId;

  return (
    <div className={styles.root}>
      <Link className={styles.todayLink} to={appRoutes.today}>
        Сегодня
      </Link>
      <Link className={styles.todayLink} to={appRoutes.workouts}>
        Мои тренировки
      </Link>
      <Link className={styles.todayLink} to={appRoutes.settings}>
        Профиль
      </Link>
      <div className={styles.body}>
        <CalendarBar />
        {athleteId ? (
          <DayView date={currentDate} athleteId={athleteId} density="history" />
        ) : null}
      </div>
    </div>
  );
}

export default PlanPage;
