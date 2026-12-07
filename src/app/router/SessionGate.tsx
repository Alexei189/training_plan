import { Navigate, Outlet, useLocation } from "react-router-dom";

import {
  selectSessionPhase,
  selectSessionProfile,
  useGetSessionQuery,
} from "@/entities/session";
import { roleHome } from "@/shared/config/roleAccess";
import { appRoutes } from "@/shared/config/routes";
import { useAppSelector } from "@/shared/lib/redux";

export function SessionGate() {
  const phase = useAppSelector(selectSessionPhase);
  const profile = useAppSelector(selectSessionProfile);
  const { pathname } = useLocation();
  useGetSessionQuery();

  if (phase === "checking") {
    return null;
  }

  if (phase !== "authenticated" || !profile) {
    if (pathname !== appRoutes.login) {
      return <Navigate to={appRoutes.login} replace />;
    }

    return <Outlet />;
  }

  if (pathname === appRoutes.login || pathname === "/") {
    return <Navigate to={roleHome[profile.role]} replace />;
  }

  return <Outlet />;
}
