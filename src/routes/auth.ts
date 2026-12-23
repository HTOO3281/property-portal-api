import { Router } from 'express';
import { z } from 'zod';
import { currentUser, hashPassword, requireAuth, signToken, verifyPassword } from '../lib/auth.js';
import { conflict, unauthorized } from '../lib/errors.js';
import { prisma } from '../lib/prisma.js';
import { loginRateLimiter } from '../lib/rateLimit.js';
import { serializeAuthUser } from '../lib/serializers.js';
import { validateBody } from '../lib/validate.js';

export const myanmarPhoneSchema = z
  .string()
  .trim()
  .regex(/^09\d{7,9}$/, 'Phone must be in Myanmar format (09 followed by 7-9 digits)');

const RegisterSchema = z.object({
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  name: z.string().trim().min(2, 'Name must be 2-80 characters').max(80),
  phone: myanmarPhoneSchema,
});

const LoginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const authRouter = Router();

authRouter.post('/register', validateBody(RegisterSchema), async (req, res) => {
  const { email, password, name, phone } = req.body as z.infer<typeof RegisterSchema>;

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw conflict('Email is already registered');
  }

  const passwordHash = await hashPassword(password);
  const user = await prisma.user.create({
    data: { email, passwordHash, name, phone },
  });

  const token = signToken(user);
  res.status(201).json({
    token,
    user: serializeAuthUser(user),
  });
});

authRouter.post('/login', loginRateLimiter, validateBody(LoginSchema), async (req, res) => {
  const { email, password } = req.body as z.infer<typeof LoginSchema>;

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw unauthorized('Invalid email or password');
  }

  const token = signToken(user);
  res.json({
    token,
    user: serializeAuthUser(user),
  });
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json(serializeAuthUser(currentUser(req)));
});
