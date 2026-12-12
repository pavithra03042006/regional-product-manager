import { redirect, Form, useLoaderData } from "react-router";
import { login } from "../../shopify.server";
import styles from "./styles.module.css";

export const loader = async ({ request }) => {
  const url = new URL(request.url);

  if (url.searchParams.get("shop")) {
    throw redirect(`/app?${url.searchParams.toString()}`);
  }

  return { showForm: Boolean(login) };
};

export const meta = () => [{ title: "Sign in | Regional Product Manager" }];

export default function App() {
  const { showForm } = useLoaderData();

  return (
    <main className={styles.index}>
      <div className={styles.content}>
        <svg
          aria-hidden="true"
          width="42"
          height="42"
          viewBox="0 0 32 32"
          fill="none"
          stroke="#007454"
          strokeWidth="1.8"
        >
          <circle cx="16" cy="16" r="14" />
          <ellipse cx="16" cy="16" rx="6" ry="14" />
          <path d="M2 16h28M5 8q11 4 22 0M5 24q11-4 22 0" />
        </svg>
        <h1>Regional Product Manager</h1>
        <p>
          Open your master store to edit products and publish regional content
          for the UK, EU and Australia.
        </p>
        {showForm && (
          <Form className={styles.form} method="post" action="/auth/login">
            <label htmlFor="shop">Shopify store domain</label>
            <input
              id="shop"
              type="text"
              name="shop"
              required
              autoCapitalize="none"
              spellCheck={false}
              placeholder="your-store.myshopify.com"
              aria-describedby="domain-hint"
            />
            <p id="domain-hint">
              Find your .myshopify.com address in Shopify Admin under
              <strong> Settings → Domains</strong>.
            </p>
            <button type="submit">Continue to Shopify</button>
          </Form>
        )}
      </div>
    </main>
  );
}
