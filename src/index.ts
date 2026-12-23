import { env } from './config/env.js';
import { startExpiryCron } from './lib/expiry.js';
import { ensureUploadDir } from './lib/images.js';
import { prisma } from './lib/prisma.js';
import { createApp } from './app.js';

async function main() {
  await ensureUploadDir();
  const app = createApp();
  const cronTask = startExpiryCron();

  const server = app.listen(env.PORT, () => {
    console.log(`property-portal-api listening on http://localhost:${env.PORT}`);
  });

  const shutdown = async () => {
    cronTask.stop();
    server.close();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
