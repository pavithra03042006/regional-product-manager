import {
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  isRouteErrorResponse,
  useRouteError,
} from "react-router";

export default function App() {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <link rel="preconnect" href="https://cdn.shopify.com/" />
        <link
          rel="stylesheet"
          href="https://cdn.shopify.com/static/fonts/inter/v4/styles.css"
        />
        <Meta />
        <Links />
      </head>
      <body>
        <Outlet />
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

// Last-resort error page: explain what failed instead of a blank screen.
export function ErrorBoundary() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error)
    ? `${error.status}: ${typeof error.data === "string" ? error.data : error.statusText}`
    : error?.message || "Unknown error";
  const database = /prisma|database|ECONNREFUSED|P10\d\d/i.test(message);
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <title>Regional Product Manager: error</title>
        <Meta />
        <Links />
      </head>
      <body style={{ fontFamily: "system-ui, sans-serif", padding: 24 }}>
        <h1>Something went wrong</h1>
        <p>{message}</p>
        {database && (
          <p>
            The database is unreachable. Start PostgreSQL (for Docker:{" "}
            <code>docker start rpm-postgres</code>), check{" "}
            <code>DATABASE_URL</code> in <code>.env</code>, run{" "}
            <code>npm run setup</code>, then reload.
          </p>
        )}
        <p>
          Run <code>npm run check:env</code> in the project folder to check your
          configuration.
        </p>
        <Scripts />
      </body>
    </html>
  );
}
