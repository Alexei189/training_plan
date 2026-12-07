import { Route, Routes } from "react-router-dom";

import { LoginPage } from "@/pages/login";
import { PlanPage } from "@/pages/plan";
import { RecordsPage } from "@/pages/records";
import { TodayPage } from "@/pages/today";
import { TrainerPage } from "@/pages/trainer";
import { appRoutes } from "@/shared/config/routes";

import { AppLayout } from "../layouts/AppLayout";

import { RoleGuard, RoleHomeRedirect } from "./RoleGuard";
import { SessionGate } from "./SessionGate";

export function AppRouter() {
  return (
    <Routes>
      <Route element={<SessionGate />}>
        <Route path={appRoutes.login} element={<LoginPage />} />
        <Route path="/" element={<AppLayout />}>
          <Route index element={<RoleHomeRedirect />} />
          <Route
            path="today"
            element={
              <RoleGuard>
                <TodayPage />
              </RoleGuard>
            }
          />
          <Route
            path="plan"
            element={
              <RoleGuard>
                <PlanPage />
              </RoleGuard>
            }
          />
          <Route
            path="records"
            element={
              <RoleGuard>
                <RecordsPage />
              </RoleGuard>
            }
          />
          <Route
            path="trainer"
            element={
              <RoleGuard>
                <TrainerPage />
              </RoleGuard>
            }
          />
          <Route path="*" element={<RoleHomeRedirect />} />
        </Route>
      </Route>
    </Routes>
  );
}
