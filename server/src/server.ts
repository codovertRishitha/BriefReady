import app from './app';
import { connectDatabase } from './config/db';
import { env } from './config/env';

async function start(): Promise<void> {
  try {
    await connectDatabase();
    app.listen(env.PORT, () => {
      console.log(`BriefReady API listening on http://localhost:${env.PORT}`);
    });
  } catch (err) {
    console.error('Failed to start BriefReady server:', err);
    process.exit(1);
  }
}

start();
