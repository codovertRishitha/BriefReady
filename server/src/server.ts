import app from './app';
import { connectDatabase } from './config/db';
import { env } from './config/env';

async function start(): Promise<void> {
  try {
    await connectDatabase();
    app.listen(env.PORT, '0.0.0.0', () => {
      console.log(`BriefReady API listening on http://0.0.0.0:${env.PORT}`);
    });
  } catch (err) {
    console.error('Failed to start BriefReady server:', err);
    process.exit(1);
  }
}

start();
