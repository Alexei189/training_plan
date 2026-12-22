export const appRoutes = {
  login: "/login",
  today: "/today",
  plan: "/plan",
  workouts: "/workouts",
  records: "/records",
  trainer: "/trainer",
  settings: "/settings",
} as const;

export type AppRoute = (typeof appRoutes)[keyof typeof appRoutes];
