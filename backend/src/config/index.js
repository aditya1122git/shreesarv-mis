import dotenv from 'dotenv';
import mongoose from 'mongoose';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
dotenv.config({
  path: path.join(root, '.env'),
  quiet: true
});
export const config = {
  production: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT || 5000),
  mongoUri: process.env.MONGODB_URI || '',
  dbName: process.env.MONGODB_DB || 'shreesarv_mis',
  secret: process.env.JWT_SECRET_KEY || '',
  uploadDir: path.join(root, 'backend', 'uploads'),
  credentialsFile: path.join(root, 'backend', 'private', 'seed-credentials.json'),
  demo: process.env.MIS_DEMO === 'true'
};
export function validateConfig() {
  if (!/^mongodb(\+srv)?:\/\//.test(config.mongoUri)) throw new Error('Set MONGODB_URI in the root .env.');
  if (config.secret.length < 32 || /REPLACE|CHANGE_ME/i.test(config.secret)) throw new Error('JWT_SECRET_KEY must be a random secret of at least 32 characters.');
  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) throw new Error('PORT must be an integer from 1 to 65535.');
}
export async function connectDatabase() {
  validateConfig();
  return mongoose.connect(config.mongoUri, {
    dbName: config.dbName,
    serverSelectionTimeoutMS: 10000,
    connectTimeoutMS: 10000
  });
}
export async function disconnectDatabase() {
  await mongoose.disconnect();
}
export function isAllowedOrigin(req, origin) {
  if (origin === `${req.protocol}://${req.get('host')}`) return true;
  if (!config.production) return ['http://localhost:5173', 'http://127.0.0.1:5173'].includes(origin);
  return false;
}
