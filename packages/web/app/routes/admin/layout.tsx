import { Link, NavLink, Outlet, useLocation } from "react-router";

import type { Route } from "./+types/layout";

import { requireAdmin } from "~/lib/auth.server";

export const middleware: Route.MiddlewareFunction[] = [requireAdmin];

export const meta: Route.MetaFunction = () => [
  { title: "Christmas Cards · Admin" }
];

export default function AdminLayout() {
  const { pathname } = useLocation();
  const onHouseholds =
    pathname === "/admin" || pathname.startsWith("/admin/households");
  return (
    <div className="admin">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">✉</span>
          Christmas Cards
        </div>
        <p className="nav-label">Holiday cards</p>
        <nav>
          <NavLink to="/admin/overview">
            <span className="nav-icon">◔</span> Overview
          </NavLink>
          <Link to="/admin" className={onHouseholds ? "active" : undefined}>
            <span className="nav-icon">☰</span> Households
          </Link>
          <NavLink to="/admin/send">
            <span className="nav-icon">➤</span> Send emails
          </NavLink>
          <NavLink to="/admin/labels">
            <span className="nav-icon">▦</span> Print labels
          </NavLink>
          <a href="/admin/export.csv" download>
            <span className="nav-icon">⤓</span> Labels CSV
          </a>
        </nav>
      </aside>
      <div className="admin-main">
        <Outlet />
      </div>
    </div>
  );
}
