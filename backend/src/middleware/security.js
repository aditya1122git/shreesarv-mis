import helmet from 'helmet';
import { isAllowedOrigin } from '../config/index.js';
import { fail } from '../utils/helpers.js';
import rateLimit from 'express-rate-limit';
export const securityHeaders = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'blob:', 'https://tile.openstreetmap.org'],
      fontSrc: ["'self'"],
      mediaSrc: ["'self'", 'blob:'],
      connectSrc: ["'self'"],
      upgradeInsecureRequests: null
    }
  }
});
export function requestOrigin(req, res, next) {
  res.set('Cache-Control', 'no-store');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const origin = req.get('origin');
    if (origin && !isAllowedOrigin(req, origin) || req.get('sec-fetch-site') === 'cross-site') {
      return next(fail(403, 'Request origin is not permitted.'));
    }
  }
  next();
}
const options = {
  standardHeaders: 'draft-7',
  legacyHeaders: false
};
export const loginLimit = rateLimit({
  ...options,
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: {
    message: 'Too many login attempts. Try again in 15 minutes.'
  }
});
export const captchaLimit = rateLimit({
  ...options,
  windowMs: 15 * 60 * 1000,
  limit: 60,
  message: {
    message: 'Too many CAPTCHA requests. Please try again later.'
  }
});
export const apiLimit = rateLimit({
  ...options,
  windowMs: 60 * 1000,
  limit: 300,
  message: {
    message: 'Too many requests. Please wait a minute.'
  }
});
export const attendanceDeleteLimit = rateLimit({
  ...options,
  windowMs: 15 * 60 * 1000,
  limit: 5,
  message: {
    message: 'Too many attendance deletion attempts. Try again in 15 minutes.'
  }
});

export const employeeUpdateLimit = rateLimit({
  ...options,
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skip: req => req.user?.role !== 'Super Admin',
  skipSuccessfulRequests: true,
  message: {message: 'Too many employee update confirmation attempts. Try again in 15 minutes.'}
});
