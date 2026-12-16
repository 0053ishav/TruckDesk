import assert from 'node:assert/strict';
import test from 'node:test';

import { getAccountDatabaseName } from '../lib/account-database.ts';

test('account database name is stable for the same identity and environment', () => {
  const first = getAccountDatabaseName('user_alpha', 'development', 'https://dev.example.supabase.co', 'pk_test_alpha');
  const second = getAccountDatabaseName('user_alpha', 'development', 'https://dev.example.supabase.co', 'pk_test_alpha');
  assert.equal(first, second);
});

test('different Clerk users receive different local database files', () => {
  const alpha = getAccountDatabaseName('user_alpha', 'development', 'https://dev.example.supabase.co', 'pk_test_alpha');
  const beta = getAccountDatabaseName('user_beta', 'development', 'https://dev.example.supabase.co', 'pk_test_alpha');
  assert.notEqual(alpha, beta);
});

test('development, preview, production and cloud identity boundaries are isolated', () => {
  const base = getAccountDatabaseName('user_alpha', 'development', 'https://dev.example.supabase.co', 'pk_test_alpha');
  const preview = getAccountDatabaseName('user_alpha', 'preview', 'https://dev.example.supabase.co', 'pk_test_alpha');
  const production = getAccountDatabaseName('user_alpha', 'production', 'https://prod.example.supabase.co', 'pk_live_alpha');
  const otherCloud = getAccountDatabaseName('user_alpha', 'development', 'https://other.example.supabase.co', 'pk_test_alpha');
  assert.equal(new Set([base, preview, production, otherCloud]).size, 4);
});

test('database filenames do not reveal email addresses or Clerk user IDs', () => {
  const userId = 'user_private_identifier';
  const email = 'private@example.com';
  const name = getAccountDatabaseName(userId, 'development', 'https://dev.example.supabase.co', 'pk_test_alpha');
  assert.ok(name.endsWith('.db'));
  assert.ok(!name.includes(userId));
  assert.ok(!name.includes(email));
});
