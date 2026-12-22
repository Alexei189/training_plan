export type RosterAthlete = {
  id: string;
  fullName: string;
  timeZone: string;
};

export type Roster = {
  athletes: RosterAthlete[];
};
