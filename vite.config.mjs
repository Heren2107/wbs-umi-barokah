import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import { createAuthHandler } from './server/auth.mjs';
import { initializeAuthDatabase } from './server/auth-sqlite.mjs';
import { createStoreHandler } from './server/store-api.mjs';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  for (const key of [
    'ADMIN_USERNAME',
    'ADMIN_PASSWORD',
    'OWNER_USERNAME',
    'OWNER_PASSWORD',
    'DB_PATH',
  ]) {
    if (process.env[key] === undefined && env[key] !== undefined) process.env[key] = env[key];
  }

  return {
    plugins: [
      {
        name: 'umi-barokah-auth-api',
        async configureServer(server) {
          const databasePath = resolve(process.env.DB_PATH ?? 'data/umi-barokah.sqlite');
          await mkdir(dirname(databasePath), { recursive: true });
          const authContext = await initializeAuthDatabase(databasePath);
          const authHandler = createAuthHandler(authContext);
          const storeHandler = createStoreHandler({ database: authContext.database });
          server.middlewares.use((request, response, next) => {
            if (request.url?.startsWith('/api/store/')) {
              void storeHandler(request, response);
              return;
            }
            if (!request.url?.startsWith('/api/')) return next();
            void authHandler(request, response);
          });
        },
      },
    ],
  };
});
