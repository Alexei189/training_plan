import { WorkoutHistory } from "@/widgets/workout-history";

import styles from "./WorkoutsPage.module.css";

function WorkoutsPage() {
  return (
    <main className={styles.root}>
      <WorkoutHistory />
    </main>
  );
}

export default WorkoutsPage;
