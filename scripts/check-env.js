// Run after the launcher has selected and validated the store and database.
import pg from "pg";
export async function checkDatabase() {
  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000,
  });
  try {
    await client.connect();
    await client.query("select 1");
    console.log("PostgreSQL connection OK.");
  } catch {
    throw new Error(
      "Could not connect to PostgreSQL. Check DATABASE_URL and the server. Leave DATABASE_URL empty for automatic local setup.",
    );
  } finally {
    await client.end().catch(() => {});
  }
}
