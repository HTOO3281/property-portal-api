import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { RequestHandler } from 'express';
import { env } from '../config/env.js';
import { prisma } from './prisma.js';
import { forbidden, unauthorized } from './errors.js';
import type { User } from '../generated/prisma/client.js';
import { Role } from '../generated/prisma/enums.js';

export const BCRYPT_COST = 10;
const TOKEN_TTL = '7d';

export interface JwtPayload {
  sub: string;
  role: Role;
}

export const hashPassword = (plain: string) => bcrypt.hash(plain, BCRYPT_COST);
export const verifyPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);

export function signToken(user: Pick<User, 'id' | 'role'>): string {
  const payload: JwtPayload = { sub: user.id, role: user.role };
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: TOKEN_TTL });
}

function extractToken(header: string | undefined): string | null {
  if (!header) return null;
  const [scheme, token] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) return null;
  return token;
}

async function resolveUser(token: string): Promise<User | null> {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET);
    if (typeof decoded !== 'object' || typeof decoded.sub !== 'string') return null;
    return await prisma.user.findUnique({ where: { id: decoded.sub } });
  } catch {
    return null;
  }
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}

/** Requires a valid bearer token. Role is always read from the DB (not trusted from the token). */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token = extractToken(req.headers.authorization);
  if (!token) return next(unauthorized());
  const user = await resolveUser(token);
  if (!user) return next(unauthorized('Invalid or expired token'));
  req.user = user;
  next();
};

/** Attaches req.user when a valid token is present; never fails. */
export const optionalAuth: RequestHandler = async (req, _res, next) => {
  const token = extractToken(req.headers.authorization);
  if (token) {
    const user = await resolveUser(token);
    if (user) req.user = user;
  }
  next();
};

export const requireAdmin: RequestHandler = (req, _res, next) => {
  if (!req.user) return next(unauthorized());
  if (req.user.role !== Role.ADMIN) return next(forbidden('Admin access required'));
  next();
};

export function currentUser(req: { user?: User }): User {
  if (!req.user) throw unauthorized();
  return req.user;
}
