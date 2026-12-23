import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

const app = createApp();

describe('Auth & Profile endpoints', () => {
  it('registers, logs in, fetches /auth/me, updates /me, and views public /users/:id', async () => {
    const regRes = await request(app).post('/api/v1/auth/register').send({
      email: 'TestUser@Example.com',
      password: 'password123',
      name: 'Ko Test',
      phone: '09791234567',
    });

    expect(regRes.status).toBe(201);
    expect(regRes.body.token).toBeTypeOf('string');
    expect(regRes.body.user.email).toBe('testuser@example.com');
    expect(regRes.body.user.passwordHash).toBeUndefined();

    // Duplicate email -> 409
    const dupRes = await request(app).post('/api/v1/auth/register').send({
      email: 'testuser@example.com',
      password: 'password123',
      name: 'Ko Test 2',
      phone: '09791234568',
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('CONFLICT');

    // Invalid phone -> 400
    const badPhoneRes = await request(app).post('/api/v1/auth/register').send({
      email: 'other@example.com',
      password: 'password123',
      name: 'Bad Phone',
      phone: '12345',
    });
    expect(badPhoneRes.status).toBe(400);
    expect(badPhoneRes.body.error.code).toBe('VALIDATION_ERROR');

    // Login
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'testuser@example.com',
      password: 'password123',
    });
    expect(loginRes.status).toBe(200);
    const token = loginRes.body.token as string;

    // Wrong password
    const badLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'testuser@example.com',
      password: 'wrongpassword',
    });
    expect(badLogin.status).toBe(401);

    // /auth/me
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.email).toBe('testuser@example.com');

    // Unauthenticated /auth/me
    const unauthMe = await request(app).get('/api/v1/auth/me');
    expect(unauthMe.status).toBe(401);

    // PATCH /me
    const patchMe = await request(app)
      .patch('/api/v1/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ viberPhone: '09791234567', messengerUsername: 'kotest.mm' });
    expect(patchMe.status).toBe(200);
    expect(patchMe.body.messengerUsername).toBe('kotest.mm');

    // Public profile
    const pubRes = await request(app).get(`/api/v1/users/${regRes.body.user.id}`);
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.name).toBe('Ko Test');
    expect(pubRes.body.activeListingCount).toBe(0);
    expect(pubRes.body.email).toBeUndefined();
  });
});
