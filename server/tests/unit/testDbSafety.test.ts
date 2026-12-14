import { describe, expect, it } from 'vitest';
import { assertSafeTestDatabaseUri } from '../helpers/testDb';

describe('assertSafeTestDatabaseUri', () => {
  it('fails closed when TEST_MONGODB_URI is missing', () => {
    expect(() => assertSafeTestDatabaseUri(undefined)).toThrow(/TEST_MONGODB_URI is required/);
    expect(() => assertSafeTestDatabaseUri('')).toThrow(/TEST_MONGODB_URI is required/);
  });

  it('rejects Atlas mongodb+srv URIs', () => {
    expect(() =>
      assertSafeTestDatabaseUri('mongodb+srv://user:pass@cluster.mongodb.net/briefready_test')
    ).toThrow(/Atlas SRV/);
  });

  it('rejects non-test database names', () => {
    expect(() => assertSafeTestDatabaseUri('mongodb://127.0.0.1:27017/briefready')).toThrow(
      /non-test database/
    );
    expect(() => assertSafeTestDatabaseUri('mongodb://127.0.0.1:27017/production')).toThrow(
      /non-test database/
    );
  });

  it('accepts explicit local test database URI', () => {
    const uri = 'mongodb://127.0.0.1:27017/briefready_test';
    expect(assertSafeTestDatabaseUri(uri)).toBe(uri);
  });
});
