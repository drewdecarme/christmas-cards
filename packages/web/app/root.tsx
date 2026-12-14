import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration
} from "react-router";

import type { Route } from "./+types/root";
import { cloudflareContext } from "./lib/context";
import { greetingTitle, shareMeta } from "./lib/share-meta";
import "./styles.css";

export function loader({ request, context }: Route.LoaderArgs) {
  const { env } = context.get(cloudflareContext);
  return { origin: new URL(request.url).origin, fromName: env.EMAIL_FROM_NAME };
}

export const meta: Route.MetaFunction = ({ loaderData, location }) =>
  loaderData
    ? shareMeta({
        origin: loaderData.origin,
        path: location.pathname,
        title: greetingTitle(loaderData.fromName)
      })
    : [{ title: "Christmas Cards" }];

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex, nofollow" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = "Something went wrong";
  let details = "Please try again in a moment.";
  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "Not found" : `Error ${error.status}`;
    details =
      error.status === 404
        ? "We couldn't find that page. If you followed a link from an email, make sure you copied the whole link."
        : typeof error.data === "string"
          ? error.data
          : error.statusText || details;
  } else if (import.meta.env.DEV && error instanceof Error) {
    details = error.message;
  }
  return (
    <main className="narrow">
      <h1>{message}</h1>
      <p>{details}</p>
    </main>
  );
}
