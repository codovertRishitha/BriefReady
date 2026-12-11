import mongoose from 'mongoose';

/**
 * Validates that a MongoDB URI is explicitly configured and targets a local/CI test database.
 * Fails closed to prevent accidental connection or destructive cleanup against dev/staging/prod.
 */
export function assertSafeTestDatabaseUri(uri: string | undefined): string {
  if (!uri || !uri.trim()) {
    throw new Error(
      'TEST_MONGODB_URI is required for integration tests. Never fall back to MONGODB_URI.'
    );
  }

  const trimmed = uri.trim();
  if (trimmed.startsWith('mongodb+srv://')) {
    throw new Error(
      'Refusing to run integration tests against an Atlas SRV URI (mongodb+srv://).'
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid TEST_MONGODB_URI format: "${trimmed}"`);
  }

  const dbName = parsed.pathname.replace(/^\/+/, '').split('/')[0] || '';
  if (!dbName || !/test/i.test(dbName)) {
    throw new Error(
      `Refusing to run integration tests against non-test database "${dbName || '(empty)'}". Database name must include "test" (e.g. briefready_test).`
    );
  }

  return trimmed;
}

export async function connectTestDb(): Promise<void> {
  const safeUri = assertSafeTestDatabaseUri(process.env.TEST_MONGODB_URI);
  mongoose.set('strictQuery', true);
  await mongoose.connect(safeUri);
}

export async function clearTestDb(): Promise<void> {
  const dbName = mongoose.connection.db?.databaseName;
  if (!dbName || !/test/i.test(dbName)) {
    throw new Error(
      `Refusing destructive test cleanup on non-test database "${dbName || '(disconnected)'}".`
    );
  }

  const collections = await mongoose.connection.db!.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
}

export async function disconnectTestDb(): Promise<void> {
  await mongoose.disconnect();
}
