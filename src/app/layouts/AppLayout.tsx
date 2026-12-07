import { Outlet } from "react-router-dom";

import { TitleBar } from "@/widgets/title-bar";
import { AthleteSelect } from "@/features/select-athlete";
import { selectRole } from "@/entities/session";
import { roles } from "@/shared/config/roles";
import { useAppSelector } from "@/shared/lib/redux";

import { useReturnToCurrentWeek } from "./useReturnToCurrentWeek";

import styles from "./AppLayout.module.css";

export function AppLayout() {
  const role = useAppSelector(selectRole);
  useReturnToCurrentWeek();

  return (
    <div className={styles.root}>
      <div className={styles.header}>
        <TitleBar />
        {role === roles.coach && <AthleteSelect />}
      </div>
      <Outlet />
    </div>
  );
}
