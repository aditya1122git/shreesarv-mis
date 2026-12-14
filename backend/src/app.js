import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import fs from 'node:fs';
import { config, root, isAllowedOrigin } from './config/index.js';
import routes from './routes/index.js';
import { getHealth } from './controllers/adminController.js';
import { securityHeaders, requestOrigin, apiLimit } from './middleware/security.js';
import { apiNotFound, errorHandler } from './middleware/errorHandler.js';
export function createApp({
  onProgress = () => {}
} = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  onProgress('middleware');
  app.use(securityHeaders);
  app.use(cors((req, callback) => callback(null, {
    origin: !req.get('origin') || isAllowedOrigin(req, req.get('origin')),
    credentials: true
  })));
  app.use(express.json({
    limit: '1mb'
  }));
  app.use(cookieParser());
  onProgress('routes');
  app.get(['/health', '/api/health'], getHealth);
  app.use('/api', requestOrigin, apiLimit, routes, apiNotFound);
  const dist = path.join(root, 'frontend/dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')));
  }
  app.use(errorHandler);
  return app;
}
