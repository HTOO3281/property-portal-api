import { Router } from 'express';
import { z } from 'zod';
import { ListingStatus, VerificationStatus } from '../generated/prisma/enums.js';
import { currentUser, requireAuth } from '../lib/auth.js';
import { conflict, notFound } from '../lib/errors.js';
import { expireOverdueListings } from '../lib/expiry.js';
import { prisma } from '../lib/prisma.js';
import { isVerifiedAgent, serializeAuthUser, serializeListingCard } from '../lib/serializers.js';
import { getQuery, validateBody, validateQuery } from '../lib/validate.js';
import { myanmarPhoneSchema } from './auth.js';

const nullableTrimmed = (max: number) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
    z.string().trim().max(max).nullable().optional()
  );

const nullablePhone = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
  myanmarPhoneSchema.nullable().optional()
);

const UpdateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  phone: myanmarPhoneSchema.optional(),
  viberPhone: nullablePhone,
  messengerUsername: nullableTrimmed(80),
  agencyName: nullableTrimmed(100),
});

const AgentVerificationSchema = z.object({
  agencyName: z.string().trim().min(2, 'Agency name must be 2-100 characters').max(100),
});

const MyListingsQuerySchema = z.object({
  status: z.nativeEnum(ListingStatus).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const usersRouter = Router();

usersRouter.patch('/me', requireAuth, validateBody(UpdateProfileSchema), async (req, res) => {
  const user = currentUser(req);
  const data = req.body as z.infer<typeof UpdateProfileSchema>;

  const updated = await prisma.user.update({
    where: { id: user.id },
    data,
  });

  res.json(serializeAuthUser(updated));
});

usersRouter.post(
  '/me/agent-verification',
  requireAuth,
  validateBody(AgentVerificationSchema),
  async (req, res) => {
    const user = currentUser(req);
    const { agencyName } = req.body as z.infer<typeof AgentVerificationSchema>;

    if (user.agentVerification === VerificationStatus.APPROVED) {
      throw conflict('You are already a verified agent');
    }
    if (user.agentVerification === VerificationStatus.PENDING) {
      throw conflict('Agent verification request is already pending');
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        agencyName,
        agentVerification: VerificationStatus.PENDING,
      },
    });

    res.json(serializeAuthUser(updated));
  }
);

usersRouter.get(
  '/me/listings',
  requireAuth,
  validateQuery(MyListingsQuerySchema),
  async (req, res) => {
    const user = currentUser(req);
    const { status, page, limit } = getQuery<z.infer<typeof MyListingsQuerySchema>>(req);

    await expireOverdueListings(user.id);

    const where = {
      ownerId: user.id,
      ...(status ? { status } : {}),
    };

    const [total, listings] = await Promise.all([
      prisma.listing.count({ where }),
      prisma.listing.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          township: { include: { city: true } },
          images: { orderBy: { position: 'asc' } },
          owner: {
            select: {
              id: true,
              name: true,
              role: true,
              agentVerification: true,
              phone: true,
              viberPhone: true,
              messengerUsername: true,
              agencyName: true,
            },
          },
        },
      }),
    ]);

    res.json({
      data: listings.map(serializeListingCard),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    });
  }
);

usersRouter.get('/users/:id', async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: String(req.params.id) } });
  if (!user) throw notFound('User not found');

  const activeListingCount = await prisma.listing.count({
    where: {
      ownerId: user.id,
      status: ListingStatus.ACTIVE,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
  });

  res.json({
    id: user.id,
    name: user.name,
    role: user.role,
    isVerifiedAgent: isVerifiedAgent(user),
    agencyName: user.agencyName,
    activeListingCount,
  });
});
