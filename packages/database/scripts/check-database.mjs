import dotenv from 'dotenv';
import { Client } from 'pg';

dotenv.config({ path: '../../.env' });

const connectionString = process.env.DATABASE_URL;
const expectedDatabaseName = process.env.DATABASE_TARGET_NAME?.trim();

if (!connectionString) throw new Error('DATABASE_URL is required.');
if (!expectedDatabaseName) throw new Error('DATABASE_TARGET_NAME is required. Set it to the exact database name that this environment must use.');

const client = new Client({ connectionString });
try {
  await client.connect();
  const result = await client.query('SELECT current_database() AS "databaseName"');
  const actualDatabaseName = result.rows[0]?.databaseName;
  if (actualDatabaseName !== expectedDatabaseName) {
    throw new Error(
      'Database target mismatch: expected "' + expectedDatabaseName +
      '" but DATABASE_URL connected to "' + (actualDatabaseName ?? 'unknown') +
      '". Update DATABASE_URL; migrations were not run.',
    );
  }
  console.log('Database target verified: "' + expectedDatabaseName + '".');
} finally {
  await client.end().catch(() => undefined);
}
