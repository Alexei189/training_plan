import { NavLink, useLocation } from "react-router-dom";
import clsx from "clsx";

import { LogoutButton } from "@/features/logout";
import { selectRole } from "@/entities/session";
import { isRouteAllowed } from "@/shared/config/roleAccess";
import { roles } from "@/shared/config/roles";
import { appRoutes } from "@/shared/config/routes";
import { useAppSelector } from "@/shared/lib/redux";

import { menuItems } from "../model/menuItems";

import styles from "./TitleBar.module.css";

function TitleBar() {
  const role = useAppSelector(selectRole);
  const { pathname } = useLocation();
  const visibleItems = role
    ? menuItems.filter((item) => isRouteAllowed(role, item.path))
    : [];
  const showLogout = Boolean(
    role &&
    (pathname === appRoutes.plan || isRouteAllowed(roles.coach, pathname)),
  );

  return (
    <header className={styles.titlebar}>
      <nav className={styles.titlebar__title} aria-label="Основная навигация">
        {visibleItems.map(({ label, path }) => (
          <NavLink
            key={path}
            to={path}
            className={({ isActive }) =>
              clsx(styles.menuItem, isActive && styles.active)
            }
          >
            {label}
          </NavLink>
        ))}
      </nav>
      {showLogout ? <LogoutButton /> : null}
    </header>
  );
}

export default TitleBar;
