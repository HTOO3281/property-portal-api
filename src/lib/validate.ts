import type { Request, RequestHandler } from 'express';
import type { ZodType } from 'zod';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      validatedQuery?: unknown;
    }
  }
}

export function validateBody<T>(schema: ZodType<T>): RequestHandler {
  return (req, _res, next) => {
    req.body = schema.parse(req.body);
    next();
  };
}

export function validateQuery<T>(schema: ZodType<T>): RequestHandler {
  return (req, _res, next) => {
    req.validatedQuery = schema.parse(req.query);
    next();
  };
}

export function getQuery<T>(req: Request): T {
  return req.validatedQuery as T;
}
