import { Router } from 'express';
import { z } from 'zod';
import {
  Furnishing,
  ListingStatus,
  OwnershipDoc,
  PropertyType,
  Purpose,
  ReportReason,
  Role,
} from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';
import { currentUser, optionalAuth, requireAuth } from '../lib/auth.js';
import { badRequest, forbidden, notFound } from '../lib/errors.js';
import { expireOverdueListings } from '../lib/expiry.js';
import {
  deleteListingImageFiles,
  MAX_LISTING_IMAGES,
  saveListingImageFile,
  uploadImagesMiddleware,
} from '../lib/images.js';
import { prisma } from '../lib/prisma.js';
import { reportRateLimiter } from '../lib/rateLimit.js';
import {
  serializeImage,
  serializeListingCard,
  serializeListingDetail,
} from '../lib/serializers.js';
import { getQuery, validateBody, validateQuery } from '../lib/validate.js';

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

const SearchQuerySchema = z.object({
  purpose: z.nativeEnum(Purpose).optional(),
  city: z.string().trim().min(1).optional(),
  township: z.string().trim().min(1).optional(),
  propertyType: z.string().trim().min(1).optional(),
  minPrice: z.coerce.number().int().nonnegative().optional(),
  maxPrice: z.coerce.number().int().positive().optional(),
  minBedrooms: z.coerce.number().int().min(0).max(20).optional(),
  furnishing: z.nativeEnum(Furnishing).optional(),
  q: z.string().trim().max(120).optional(),
  sort: z.enum(['newest', 'price_asc', 'price_desc']).default('newest'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const CreateListingSchema = z.object({
  townshipId: z.number().int().positive(),
  purpose: z.nativeEnum(Purpose),
  propertyType: z.nativeEnum(PropertyType),
  title: z.string().trim().min(10, 'Title must be 10-120 characters').max(120),
  description: z.string().trim().min(30, 'Description must be 30-5000 characters').max(5000),
  priceMmk: z.number().int().positive('Price must be a positive integer in MMK').max(Number.MAX_SAFE_INTEGER),
  priceNegotiable: z.boolean().default(false),
  bedrooms: z.number().int().min(0).max(20).nullable().optional(),
  bathrooms: z.number().int().min(0).max(20).nullable().optional(),
  areaSqft: z.number().int().positive().nullable().optional(),
  landWidthFt: z.number().int().positive().nullable().optional(),
  landLengthFt: z.number().int().positive().nullable().optional(),
  floor: z.number().int().min(0).nullable().optional(),
  hasLift: z.boolean().nullable().optional(),
  ownershipDoc: z.nativeEnum(OwnershipDoc).nullable().optional(),
  furnishing: z.nativeEnum(Furnishing).nullable().optional(),
  advanceMonths: z.number().int().min(1).max(24).nullable().optional(),
  address: z.string().trim().min(1, 'Address is required').max(200),
});

const UpdateListingSchema = CreateListingSchema.partial();

const StatusUpdateSchema = z.object({
  status: z.enum([ListingStatus.SOLD, ListingStatus.RENTED]),
});

const ImageOrderSchema = z.object({
  imageIds: z.array(z.string().min(1)).min(1),
});

const ReportSchema = z.object({
  reason: z.nativeEnum(ReportReason),
  note: z.string().trim().max(500).optional(),
});

function validateListingRules(input: {
  purpose: Purpose;
  propertyType: PropertyType;
  ownershipDoc?: OwnershipDoc | null;
  furnishing?: Furnishing | null;
  advanceMonths?: number | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
}) {
  if (input.purpose === Purpose.RENT && input.ownershipDoc != null) {
    throw badRequest('ownershipDoc is only allowed for SALE listings', [
      { path: 'ownershipDoc', message: 'Not allowed for RENT listings' },
    ]);
  }
  if (input.purpose === Purpose.SALE && (input.advanceMonths != null || input.furnishing != null)) {
    throw badRequest('advanceMonths and furnishing are only allowed for RENT listings', [
      {
        path: input.advanceMonths != null ? 'advanceMonths' : 'furnishing',
        message: 'Not allowed for SALE listings',
      },
    ]);
  }
  if (input.propertyType === PropertyType.LAND && (input.bedrooms != null || input.bathrooms != null)) {
    throw badRequest('bedrooms and bathrooms must be null for LAND listings', [
      {
        path: input.bedrooms != null ? 'bedrooms' : 'bathrooms',
        message: 'Must be null for LAND',
      },
    ]);
  }
}

export const listingsRouter = Router();

listingsRouter.get('/', validateQuery(SearchQuerySchema), async (req, res) => {
  await expireOverdueListings();

  const q = getQuery<z.infer<typeof SearchQuerySchema>>(req);

  let propertyTypes: PropertyType[] | undefined;
  if (q.propertyType) {
    const rawTypes = q.propertyType.split(',').map((s) => s.trim()).filter(Boolean);
    const validSet = new Set<string>(Object.values(PropertyType));
    for (const t of rawTypes) {
      if (!validSet.has(t)) {
        throw badRequest(`Invalid propertyType: ${t}`, [
          { path: 'propertyType', message: `Unsupported propertyType "${t}"` },
        ]);
      }
    }
    propertyTypes = rawTypes as PropertyType[];
  }

  const townshipSlugs = q.township
    ? q.township.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
    : undefined;

  const where: Prisma.ListingWhereInput = {
    status: ListingStatus.ACTIVE,
    ...(q.purpose ? { purpose: q.purpose } : {}),
    ...(propertyTypes && propertyTypes.length > 0 ? { propertyType: { in: propertyTypes } } : {}),
    ...(q.minPrice != null || q.maxPrice != null
      ? {
          priceMmk: {
            ...(q.minPrice != null ? { gte: BigInt(q.minPrice) } : {}),
            ...(q.maxPrice != null ? { lte: BigInt(q.maxPrice) } : {}),
          },
        }
      : {}),
    ...(q.minBedrooms != null ? { bedrooms: { gte: q.minBedrooms } } : {}),
    ...(q.furnishing ? { furnishing: q.furnishing } : {}),
    ...(q.city || (townshipSlugs && townshipSlugs.length > 0)
      ? {
          township: {
            ...(q.city ? { city: { slug: q.city.toLowerCase() } } : {}),
            ...(townshipSlugs && townshipSlugs.length > 0 ? { slug: { in: townshipSlugs } } : {}),
          },
        }
      : {}),
    ...(q.q
      ? {
          OR: [
            { title: { contains: q.q } },
            { description: { contains: q.q } },
            { address: { contains: q.q } },
          ],
        }
      : {}),
  };

  const orderBy: Prisma.ListingOrderByWithRelationInput[] =
    q.sort === 'price_asc'
      ? [{ priceMmk: 'asc' }, { createdAt: 'desc' }]
      : q.sort === 'price_desc'
        ? [{ priceMmk: 'desc' }, { createdAt: 'desc' }]
        : [{ publishedAt: 'desc' }, { createdAt: 'desc' }];

  const [total, listings] = await Promise.all([
    prisma.listing.count({ where }),
    prisma.listing.findMany({
      where,
      orderBy,
      skip: (q.page - 1) * q.limit,
      take: q.limit,
      include: {
        ...listingInclude,
        images: { orderBy: { position: 'asc' }, take: 1 },
      },
    }),
  ]);

  res.json({
    data: listings.map(serializeListingCard),
    meta: {
      page: q.page,
      limit: q.limit,
      total,
      totalPages: Math.ceil(total / q.limit) || 1,
    },
  });
});

listingsRouter.get('/:id', optionalAuth, async (req, res) => {
  const id = String(req.params.id);
  const listing = await prisma.listing.findUnique({
    where: { id },
    include: listingInclude,
  });

  if (!listing) throw notFound('Listing not found');

  // On-read expiry check
  if (
    listing.status === ListingStatus.ACTIVE &&
    listing.expiresAt &&
    listing.expiresAt < new Date()
  ) {
    await prisma.listing.update({
      where: { id: listing.id },
      data: { status: ListingStatus.EXPIRED },
    });
    listing.status = ListingStatus.EXPIRED;
  }

  const isOwnerOrAdmin =
    req.user != null && (req.user.id === listing.ownerId || req.user.role === Role.ADMIN);

  if (listing.status !== ListingStatus.ACTIVE && !isOwnerOrAdmin) {
    throw notFound('Listing not found');
  }

  if (listing.status === ListingStatus.ACTIVE) {
    const updated = await prisma.listing.update({
      where: { id: listing.id },
      data: { viewCount: { increment: 1 } },
      select: { viewCount: true },
    });
    listing.viewCount = updated.viewCount;
  }

  res.json(serializeListingDetail(listing));
});

listingsRouter.post('/', requireAuth, validateBody(CreateListingSchema), async (req, res) => {
  const user = currentUser(req);
  const body = req.body as z.infer<typeof CreateListingSchema>;

  validateListingRules(body);

  const activeOrPendingCount = await prisma.listing.count({
    where: {
      ownerId: user.id,
      status: { in: [ListingStatus.PENDING, ListingStatus.ACTIVE] },
    },
  });
  if (activeOrPendingCount >= 20) {
    throw badRequest('Maximum limit of 20 active or pending listings reached');
  }

  const township = await prisma.township.findUnique({ where: { id: body.townshipId } });
  if (!township) {
    throw badRequest('Invalid townshipId', [
      { path: 'townshipId', message: 'Township does not exist' },
    ]);
  }

  const created = await prisma.listing.create({
    data: {
      ...body,
      ownerId: user.id,
      priceMmk: BigInt(body.priceMmk),
      status: ListingStatus.PENDING,
    },
    include: listingInclude,
  });

  res.status(201).json(serializeListingDetail(created));
});

listingsRouter.patch('/:id', requireAuth, validateBody(UpdateListingSchema), async (req, res) => {
  const user = currentUser(req);
  const id = String(req.params.id);
  const patch = req.body as z.infer<typeof UpdateListingSchema>;

  const existing = await prisma.listing.findUnique({ where: { id } });
  if (!existing) throw notFound('Listing not found');
  if (existing.ownerId !== user.id) throw forbidden('You do not own this listing');

  if (patch.townshipId != null) {
    const township = await prisma.township.findUnique({ where: { id: patch.townshipId } });
    if (!township) {
      throw badRequest('Invalid townshipId', [
        { path: 'townshipId', message: 'Township does not exist' },
      ]);
    }
  }

  const merged = {
    purpose: patch.purpose ?? existing.purpose,
    propertyType: patch.propertyType ?? existing.propertyType,
    ownershipDoc: patch.ownershipDoc !== undefined ? patch.ownershipDoc : existing.ownershipDoc,
    furnishing: patch.furnishing !== undefined ? patch.furnishing : existing.furnishing,
    advanceMonths: patch.advanceMonths !== undefined ? patch.advanceMonths : existing.advanceMonths,
    bedrooms: patch.bedrooms !== undefined ? patch.bedrooms : existing.bedrooms,
    bathrooms: patch.bathrooms !== undefined ? patch.bathrooms : existing.bathrooms,
  };
  validateListingRules(merged);

  const sensitiveChange =
    (patch.priceMmk !== undefined && BigInt(patch.priceMmk) !== existing.priceMmk) ||
    (patch.title !== undefined && patch.title !== existing.title) ||
    (patch.description !== undefined && patch.description !== existing.description);

  const shouldResetToPending =
    (existing.status === ListingStatus.ACTIVE && sensitiveChange) ||
    existing.status === ListingStatus.REJECTED;

  const updated = await prisma.listing.update({
    where: { id },
    data: {
      ...patch,
      ...(patch.priceMmk !== undefined ? { priceMmk: BigInt(patch.priceMmk) } : {}),
      ...(shouldResetToPending
        ? {
            status: ListingStatus.PENDING,
            rejectionReason: null,
            publishedAt: null,
            expiresAt: null,
          }
        : {}),
    },
    include: listingInclude,
  });

  res.json(serializeListingDetail(updated));
});

listingsRouter.delete('/:id', requireAuth, async (req, res) => {
  const user = currentUser(req);
  const id = String(req.params.id);

  const existing = await prisma.listing.findUnique({
    where: { id },
    include: { images: true },
  });
  if (!existing) throw notFound('Listing not found');
  if (existing.ownerId !== user.id && user.role !== Role.ADMIN) {
    throw forbidden('You do not have permission to delete this listing');
  }

  await prisma.listing.delete({ where: { id } });
  await Promise.all(existing.images.map((img) => deleteListingImageFiles(img.url)));

  res.json({ deleted: true });
});

listingsRouter.post('/:id/status', requireAuth, validateBody(StatusUpdateSchema), async (req, res) => {
  const user = currentUser(req);
  const id = String(req.params.id);
  const { status } = req.body as z.infer<typeof StatusUpdateSchema>;

  const existing = await prisma.listing.findUnique({ where: { id } });
  if (!existing) throw notFound('Listing not found');
  if (existing.ownerId !== user.id) throw forbidden('You do not own this listing');

  if (existing.status !== ListingStatus.ACTIVE) {
    throw badRequest('Only ACTIVE listings can be marked as SOLD or RENTED');
  }
  if (status === ListingStatus.SOLD && existing.purpose !== Purpose.SALE) {
    throw badRequest('Only SALE listings can be marked as SOLD');
  }
  if (status === ListingStatus.RENTED && existing.purpose !== Purpose.RENT) {
    throw badRequest('Only RENT listings can be marked as RENTED');
  }

  const updated = await prisma.listing.update({
    where: { id },
    data: { status },
    include: listingInclude,
  });

  res.json(serializeListingDetail(updated));
});

listingsRouter.post('/:id/renew', requireAuth, async (req, res) => {
  const user = currentUser(req);
  const id = String(req.params.id);

  const existing = await prisma.listing.findUnique({ where: { id } });
  if (!existing) throw notFound('Listing not found');
  if (existing.ownerId !== user.id) throw forbidden('You do not own this listing');

  const isExpiredOnRead =
    existing.status === ListingStatus.ACTIVE &&
    existing.expiresAt != null &&
    existing.expiresAt < new Date();

  if (existing.status !== ListingStatus.EXPIRED && !isExpiredOnRead) {
    throw badRequest('Only EXPIRED listings can be renewed');
  }

  const updated = await prisma.listing.update({
    where: { id },
    data: {
      status: ListingStatus.PENDING,
      publishedAt: null,
      expiresAt: null,
    },
    include: listingInclude,
  });

  res.json(serializeListingDetail(updated));
});

listingsRouter.post('/:id/images', requireAuth, uploadImagesMiddleware, async (req, res) => {
  const user = currentUser(req);
  const id = String(req.params.id);

  const existing = await prisma.listing.findUnique({
    where: { id },
    include: { images: { orderBy: { position: 'asc' } } },
  });
  if (!existing) throw notFound('Listing not found');
  if (existing.ownerId !== user.id) throw forbidden('You do not own this listing');

  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  if (files.length === 0) {
    throw badRequest('Please upload at least one image using field "images[]"');
  }
  if (existing.images.length + files.length > MAX_LISTING_IMAGES) {
    throw badRequest(`A listing can have at most ${MAX_LISTING_IMAGES} images`);
  }

  const startPos = existing.images.length;
  const savedUrls: string[] = [];
  for (const file of files) {
    const url = await saveListingImageFile(id, file.buffer);
    savedUrls.push(url);
  }

  const createdImages = await prisma.$transaction(async (tx) => {
    const records = await Promise.all(
      savedUrls.map((url, idx) =>
        tx.listingImage.create({
          data: {
            listingId: id,
            url,
            position: startPos + idx,
          },
        })
      )
    );

    if (existing.status === ListingStatus.ACTIVE) {
      await tx.listing.update({
        where: { id },
        data: { status: ListingStatus.PENDING, publishedAt: null, expiresAt: null },
      });
    }

    return records;
  });

  res.status(201).json({ data: createdImages.map(serializeImage) });
});

listingsRouter.delete('/:id/images/:imageId', requireAuth, async (req, res) => {
  const user = currentUser(req);
  const id = String(req.params.id);
  const imageId = String(req.params.imageId);

  const existing = await prisma.listing.findUnique({
    where: { id },
    include: { images: { orderBy: { position: 'asc' } } },
  });
  if (!existing) throw notFound('Listing not found');
  if (existing.ownerId !== user.id) throw forbidden('You do not own this listing');

  const target = existing.images.find((img) => img.id === imageId);
  if (!target) throw notFound('Image not found');

  const remaining = existing.images.filter((img) => img.id !== imageId);

  await prisma.$transaction(async (tx) => {
    await tx.listingImage.delete({ where: { id: imageId } });
    await Promise.all(
      remaining.map((img, idx) =>
        tx.listingImage.update({
          where: { id: img.id },
          data: { position: idx },
        })
      )
    );

    if (existing.status === ListingStatus.ACTIVE) {
      await tx.listing.update({
        where: { id },
        data: { status: ListingStatus.PENDING, publishedAt: null, expiresAt: null },
      });
    }
  });

  await deleteListingImageFiles(target.url);
  res.json({ deleted: true });
});

listingsRouter.patch('/:id/images/order', requireAuth, validateBody(ImageOrderSchema), async (req, res) => {
  const user = currentUser(req);
  const id = String(req.params.id);
  const { imageIds } = req.body as z.infer<typeof ImageOrderSchema>;

  const existing = await prisma.listing.findUnique({
    where: { id },
    include: { images: { orderBy: { position: 'asc' } } },
  });
  if (!existing) throw notFound('Listing not found');
  if (existing.ownerId !== user.id) throw forbidden('You do not own this listing');

  const existingIds = new Set(existing.images.map((i) => i.id));
  const incomingIds = new Set(imageIds);
  if (
    imageIds.length !== existing.images.length ||
    incomingIds.size !== existingIds.size ||
    !imageIds.every((imgId) => existingIds.has(imgId))
  ) {
    throw badRequest('imageIds must match all images belonging to this listing');
  }

  const updatedImages = await prisma.$transaction(async (tx) => {
    const updated = await Promise.all(
      imageIds.map((imgId, idx) =>
        tx.listingImage.update({
          where: { id: imgId },
          data: { position: idx },
        })
      )
    );

    if (existing.status === ListingStatus.ACTIVE) {
      await tx.listing.update({
        where: { id },
        data: { status: ListingStatus.PENDING, publishedAt: null, expiresAt: null },
      });
    }

    return updated;
  });

  res.json({ data: updatedImages.map(serializeImage) });
});

listingsRouter.post('/:id/report', optionalAuth, reportRateLimiter, validateBody(ReportSchema), async (req, res) => {
  const id = String(req.params.id);
  const { reason, note } = req.body as z.infer<typeof ReportSchema>;

  const existing = await prisma.listing.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw notFound('Listing not found');

  const report = await prisma.report.create({
    data: {
      listingId: id,
      reporterId: req.user?.id ?? null,
      reason,
      note,
    },
  });

  res.status(201).json({
    id: report.id,
    listingId: report.listingId,
    reason: report.reason,
    note: report.note,
    createdAt: report.createdAt.toISOString(),
  });
});
