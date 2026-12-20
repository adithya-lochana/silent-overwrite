import { Client } from 'pg';

/**
 * Creates the test database on the compose PostgreSQL if it does not exist,
 * so tests never touch the database the running demo uses.
 */
export default async function globalSetup(): Promise<void> {
  const name = process.env.DB_NAME ?? 'silent_overwrite_test';
  process.env.DB_NAME = name;
  const client = new Client({
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 55432),
    user: process.env.DB_USER ?? 'demo',
    password: process.env.DB_PASSWORD ?? 'demo',
    database: 'postgres',
  });
  await client.connect();
  try {
    const found = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (found.rowCount === 0) await client.query(`CREATE DATABASE "${name}"`);
  } finally {
    await client.end();
  }
}
