import pg from 'pg';
const { Pool, types } = pg;

// PostgreSQL returns DECIMAL/NUMERIC (OID 1700) as strings.
// Parse them as JavaScript floats so .toFixed() works in the frontend.
types.setTypeParser(1700, (val) => parseFloat(val));

const poolConfig = {
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 8000,
  // Neon closes idle connections: keep ours short-lived so we rarely hold a dead one
  idleTimeoutMillis: 10000,
  max: 3,
};

// Enable SSL for cloud-hosted PostgreSQL (Neon, Supabase, etc.)
if (process.env.DATABASE_URL && (
  process.env.DATABASE_URL.includes('sslmode') ||
  process.env.DATABASE_URL.includes('.neon.tech') ||
  process.env.DATABASE_URL.includes('.supabase.') ||
  process.env.NODE_ENV === 'production'
)) {
  poolConfig.ssl = {
    rejectUnauthorized: false,
  };
}

const pool = new Pool(poolConfig);

// An idle client killed by the server emits 'error' on the pool. Without this
// listener Node treats it as an uncaught exception and the function crashes (exit 129).
pool.on('error', (err) => {
  console.warn('[db] idle client error (ignored, will reconnect):', err.message);
});

const RETRYABLE = /terminating connection|Connection terminated|ECONNRESET|connection timeout/i;

/**
 * Execute a parameterized query against the database.
 * @param {string} text - SQL query string with $1, $2... placeholders
 * @param {Array} params - Parameter values
 * @returns {Promise<import('pg').QueryResult>}
 */
async function query(text, params) {
  const start = Date.now();
  let result;
  try {
    result = await pool.query(text, params);
  } catch (err) {
    if (!RETRYABLE.test(err.message)) throw err;
    console.warn('[db] retrying after connection error:', err.message);
    result = await pool.query(text, params); // one retry on a fresh connection
  }
  const duration = Date.now() - start;
  if (process.env.NODE_ENV === 'development') {
    console.log('Executed query', { text, duration, rows: result.rowCount });
  }
  return result;
}

export { pool, query };
