import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { useCopyWeek } from "@/features/copy-week";
import { useSaveBuilderDay } from "@/features/save-builder-day";
import {
  cancelAthleteRequest,
  commitAthlete,
  selectAthleteId,
  selectPendingAthleteId,
  setLeaveGuard,
} from "@/features/select-athlete";
import {
  cancelDateRequest,
  commitDate,
  selectCurrentDate,
  selectPendingDate,
  useDayPlanQuery,
} from "@/features/select-day";
import {
  type SmartActionPreview,
  smartDayActions,
  useSmartDayAction,
} from "@/features/smart-day-action";
import type { DayData } from "@/entities/day-plan";
import {
  type PlanSectionKey,
  planSectionKeys,
  planSections,
} from "@/shared/config/planSections";
import { getDateWithWeekDay, getWeekDates } from "@/shared/lib/date";
import { useAppDispatch, useAppSelector } from "@/shared/lib/redux";

import styles from "./BuilderDay.module.css";

interface DayDraft {
  workoutName: string;
  activeKeys: PlanSectionKey[];
  texts: Partial<Record<PlanSectionKey, string>>;
}

function pairKey(athleteId: string, date: string): string {
  return `${athleteId}\0${date}`;
}

function emptyDraft(): DayDraft {
  return {
    workoutName: "",
    activeKeys: [],
    texts: {},
  };
}

function cloneDraft(draft: DayDraft): DayDraft {
  return {
    workoutName: draft.workoutName,
    activeKeys: [...draft.activeKeys],
    texts: { ...draft.texts },
  };
}

function draftsEqual(left: DayDraft, right: DayDraft): boolean {
  if (left.workoutName !== right.workoutName) {
    return false;
  }

  if (left.activeKeys.length !== right.activeKeys.length) {
    return false;
  }

  return left.activeKeys.every(
    (key, index) =>
      key === right.activeKeys[index] &&
      (left.texts[key] ?? "") === (right.texts[key] ?? ""),
  );
}

function draftFromDayData(data: DayData): DayDraft {
  const plan = data.plan as Partial<Record<string, unknown>>;
  const activeKeys = planSectionKeys.filter(
    (key) => typeof plan[key] === "string",
  );
  const texts: DayDraft["texts"] = {};

  for (const key of activeKeys) {
    texts[key] = plan[key] as string;
  }

  return {
    workoutName: data.workoutName,
    activeKeys,
    texts,
  };
}

function applyPreview(
  snapshot: DayDraft,
  preview: SmartActionPreview,
): DayDraft {
  const texts = { ...snapshot.texts };
  const active = new Set(snapshot.activeKeys);

  for (const sectionKey of planSectionKeys) {
    if (!Object.prototype.hasOwnProperty.call(preview.plan, sectionKey)) {
      continue;
    }

    texts[sectionKey] = preview.plan[sectionKey] ?? "";
    active.add(sectionKey);
  }

  return {
    workoutName: preview.workoutName ?? snapshot.workoutName,
    activeKeys: planSectionKeys.filter((sectionKey) => active.has(sectionKey)),
    texts,
  };
}

