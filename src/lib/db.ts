import "server-only";
import { Pool, type PoolClient } from "pg";

/**
 * Connexion Postgres côté serveur uniquement.
 * La chaîne de connexion vient de DATABASE_URL (variable d'environnement Vercel) et n'est jamais envoyée au navigateur.
 */
const globalPool = globalThis as unknown as { __cerveauPool?: Pool };

export function pool(): Pool {
  if (!globalPool.__cerveauPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL manquant");
    globalPool.__cerveauPool = new Pool({
      connectionString: url,
      max: 8,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      ssl: url.includes("localhost") || url.includes("127.0.0.1") ? false : { rejectUnauthorized: false },
    });
  }
  return globalPool.__cerveauPool;
}

export async function requete<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const { rows } = await pool().query(sql, params);
  return rows as T[];
}

export async function transaction<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query("begin");
    const r = await fn(c);
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}
