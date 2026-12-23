import assert from 'node:assert/strict';
import test from 'node:test';
import { Pool } from '@neondatabase/serverless';
import handleStoreRequest from '../api/store/index.mjs';
import { getNeonRuntime } from './auth-neon.mjs';

function requestStatus() {
  return new Promise((resolve) => {
    let status;
    const response = {
      writeHead(code) {
        status = code;
      },
      end() {
        resolve(status);
      },
    };
    const request = { method: 'GET', url: '/api/store/categories', headers: {} };
    void handleStoreRequest(request, response);
  });
}

test('Neon runtime recovers from a failed start and survives idle disconnects', async (t) => {
  const environmentKeys = [
    'DATABASE_URL',
    'ADMIN_USERNAME',
    'ADMIN_PASSWORD',
    'OWNER_USERNAME',
    'OWNER_PASSWORD',
  ];
  const originalEnvironment = Object.fromEntries(
    environmentKeys.map((key) => [key, process.env[key]]),
  );
  t.after(() => {
    for (const [key, value] of Object.entries(originalEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  for (const key of environmentKeys) delete process.env[key];
  process.env.DATABASE_URL = 'postgres://user:pass@localhost/test';

  let queries = 0;
  t.mock.method(console, 'error', () => {});
  t.mock.method(Pool.prototype, 'query', async () => {
    queries += 1;
    if (queries === 1) throw new Error('database unavailable');
    return { rows: [{ id: 1, count: 1 }], rowCount: 1 };
  });

  assert.equal(await requestStatus(), 503);
  assert.equal(await requestStatus(), 200);

  const { pool } = await getNeonRuntime();
  assert.doesNotThrow(() => pool.emit('error', new Error('idle connection terminated')));
});
