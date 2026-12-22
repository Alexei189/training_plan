import { useEffect } from "react";

import { useGetRosterQuery } from "@/entities/athlete";
import { clearSession } from "@/entities/session";
import { useAppDispatch, useAppSelector } from "@/shared/lib/redux";

import { requestAthleteId, setAthleteId } from "../model/athleteSlice";
import { selectAthleteId, selectLeaveGuard } from "../model/selectors";

import styles from "./AthleteSelect.module.css";

function isUnauthorized(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    error.status === 401
  );
}

function AthleteSelect() {
  const dispatch = useAppDispatch();
  const athleteId = useAppSelector(selectAthleteId);
  const leaveGuard = useAppSelector(selectLeaveGuard);
  const { data, error } = useGetRosterQuery();
  const athletes = data?.athletes ?? [];
  const selectedId = athletes.some((athlete) => athlete.id === athleteId)
    ? athleteId
    : "";

  useEffect(() => {
    if (!isUnauthorized(error)) {
      return;
    }

    dispatch(clearSession());
  }, [dispatch, error]);

  useEffect(() => {
    if (!data) {
      return;
    }

    if (data.athletes.length === 0) {
      if (athleteId.length > 0) {
        dispatch(setAthleteId(""));
      }

      return;
    }

    if (data.athletes.some((athlete) => athlete.id === athleteId)) {
      return;
    }

    dispatch(setAthleteId(data.athletes[0].id));
  }, [athleteId, data, dispatch]);

  return (
    <div className={styles.root}>
      <label className={styles.label} htmlFor="athlete-select">
        Спортсмен
      </label>
      <select
        id="athlete-select"
        className={styles.select}
        value={selectedId}
        onChange={(event) => {
          const nextId = event.target.value;

          if (nextId.length === 0) {
            return;
          }

          dispatch(
            leaveGuard ? requestAthleteId(nextId) : setAthleteId(nextId),
          );
        }}
      >
        {athletes.map((athlete) => (
          <option key={athlete.id} value={athlete.id}>
            {athlete.fullName}
          </option>
        ))}
      </select>
      {data && athletes.length === 0 ? (
        <p className={styles.empty}>В ростере никого нет</p>
      ) : null}
    </div>
  );
}

export default AthleteSelect;