function GrowingTextArea({
  value,
  onChange,
  placeholder,
  readOnly = false,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  readOnly?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }

    element.style.height = "0px";
    element.style.height = `${element.scrollHeight}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      placeholder={placeholder}
      readOnly={readOnly}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

const actions = [
  { id: "edit", label: "Редактировать" },
  { id: "save", label: "Сохранить" },
  { id: "copy", label: "Копировать" },
  { id: "paste", label: "Вставить" },
  { id: "copy-week", label: "Копировать неделю" },
  { id: "paste-week", label: "Вставить неделю" },
] as const;

type DayAction = (typeof actions)[number]["id"];

function BuilderDay() {
  const dispatch = useAppDispatch();
  const currentDate = useAppSelector(selectCurrentDate);
  const pendingDate = useAppSelector(selectPendingDate);
  const athleteId = useAppSelector(selectAthleteId);
  const pendingAthleteId = useAppSelector(selectPendingAthleteId);
  const { currentData } = useDayPlanQuery(athleteId);
  const { save, isLoading } = useSaveBuilderDay();
  const {
    run: runSmartAction,
    preview,
    isLoading: isSmartLoading,
  } = useSmartDayAction();
  const [drafts, setDrafts] = useState<Record<string, DayDraft>>({});
  const [baselines, setBaselines] = useState<Record<string, DayDraft>>({});
  const [editingByPair, setEditingByPair] = useState<Record<string, boolean>>(
    {},
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [clipboard, setClipboard] = useState<DayDraft | null>(null);
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;
  const weekDates = getWeekDates(currentDate);
  const { copyWeek, pasteWeek, hasWeek, isCopying, canCopy } = useCopyWeek({
    athleteId,
    dates: weekDates,
    draftAt: (date) => {
      const pair = pairKey(athleteId, date);
      return Object.prototype.hasOwnProperty.call(draftsRef.current, pair)
        ? draftsRef.current[pair]
        : null;
    },
  });
  const menuRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(true);
  const smartLockRef = useRef(false);
  const snapshotRef = useRef<DayDraft | null>(null);
  const streamingRef = useRef(false);
  const [smartLock, setSmartLock] = useState(false);
  const [pendingLabel, setPendingLabel] = useState<string | null>(null);
  const key = pairKey(athleteId, currentDate);
  const draftReady = Object.prototype.hasOwnProperty.call(drafts, key);
  const draft = drafts[key] ?? emptyDraft();
  const baseline = baselines[key];
  const isEditing = editingByPair[key] ?? true;
  const isDirty = draftReady && (!baseline || !draftsEqual(draft, baseline));
  const isPairDirty = (date: string) => {
    const pair = pairKey(athleteId, date);

    if (!Object.prototype.hasOwnProperty.call(drafts, pair)) {
      return false;
    }

    const day = drafts[pair];
    const dayBaseline = baselines[pair];
    return !dayBaseline || !draftsEqual(day, dayBaseline);
  };
  const weekDirty = weekDates.some((date) => isPairDirty(date));
  const leavePending = pendingDate !== null || pendingAthleteId !== null;
  const showLeaveDialog = leavePending && weekDirty;
  const busy = isLoading || smartLock || isSmartLoading || isCopying;
  const openDaySaveable = isEditing && draft.activeKeys.length > 0;
  const canSaveWeek =
    !busy &&
    (openDaySaveable ||
      weekDates.some((date) => {
        const day = drafts[pairKey(athleteId, date)];
        return Boolean(day && isPairDirty(date) && day.activeKeys.length > 0);
      }));
  const fieldsLocked = (smartLock || isSmartLoading) && !isLoading;

  useLayoutEffect(() => {
    mountedRef.current = true;
    dispatch(setLeaveGuard(true));

    return () => {
      mountedRef.current = false;
      dispatch(setLeaveGuard(false));
      dispatch(cancelDateRequest());
      dispatch(cancelAthleteRequest());
    };
  }, [dispatch]);

  useEffect(() => {
    if (!streamingRef.current || !snapshotRef.current) {
      return;
    }

    const savedKey = pairKey(athleteId, currentDate);
    const next = applyPreview(snapshotRef.current, preview);

    setDrafts((prev) => ({ ...prev, [savedKey]: next }));
  }, [athleteId, currentDate, preview]);

  useEffect(() => {
    if (!leavePending || weekDirty) {
      return;
    }

    if (pendingAthleteId !== null) {
      dispatch(cancelDateRequest());
      dispatch(commitAthlete());
      return;
    }

    if (pendingDate !== null) {
      dispatch(commitDate());
    }
  }, [dispatch, weekDirty, leavePending, pendingAthleteId, pendingDate]);

  useEffect(() => {
    if (
      !currentData ||
      currentData.date !== currentDate ||
      currentData.athleteId !== athleteId
    ) {
      return;
    }

    const loaded = draftFromDayData(currentData);

    setDrafts((prev) => {
      if (prev[key]) {
        return prev;
      }

      return { ...prev, [key]: cloneDraft(loaded) };
    });
    setBaselines((prev) => {
      if (prev[key]) {
        return prev;
      }

      return { ...prev, [key]: cloneDraft(loaded) };
    });
  }, [athleteId, currentData, currentDate, key]);

  const updateDraft = (update: (current: DayDraft) => DayDraft) => {
    setDrafts((prev) => {
      const current = prev[key] ?? emptyDraft();

      return {
        ...prev,
        [key]: update(current),
      };
    });
  };

  useEffect(() => {
    if (!menuOpen) {
      return;
    }

    const closeOnOutside = (event: MouseEvent) => {
      if (busy) {
        return;
      }

      if (!menuRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };

    const closeOnEscape = (event: KeyboardEvent) => {
      if (busy) {
        return;
      }

      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);

    return () => {
      document.removeEventListener("mousedown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [busy, menuOpen]);

  useEffect(() => {
    if (!showLeaveDialog) {
      return;
    }

    const closeOnEscape = (event: KeyboardEvent) => {
      if (busy || event.key !== "Escape") {
        return;
      }

      dispatch(cancelDateRequest());
      dispatch(cancelAthleteRequest());
    };

    document.addEventListener("keydown", closeOnEscape);

    return () => {
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [busy, dispatch, showLeaveDialog]);

  const toggleSection = (keyToToggle: PlanSectionKey) => {
    updateDraft((current) => ({
      ...current,
      activeKeys: current.activeKeys.includes(keyToToggle)
        ? current.activeKeys.filter((item) => item !== keyToToggle)
        : [...current.activeKeys, keyToToggle],
    }));
  };

  const saveOpenWeek = async () => {
    if (busy) {
      return false;
    }

    const athlete = athleteId;

    for (const date of weekDates) {
      const pair = pairKey(athlete, date);
      const day = drafts[pair];

      if (!day) {
        continue;
      }

      const dayBaseline = baselines[pair];
      const dirty = !dayBaseline || !draftsEqual(day, dayBaseline);
      const openDay =
        date === currentDate && isEditing && day.activeKeys.length > 0;

      if (!dirty && !openDay) {
        continue;
      }

      const plan: DayDraft["texts"] = {};

      for (const sectionKey of day.activeKeys) {
        plan[sectionKey] = day.texts[sectionKey] ?? "";
      }

      const saved = await save({
        date,
        athleteId: athlete,
        workoutName: day.workoutName,
        plan,
        dayKind: "workout",
      });

      if (!saved) {
        return false;
      }

      const snapshot: DayDraft = {
        workoutName: day.workoutName,
        activeKeys: [...day.activeKeys],
        texts: { ...plan },
      };
      setBaselines((prev) => ({ ...prev, [pair]: snapshot }));
      setEditingByPair((prev) => ({ ...prev, [pair]: false }));
    }

    setMenuOpen(false);
    return true;
  };

  const confirmLeave = async () => {
    await saveOpenWeek();
  };

  const restoreWeek = () => {
    setDrafts((prev) => {
      const next = { ...prev };

      for (const date of weekDates) {
        const pair = pairKey(athleteId, date);
        const dayBaseline = baselines[pair];

        if (dayBaseline) {
          next[pair] = cloneDraft(dayBaseline);
        } else {
          delete next[pair];
        }
      }

      return next;
    });
  };

  const discardLeave = () => {
    restoreWeek();

    if (pendingAthleteId !== null) {
      dispatch(cancelDateRequest());
      dispatch(commitAthlete());
      return;
    }

    dispatch(commitDate());
  };

  const cancelLeave = () => {
    if (busy) {
      return;
    }

    dispatch(cancelDateRequest());
    dispatch(cancelAthleteRequest());
  };

  const runSmart = async (label: string) => {
    if (smartLockRef.current || isLoading || !draftReady || isDirty) {
      return;
    }

    const savedKey = key;
    const requestDate = currentDate;
    const requestAthleteId = athleteId;
    const snapshot = cloneDraft(draft);

    smartLockRef.current = true;
    setSmartLock(true);
    setPendingLabel(label);
    snapshotRef.current = snapshot;
    streamingRef.current = true;

    const parsed = await runSmartAction({
      date: requestDate,
      athleteId: requestAthleteId,
      action: label,
    });

    streamingRef.current = false;

    if (!mountedRef.current) {
      return;
    }

    if (!parsed) {
      setDrafts((prev) => ({ ...prev, [savedKey]: snapshot }));
      snapshotRef.current = null;
      smartLockRef.current = false;
      setSmartLock(false);
      setPendingLabel(null);
      return;
    }

    const next = draftFromDayData({
      date: requestDate,
      athleteId: requestAthleteId,
      workoutName: parsed.workoutName,
      plan: parsed.plan,
      dayKind: "workout",
    });

    setDrafts((prev) => ({ ...prev, [savedKey]: next }));

    const saved = await save({
      date: requestDate,
      athleteId: requestAthleteId,
      workoutName: parsed.workoutName,
      plan: parsed.plan,
      dayKind: "workout",
    });

    if (!mountedRef.current) {
      return;
    }

    if (saved) {
      setBaselines((prev) => ({ ...prev, [savedKey]: cloneDraft(next) }));
      setEditingByPair((prev) => ({ ...prev, [savedKey]: false }));
      setMenuOpen(false);
    } else {
      setEditingByPair((prev) => ({ ...prev, [savedKey]: true }));
    }

    snapshotRef.current = null;
    smartLockRef.current = false;
    setSmartLock(false);
    setPendingLabel(null);
  };

  const saveRestDay = async () => {
    if (busy) {
      return;
    }

    const saved = await save({
      date: currentDate,
      athleteId,
      workoutName: "",
      plan: {},
      dayKind: "rest",
    });

    if (!saved) {
      return;
    }

    const empty = emptyDraft();
    setDrafts((prev) => ({ ...prev, [key]: empty }));
    setBaselines((prev) => ({ ...prev, [key]: cloneDraft(empty) }));
    setEditingByPair((prev) => ({ ...prev, [key]: false }));
    setMenuOpen(false);
  };

  const runAction = (action: DayAction) => {
    if (action === "save") {
      void saveOpenWeek();
      return;
    }

    if (action === "edit") {
      setEditingByPair((prev) => ({ ...prev, [key]: true }));
    }

    if (action === "copy" && draftReady) {
      setClipboard(cloneDraft(draft));
    }

    if (action === "paste" && clipboard) {
      const next = cloneDraft(clipboard);
      updateDraft(() => next);
      setEditingByPair((prev) => ({ ...prev, [key]: true }));
    }

    if (action === "copy-week") {
      void copyWeek();
      return;
    }

    if (action === "paste-week") {
      const pasted = pasteWeek();

      if (pasted) {
        setDrafts((prev) => {
          const next = { ...prev };

          weekDates.forEach((date, index) => {
            next[pairKey(athleteId, date)] = pasted[index];
          });

          return next;
        });
        setEditingByPair((prev) => {
          const next = { ...prev };

          for (const date of weekDates) {
            next[pairKey(athleteId, date)] = true;
          }

          return next;
        });
      }
    }

    setMenuOpen(false);
  };

  const isActionDisabled = (action: DayAction) => {
    const streamBusy = smartLock || isSmartLoading;

    if (action === "edit") {
      return isEditing || streamBusy || isCopying;
    }

    if (action === "save") {
      return !canSaveWeek;
    }

    if (action === "copy") {
      return !draftReady || streamBusy || isCopying;
    }

    if (action === "paste") {
      return clipboard === null || streamBusy || isCopying;
    }

    if (action === "copy-week") {
      return !canCopy || busy;
    }

    if (action === "paste-week") {
      return !hasWeek || busy;
    }

    return false;
  };

  const leaveSaveDisabled = !canSaveWeek;

  return (
    <div className={styles.root}>
      <div className={styles.cards}>
        {planSectionKeys.map((sectionKey) => {
          const selected = draft.activeKeys.includes(sectionKey);

          return (
            <button
              key={sectionKey}
              type="button"
              className={selected ? styles.cardSelected : styles.card}
              style={{
                backgroundColor: planSections[sectionKey].backgroundColor,
              }}
              aria-pressed={selected}
              disabled={!isEditing || smartLock || isSmartLoading}
              onClick={() => toggleSection(sectionKey)}
            >
              {planSections[sectionKey].label}
            </button>
          );
        })}
      </div>

      <form
        className={styles.form}
        onSubmit={(event) => event.preventDefault()}
      >
        <div className={styles.header}>
          <div className={styles.dateRow}>
            <div className={styles.date}>{getDateWithWeekDay(currentDate)}</div>
            <div className={styles.menu} ref={menuRef}>
              <button
                type="button"
                className={styles.menuButton}
                aria-label="Действия"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => {
                  if (busy) {
                    return;
                  }

                  setMenuOpen((open) => !open);
                }}
              >
                ···
              </button>
              {menuOpen && (
                <>
                  <button
                    type="button"
                    className={styles.backdrop}
                    aria-label="Закрыть меню"
                    onClick={() => {
                      if (!busy) {
                        setMenuOpen(false);
                      }
                    }}
                  />
                  <ul className={styles.menuList} role="menu">
                    <li className={styles.menuTitle} role="presentation">
                      Действия
                    </li>
                    {actions.map((action) => (
                      <li key={action.id} role="none">
                        <button
                          type="button"
                          role="menuitem"
                          className={styles.menuItem}
                          disabled={isActionDisabled(action.id)}
                          onClick={() => runAction(action.id)}
                        >
                          {action.id === "save" && isLoading
                            ? "Сохранение…"
                            : action.id === "copy-week" && isCopying
                              ? "Копирование…"
                              : action.label}
                        </button>
                      </li>
                    ))}
                    {smartDayActions.map((action) => (
                      <li key={action.id} role="none">
                        <button
                          type="button"
                          role="menuitem"
                          className={styles.menuItem}
                          disabled={!draftReady || isDirty || busy}
                          onClick={() => {
                            void runSmart(action.label);
                          }}
                        >
                          {pendingLabel === action.label &&
                          (smartLock || isSmartLoading) &&
                          !isLoading
                            ? "Запрос…"
                            : action.label}
                        </button>
                      </li>
                    ))}
                    <li role="none">
                      <button
                        type="button"
                        role="menuitem"
                        className={styles.menuItem}
                        disabled={!draftReady || busy}
                        onClick={() => {
                          void saveRestDay();
                        }}
                      >
                        {isLoading ? "Сохранение…" : "День отдыха"}
                      </button>
                    </li>
                  </ul>
                </>
              )}
            </div>
          </div>
          <label className={styles.titleField}>
            <span>Название тренировки</span>
            <GrowingTextArea
              value={draft.workoutName}
              onChange={(workoutName) =>
                updateDraft((current) => ({ ...current, workoutName }))
              }
              placeholder="Название тренировки"
              readOnly={!isEditing || fieldsLocked}
            />
          </label>
        </div>

        <div className={styles.fields}>
          {draft.activeKeys.map((sectionKey) => (
            <label key={sectionKey} className={styles.field}>
              <span>{planSections[sectionKey].label}</span>
              <GrowingTextArea
                value={draft.texts[sectionKey] ?? ""}
                readOnly={!isEditing || fieldsLocked}
                onChange={(value) =>
                  updateDraft((current) => ({
                    ...current,
                    texts: { ...current.texts, [sectionKey]: value },
                  }))
                }
              />
            </label>
          ))}
        </div>
      </form>
      {showLeaveDialog && (
        <div
          className={styles.leave}
          role="dialog"
          aria-modal="true"
          aria-labelledby="unsaved-title"
        >
          <button
            type="button"
            className={styles.backdrop}
            aria-label="Закрыть"
            onClick={cancelLeave}
          />
          <div className={styles.leaveCard}>
            <p id="unsaved-title" className={styles.leaveTitle}>
              Есть несохранённые изменения
            </p>
            <button
              type="button"
              className={styles.menuItem}
              disabled={leaveSaveDisabled}
              onClick={() => {
                void confirmLeave();
              }}
            >
              {isLoading ? "Сохранение…" : "Сохранить"}
            </button>
            <button
              type="button"
              className={styles.menuItem}
              disabled={busy}
              onClick={discardLeave}
            >
              Отменить изменения
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default BuilderDay;
