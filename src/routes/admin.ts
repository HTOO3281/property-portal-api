import { Router } from 'express';
import { z } from 'zod';
import { ListingStatus, Role, VerificationStatus } from '../generated/prisma/enums.js';
import { requireAdmin, requireAuth } from '../lib/auth.js';
import { badRequest, notFound } from '../lib/errors.js';
import { prisma } from '../lib/prisma.js';
import { serializeAuthUser, serializeListingCard, serializeListingDetail } from '../lib/serializers.js';
import { getQuery, validateBody, validateQuery } from '../lib/validate.js';

const SIXTY_DAYS_MS = 60 * 24 * 60 * 60 * 1000;

const AdminListingsQuerySchema = z.object({
  status: z.nativeEnum(ListingStatus).default(ListingStatus.PENDING),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const RejectListingSchema = z.object({
  reason: z.string().trim().min(3, 'Rejection reason must be at least 3 characters').max(500),
});

const AdminReportsQuerySchema = z.object({
  resolved: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? false : v === 'true')),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const listingInclude = {
  township: { include: { city: true } },
  images: { orderBy: { position: 'asc' as const } },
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
};

export const adminRouter = Router();

adminRouter.use(requireAuth, requireAdmin);

adminRouter.get('/listings', validateQuery(AdminListingsQuerySchema), async (req, res) => {
  const { status, page, limit } = getQuery<z.infer<typeof AdminListingsQuerySchema>>(req);

  const where = { status };
  const [total, listings] = await Promise.all([
    prisma.listing.count({ where }),
    prisma.listing.findMany({
      where,
      orderBy: { createdAt: 'asc' },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        ...listingInclude,
        images: { orderBy: { position: 'asc' }, take: 1 },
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
});

adminRouter.post('/listings/:id/approve', async (req, res) => {
  const id = String(req.params.id);
  const existing = await prisma.listing.findUnique({ where: { id } });
  if (!existing) throw notFound('Listing not found');

  const now = new Date();
  const expiresAt = new Date(now.getTime() + SIXTY_DAYS_MS);

  const updated = await prisma.listing.update({
    where: { id },
    data: {
      status: ListingStatus.ACTIVE,
      rejectionReason: null,
      publishedAt: now,
      expiresAt,
    },
    include: listingInclude,
  });

  res.json(serializeListingDetail(updated));
});

adminRouter.post('/listings/:id/reject', validateBody(RejectListingSchema), async (req, res) => {
  const id = String(req.params.id);
  const { reason } = req.body as z.infer<typeof RejectListingSchema>;

  const existing = await prisma.listing.findUnique({ where: { id } });
  if (!existing) throw notFound('Listing not found');

  const updated = await prisma.listing.update({
    where: { id },
    data: {
      status: ListingStatus.REJECTED,
      rejectionReason: reason,
    },
    include: listingInclude,
  });

  res.json(serializeListingDetail(updated));
});

adminRouter.get('/agent-requests', async (_req, res) => {
  const users = await prisma.user.findMany({
    where: { agentVerification: VerificationStatus.PENDING },
    orderBy: { updatedAt: 'asc' },
  });

  res.json({ data: users.map(serializeAuthUser) });
});

adminRouter.post('/agent-requests/:userId/approve', async (req, res) => {
  const userId = String(req.params.userId);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw notFound('User not found');

  if (user.agentVerification !== VerificationStatus.PENDING) {
    throw badRequest('User does not have a pending agent verification request');
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      role: Role.AGENT,
      agentVerification: VerificationStatus.APPROVED,
    },
  });

  res.json(serializeAuthUser(updated));
});

adminRouter.post('/agent-requests/:userId/reject', async (req, res) => {
  const userId = String(req.params.userId);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw notFound('User not found');

  if (user.agentVerification !== VerificationStatus.PENDING) {
    throw badRequest('User does not have a pending agent verification request');
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      agentVerification: VerificationStatus.REJECTED,
    },
  });

  res.json(serializeAuthUser(updated));
});

adminRouter.get('/reports', validateQuery(AdminReportsQuerySchema), async (req, res) => {
  const { resolved, page, limit } = getQuery<z.infer<typeof AdminReportsQuerySchema>>(req);

  const where = { resolved };
  const [total, reports] = await Promise.all([
    prisma.report.count({ where }),
    prisma.report.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        listing: {
          select: { id: true, title: true, status: true, purpose: true },
        },
        reporter: {
          select: { id: true, name: true, email: true },
        },
      },
    }),
  ]);

  res.json({
    data: reports.map((r) => ({
      id: r.id,
      reason: r.reason,
      note: r.note,
      resolved: r.resolved,
      createdAt: r.createdAt.toISOString(),
      listing: r.listing,
      reporter: r.reporter,
    })),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  });
});

adminRouter.post('/reports/:id/resolve', async (req, res) => {
  const id = String(req.params.id);
  const existing = await prisma.report.findUnique({ where: { id } });
  if (!existing) throw notFound('Report not found');

  const updated = await prisma.report.update({
    where: { id },
    data: { resolved: true },
  });

  res.json({
    id: updated.id,
    resolved: updated.resolved,
  });
});

adminRouter.get('/stats', async (_req, res) => {
  const [
    totalUsers,
    verifiedAgents,
    statusCounts,
    pendingReports,
    totalReports,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { agentVerification: VerificationStatus.APPROVED } }),
    prisma.listing.groupBy({
      by: ['status'],
      _count: { _all: true },
    }),
    prisma.report.count({ where: { resolved: false } }),
    prisma.report.count(),
  ]);

  const byStatus: Record<ListingStatus, number> = {
    PENDING: 0,
    ACTIVE: 0,
    REJECTED: 0,
    SOLD: 0,
    RENTED: 0,
    EXPIRED: 0,
  };
  let totalListings = 0;
  for (const row of statusCounts) {
    byStatus[row.status] = row._count._all;
    totalListings += row._count._all;
  }

  res.json({
    users: {
      total: totalUsers,
      agents: verifiedAgents,
    },
    listings: {
      total: totalListings,
      pending: byStatus.PENDING,
      active: byStatus.ACTIVE,
      rejected: byStatus.REJECTED,
      sold: byStatus.SOLD,
      rented: byStatus.RENTED,
      expired: byStatus.EXPIRED,
    },
    reports: {
      pending: pendingReports,
      total: totalReports,
    },
  });
});
