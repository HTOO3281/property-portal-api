import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    fileParallelism: false,
    setupFiles: ['tests/setup.ts'],
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: 'file:./test.db',
      UPLOAD_DIR: './uploads-test',
      JWT_SECRET: 'test-secret-key-at-least-16-chars',
      ADMIN_EMAIL: 'admin@portal.local',
      ADMIN_PASSWORD: 'admin12345',
      CORS_ORIGINS: 'http://localhost:5173',
    },
  },
});
