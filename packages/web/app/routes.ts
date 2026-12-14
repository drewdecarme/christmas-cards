import {
  type RouteConfig,
  index,
  layout,
  route
} from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("confirm/:token", "routes/confirm.tsx"),
  route("admin", "routes/admin/layout.tsx", [
    // The household list stays on screen; a selected household opens beside it.
    layout("routes/admin/households.tsx", [
      index("routes/admin/index.tsx"),
      route("households/new", "routes/admin/household-new.tsx"),
      route("households/:id", "routes/admin/household.tsx")
    ]),
    route("overview", "routes/admin/overview.tsx"),
    route("send", "routes/admin/send.tsx"),
    route("labels", "routes/admin/labels.tsx"),
    route("send-decisions", "routes/admin/send-decisions.ts"),
    route("export.csv", "routes/admin/export.ts")
  ])
] satisfies RouteConfig;
