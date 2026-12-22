import { appRoutes } from "@/shared/config/routes";

export const menuItems = [
  { label: "План", path: appRoutes.plan },
  { label: "Профиль", path: appRoutes.settings },
  { label: "Записи", path: appRoutes.records },
  { label: "Тренер", path: appRoutes.trainer },
] as const;
