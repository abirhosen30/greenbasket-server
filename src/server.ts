import { createApp } from './app';
import { closeDatabase, connectToDatabase } from './config/db';
import { env } from './config/env';

async function bootstrap(): Promise<void> {
  await connectToDatabase();
  const app = createApp();

  const server = app.listen(env.PORT, () => {
    console.log(`GreenBasket server listening on port ${env.PORT} (${env.NODE_ENV})`);
  });

  const shutdown = async () => {
    server.close(async () => {
      await closeDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((error) => {
  console.error('Failed to start GreenBasket server:', error);
  process.exit(1);
});
