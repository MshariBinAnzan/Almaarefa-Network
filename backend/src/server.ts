import { app } from './app.js';
import { db } from './config/db.js';
import { env } from './config/env.js';
import { isSupabaseAuthEnabled } from './config/supabase.js';
import { seedDatabase } from './database/seed.js';
import { supportCoordinator } from './modules/support/support-coordinator.service.js';

async function bootstrap() {
  try {
    await db.init();
    if (env.autoMigrate) {
      await db.runMigrations();
    }
    if (env.autoSeed) {
      await seedDatabase();
    }

    const server = app.listen(env.port, () => {
      console.log('==========================================================');
      console.log('🚀 Almaarefa Network Backend API is running!');
      console.log(`📡 Base URL:      http://localhost:${env.port}${env.apiPrefix}`);
      console.log(`🩺 Health Check:  http://localhost:${env.port}${env.apiPrefix}/health`);
      console.log(`🗄️  Database Mode: ${db.getMode().toUpperCase()}`);
      console.log(
        `🔐 Auth Mode:     ${isSupabaseAuthEnabled() ? 'SUPABASE' : 'LOCAL_JWT'}`
      );
      console.log(`🌍 Environment:   ${env.nodeEnv}`);
      console.log('==========================================================');
    });

    let shuttingDown = false;
    const shutdown = async (signal: string) => {
      if (shuttingDown) return;
      shuttingDown = true;
      console.log(`\nReceived ${signal}. Gracefully shutting down...`);

      const forceTimer = setTimeout(() => {
        console.error('Forced exit after shutdown timeout.');
        process.exit(1);
      }, 10000);
      forceTimer.unref();

      server.close(async () => {
        try {
          supportCoordinator.shutdown();
          await db.close();
          clearTimeout(forceTimer);
          process.exit(0);
        } catch (closeErr) {
          console.error('Error closing database during shutdown:', closeErr);
          process.exit(1);
        }
      });
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('unhandledRejection', (reason) => {
      console.error('[Unhandled Rejection]:', reason);
    });
    process.on('uncaughtException', (err) => {
      console.error('[Uncaught Exception]:', err);
      void shutdown('uncaughtException');
    });
  } catch (err) {
    console.error('Failed to bootstrap Almaarefa Network Backend:', err);
    process.exit(1);
  }
}

bootstrap();
