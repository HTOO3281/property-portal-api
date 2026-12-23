import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { Role } from '../src/generated/prisma/enums.js';
import { hashPassword, signToken } from '../src/lib/auth.js';
import { prisma } from '../src/lib/prisma.js';

const app = createApp();

describe('Admin moderation, agent verification, reports & stats', () => {
  it('blocks non-admin users from /admin routes', async () => {
    const user = await prisma.user.create({
      data: {
        email: 'normal@example.com',
        passwordHash: await hashPassword('password123'),
        name: 'Normal User',
        phone: '09791234567',
      },
    });
    const token = signToken(user);

    const res = await request(app)
      .get('/api/v1/admin/stats')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
  });

  it('approves/rejects listings, approves agent verification, resolves reports, and returns stats', async () => {
    const user = await prisma.user.create({
      data: {
        email: 'agentreq@example.com',
        passwordHash: await hashPassword('password123'),
        name: 'Aspiring Agent',
        phone: '09791234567',
      },
    });
    const userToken = signToken(user);

    const admin = await prisma.user.create({
      data: {
        email: 'admin@portal.local',
        passwordHash: await hashPassword('admin12345'),
        name: 'Admin',
        phone: '09700000000',
        role: Role.ADMIN,
      },
    });
    const adminToken = signToken(admin);

    const bahan = await prisma.township.findUniqueOrThrow({ where: { slug: 'bahan' } });

    // Create listing
    const createRes = await request(app)
      .post('/api/v1/listings')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        townshipId: bahan.id,
        purpose: 'SALE',
        propertyType: 'CONDO',
        title: 'Condo for Moderation Test',
        description: 'Testing admin moderation approve and reject endpoints in detail.',
        priceMmk: 300000000,
        bedrooms: 2,
        bathrooms: 2,
        ownershipDoc: 'GRANT',
        address: 'Bahan Road',
      });
    const listingId = createRes.body.id as string;

    // Admin queue
    const queueRes = await request(app)
      .get('/api/v1/admin/listings?status=PENDING')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(queueRes.status).toBe(200);
    expect(queueRes.body.data).toHaveLength(1);

    // Reject
    const rejectRes = await request(app)
      .post(`/api/v1/admin/listings/${listingId}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Missing clear photos' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.status).toBe('REJECTED');
    expect(rejectRes.body.rejectionReason).toBe('Missing clear photos');

    // Approve
    const approveRes = await request(app)
      .post(`/api/v1/admin/listings/${listingId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.status).toBe('ACTIVE');
    expect(approveRes.body.expiresAt).toBeTruthy();

    // Agent verification request & approval
    const reqAgentRes = await request(app)
      .post('/api/v1/me/agent-verification')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ agencyName: 'Yangon Prime Realty' });
    expect(reqAgentRes.status).toBe(200);
    expect(reqAgentRes.body.agentVerification).toBe('PENDING');

    const agentQueue = await request(app)
      .get('/api/v1/admin/agent-requests')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(agentQueue.status).toBe(200);
    expect(agentQueue.body.data).toHaveLength(1);

    const approveAgent = await request(app)
      .post(`/api/v1/admin/agent-requests/${user.id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(approveAgent.status).toBe(200);
    expect(approveAgent.body.role).toBe('AGENT');
    expect(approveAgent.body.isVerifiedAgent).toBe(true);

    // Report & resolve
    const reportRes = await request(app)
      .post(`/api/v1/listings/${listingId}/report`)
      .send({ reason: 'WRONG_INFO', note: 'Price looks outdated' });
    expect(reportRes.status).toBe(201);

    const reportsList = await request(app)
      .get('/api/v1/admin/reports?resolved=false')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(reportsList.status).toBe(200);
    expect(reportsList.body.data).toHaveLength(1);

    const resolveRes = await request(app)
      .post(`/api/v1/admin/reports/${reportRes.body.id}/resolve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.resolved).toBe(true);

    // Stats
    const statsRes = await request(app)
      .get('/api/v1/admin/stats')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.users.total).toBe(2);
    expect(statsRes.body.users.agents).toBe(1);
    expect(statsRes.body.listings.active).toBe(1);
    expect(statsRes.body.reports.pending).toBe(0);
    expect(statsRes.body.reports.total).toBe(1);
  });
});
