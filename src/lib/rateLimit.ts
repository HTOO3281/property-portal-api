import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';

const rateLimitMessage = (message: string) => ({
  error: {
    code: 'RATE_LIMITED',
    message,
  },
});

export const loginRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => env.isTest,
  message: rateLimitMessage('Too many login attempts. Please try again in a minute.'),
});

export const reportRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => env.isTest,
  message: rateLimitMessage('Too many reports submitted. Please try again later.'),
});
