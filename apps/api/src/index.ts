import './env.js';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import cron from 'node-cron';
import { runIngest } from './ingest.js';
import { runRiskEngine } from './risk.js';
import { registerRoutes } from './routes.js';
import { startTelegramBotPoller } from './alerts.js';

const app = Fastify({ logger: true });

await app.register(cors, {
  origin: true,
});

const healthHandler = async () => {
  return {
    status: 'OK',
    service: 'pravah-api',
    timestamp: new Date().toISOString(),
  };
};

app.get('/health', healthHandler);
app.get('/api/health', healthHandler);

const ingestHandler = async () => {
  const result = await runIngest();
  return { status: 'OK', ...result };
};

app.post('/api/internal/ingest', ingestHandler);
await registerRoutes(app);

// Run ingest + risk every 30 minutes
cron.schedule('*/30 * * * *', async () => {
  app.log.info('Scheduled pipeline run started');
  try {
    const ingest = await runIngest();
    const risk = await runRiskEngine(ingest.runId);
    app.log.info({ ingest, risk }, 'Scheduled pipeline run completed');
  } catch (err) {
    app.log.error(err, 'Scheduled pipeline run failed');
  }
});

const port = Number(process.env.PORT ?? 4000);
const host = '0.0.0.0';

try {
  await app.listen({ port, host });
  app.log.info(`API listening on http://localhost:${port}`);
  startTelegramBotPoller(app.log);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
