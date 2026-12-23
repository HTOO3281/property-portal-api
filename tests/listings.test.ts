import sharp from 'sharp';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { ListingStatus, Role } from '../src/generated/prisma/enums.js';
import { hashPassword, signToken } from '../src/lib/auth.js';
import { prisma } from '../src/lib/prisma.js';

const app = createApp();

async function createTestUser(email = 'owner@example.com', role: Role = Role.USER) {
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: await hashPassword('password123'),
      name: 'Test Owner',
      phone: '09791234567',
      role,
    },
  });
  return { user, token: signToken(user) };
}

describe('Listings CRUD, validation, search, images & expiry', () => {
  it('returns cities with nested townships', async () => {
    const res = await request(app).get('/api/v1/cities');
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThanOrEqual(2);
    const yangon = res.body.data.find((c: { slug: string }) => c.slug === 'yangon');
    expect(yangon).toBeDefined();
    expect(yangon.townships.length).toBeGreaterThanOrEqual(2);
  });

  it('enforces Rule 8 validation rules on create', async () => {
    const { token } = await createTestUser();
    const bahan = await prisma.township.findUniqueOrThrow({ where: { slug: 'bahan' } });

    // ownershipDoc not allowed for RENT
    const res1 = await request(app)
      .post('/api/v1/listings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        townshipId: bahan.id,
        purpose: 'RENT',
        propertyType: 'CONDO',
        title: 'Nice Condo in Bahan',
        description: 'This is a very nice condo in Bahan township with great view.',
        priceMmk: 1200000,
        ownershipDoc: 'GRANT',
        address: 'Golden Valley, Bahan',
      });
    expect(res1.status).toBe(400);

    // advanceMonths not allowed for SALE
    const res2 = await request(app)
      .post('/api/v1/listings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        townshipId: bahan.id,
        purpose: 'SALE',
        propertyType: 'CONDO',
        title: 'Nice Condo in Bahan',
        description: 'This is a very nice condo in Bahan township with great view.',
        priceMmk: 350000000,
        advanceMonths: 6,
        address: 'Golden Valley, Bahan',
      });
    expect(res2.status).toBe(400);

    // bedrooms must be null for LAND
    const res3 = await request(app)
      .post('/api/v1/listings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        townshipId: bahan.id,
        purpose: 'SALE',
        propertyType: 'LAND',
        title: 'Land Plot in Bahan',
        description: 'Flat residential land plot in Bahan township ready to build.',
        priceMmk: 500000000,
        bedrooms: 2,
        address: 'Golden Valley, Bahan',
      });
    expect(res3.status).toBe(400);
  });

  it('creates listing, searches with filters/sort/pagination, enforces ownership & Rule 5', async () => {
    const { user: owner, token: ownerToken } = await createTestUser('owner1@example.com');
    const { token: otherToken } = await createTestUser('other@example.com');
    const { token: adminToken } = await createTestUser('admin@example.com', Role.ADMIN);

    const bahan = await prisma.township.findUniqueOrThrow({ where: { slug: 'bahan' } });
    const pabedan = await prisma.township.findUniqueOrThrow({ where: { slug: 'pabedan' } });
    const mdy = await prisma.township.findUniqueOrThrow({ where: { slug: 'chanayethazan' } });

    // Create 1st listing (PENDING)
    const createRes = await request(app)
      .post('/api/v1/listings')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        townshipId: pabedan.id,
        purpose: 'RENT',
        propertyType: 'CONDO',
        title: '2BR Condo near Junction City',
        description: 'Bright 2-bedroom condo within walking distance to Junction City.',
        priceMmk: 1200000,
        bedrooms: 2,
        bathrooms: 2,
        areaSqft: 1100,
        furnishing: 'FULLY_FURNISHED',
        advanceMonths: 6,
        address: 'Shwedagon Pagoda Road, Pabedan',
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.status).toBe('PENDING');
    expect(createRes.body.priceMmk).toBe(1200000);
    const listingId = createRes.body.id as string;

    // Public cannot see PENDING listing
    const publicPending = await request(app).get(`/api/v1/listings/${listingId}`);
    expect(publicPending.status).toBe(404);

    // Owner can see PENDING listing
    const ownerPending = await request(app)
      .get(`/api/v1/listings/${listingId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(ownerPending.status).toBe(200);

    // Non-owner cannot edit
    const forbiddenEdit = await request(app)
      .patch(`/api/v1/listings/${listingId}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ title: 'Hacked Title For Listing' });
    expect(forbiddenEdit.status).toBe(403);

    // Approve listing
    const approveRes = await request(app)
      .post(`/api/v1/admin/listings/${listingId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.status).toBe('ACTIVE');

    // Create 2 more ACTIVE listings for search tests
    await prisma.listing.createMany({
      data: [
        {
          ownerId: owner.id,
          townshipId: bahan.id,
          purpose: 'RENT',
          propertyType: 'APARTMENT',
          title: 'Budget 1BR Apartment in Bahan',
          description: 'Cozy 1-bedroom apartment in Bahan township near bus stop.',
          priceMmk: BigInt(500000),
          bedrooms: 1,
          bathrooms: 1,
          furnishing: 'SEMI_FURNISHED',
          address: 'Bahan Road',
          status: ListingStatus.ACTIVE,
          publishedAt: new Date(),
          expiresAt: new Date(Date.now() + 86400000),
        },
        {
          ownerId: owner.id,
          townshipId: mdy.id,
          purpose: 'SALE',
          propertyType: 'LANDED_HOUSE',
          title: 'Mandalay Family House For Sale',
          description: 'Spacious family house in Chanayethazan Mandalay with parking.',
          priceMmk: BigInt(450000000),
          bedrooms: 4,
          bathrooms: 3,
          address: '73rd Street, Mandalay',
          status: ListingStatus.ACTIVE,
          publishedAt: new Date(),
          expiresAt: new Date(Date.now() + 86400000),
        },
      ],
    });

    // Search RENT in yangon, sort price_asc
    const searchRes = await request(app).get(
      '/api/v1/listings?purpose=RENT&city=yangon&sort=price_asc&page=1&limit=10'
    );
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.meta.total).toBe(2);
    expect(searchRes.body.data[0].priceMmk).toBe(500000);
    expect(searchRes.body.data[1].priceMmk).toBe(1200000);

    // Comma-separated township & propertyType + minBedrooms
    const filteredRes = await request(app).get(
      '/api/v1/listings?township=pabedan,bahan&propertyType=CONDO,APARTMENT&minBedrooms=2'
    );
    expect(filteredRes.status).toBe(200);
    expect(filteredRes.body.meta.total).toBe(1);
    expect(filteredRes.body.data[0].id).toBe(listingId);

    // View detail increments viewCount
    const detailRes = await request(app).get(`/api/v1/listings/${listingId}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.viewCount).toBe(1);

    // Rule 5: editing price on ACTIVE sends back to PENDING
    const patchRes = await request(app)
      .patch(`/api/v1/listings/${listingId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ priceMmk: 1300000 });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.status).toBe('PENDING');
  });

  it('handles image upload/reorder/delete, status SOLD/RENTED, and expiry renew', async () => {
    const { token: ownerToken } = await createTestUser('imgowner@example.com');
    const { token: adminToken } = await createTestUser('imgadmin@example.com', Role.ADMIN);
    const bahan = await prisma.township.findUniqueOrThrow({ where: { slug: 'bahan' } });

    const createRes = await request(app)
      .post('/api/v1/listings')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        townshipId: bahan.id,
        purpose: 'RENT',
        propertyType: 'CONDO',
        title: 'Condo with Photos in Bahan',
        description: 'A lovely condo in Bahan with multiple photos uploaded.',
        priceMmk: 1500000,
        bedrooms: 2,
        bathrooms: 2,
        address: 'Bahan Main Road',
      });
    const listingId = createRes.body.id as string;

    // Create a valid 100x100 PNG buffer via sharp
    const pngBuffer = await sharp({
      create: { width: 100, height: 100, channels: 3, background: { r: 30, g: 100, b: 200 } },
    })
      .png()
      .toBuffer();

    const uploadRes = await request(app)
      .post(`/api/v1/listings/${listingId}/images`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .attach('images[]', pngBuffer, 'photo1.png')
      .attach('images[]', pngBuffer, 'photo2.png');

    expect(uploadRes.status).toBe(201);
    expect(uploadRes.body.data).toHaveLength(2);
    expect(uploadRes.body.data[0].url).toMatch(/^\/uploads\/.+\.webp$/);
    expect(uploadRes.body.data[0].thumbUrl).toMatch(/^\/uploads\/.+_thumb\.webp$/);

    const [img1, img2] = uploadRes.body.data;

    // Reorder
    const reorderRes = await request(app)
      .patch(`/api/v1/listings/${listingId}/images/order`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ imageIds: [img2.id, img1.id] });
    expect(reorderRes.status).toBe(200);
    expect(reorderRes.body.data[0].id).toBe(img2.id);
    expect(reorderRes.body.data[0].position).toBe(0);

    // Delete 1 image
    const delImgRes = await request(app)
      .delete(`/api/v1/listings/${listingId}/images/${img1.id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(delImgRes.status).toBe(200);

    // Approve, then mark RENTED
    await request(app)
      .post(`/api/v1/admin/listings/${listingId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);

    const rentedRes = await request(app)
      .post(`/api/v1/listings/${listingId}/status`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: 'RENTED' });
    expect(rentedRes.status).toBe(200);
    expect(rentedRes.body.status).toBe('RENTED');

    // Simulate expired listing and renew
    await prisma.listing.update({
      where: { id: listingId },
      data: { status: ListingStatus.ACTIVE, expiresAt: new Date(Date.now() - 10000) },
    });

    const onReadExpired = await request(app).get(`/api/v1/listings/${listingId}`);
    expect(onReadExpired.status).toBe(404);

    const renewRes = await request(app)
      .post(`/api/v1/listings/${listingId}/renew`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(renewRes.status).toBe(200);
    expect(renewRes.body.status).toBe('PENDING');
  });
});
