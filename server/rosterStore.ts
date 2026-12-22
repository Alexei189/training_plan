import { rosterSeed } from "./accounts";
import type { PgPool } from "./db";

export type RosterAthlete = {
  id: string;
  fullName: string;
  timeZone: string;
};

export type RosterStore = {
  listByCoach(coachAccountId: string): Promise<RosterAthlete[]>;
  isPaired(coachAccountId: string, athleteId: string): Promise<boolean>;
};

type Pair = {
  coachId: string;
  athlete: RosterAthlete;
};

export type MemoryRoster = RosterStore & {
  assign(coachAccountId: string, athlete: RosterAthlete): Promise<boolean>;
};

function copyAthlete(athlete: RosterAthlete): RosterAthlete {
  return {
    id: athlete.id,
    fullName: athlete.fullName,
    timeZone: athlete.timeZone,
  };
}

const seedOrder = new Map(rosterSeed.map((athlete, index) => [athlete.id, index]));

function bySeedOrder(left: RosterAthlete, right: RosterAthlete): number {
  const leftIndex = seedOrder.get(left.id);
  const rightIndex = seedOrder.get(right.id);

  if (leftIndex !== undefined && rightIndex !== undefined) {
    return leftIndex - rightIndex;
  }

  if (leftIndex !== undefined) {
    return -1;
  }

  if (rightIndex !== undefined) {
    return 1;
  }

  if (left.id === right.id) {
    return 0;
  }

  return left.id < right.id ? -1 : 1;
}

function readAthlete(row: Record<string, unknown>): RosterAthlete | null {
  if (
    typeof row.id !== "string" ||
    typeof row.full_name !== "string" ||
    typeof row.time_zone !== "string"
  ) {
    return null;
  }

  return {
    id: row.id,
    fullName: row.full_name,
    timeZone: row.time_zone,
  };
}

export function createMemoryRoster(): MemoryRoster {
  const pairs: Pair[] = rosterSeed.map((athlete) => ({
    coachId: athlete.coachId,
    athlete: {
      id: athlete.id,
      fullName: athlete.fullName,
      timeZone: athlete.timeZone,
    },
  }));

  return {
    async listByCoach(coachAccountId) {
      return pairs
        .filter((pair) => pair.coachId === coachAccountId)
        .map((pair) => copyAthlete(pair.athlete));
    },

    async isPaired(coachAccountId, athleteId) {
      return pairs.some((pair) => pair.coachId === coachAccountId && pair.athlete.id === athleteId);
    },

    async assign(coachAccountId, athlete) {
      if (pairs.some((pair) => pair.athlete.id === athlete.id)) {
        return false;
      }

      pairs.push({ coachId: coachAccountId, athlete: copyAthlete(athlete) });
      return true;
    },
  };
}

export function createPgRoster(pool: PgPool): RosterStore {
  return {
    async listByCoach(coachAccountId) {
      const result = await pool.query(
        `SELECT a.id, a.full_name, a.time_zone
         FROM coach_athlete AS c
         JOIN athlete AS a ON a.id = c.athlete_id
         WHERE c.coach_id = $1`,
        [coachAccountId],
      );
      const athletes: RosterAthlete[] = [];

      for (const row of result.rows) {
        const athlete = readAthlete(row);

        if (athlete) {
          athletes.push(athlete);
        }
      }

      athletes.sort(bySeedOrder);
      return athletes;
    },

    async isPaired(coachAccountId, athleteId) {
      const result = await pool.query(
        "SELECT 1 FROM coach_athlete WHERE coach_id = $1 AND athlete_id = $2",
        [coachAccountId, athleteId],
      );
      return (result.rowCount ?? 0) > 0;
    },
  };
}
