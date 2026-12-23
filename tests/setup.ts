import { execSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { prisma } from '../src/lib/prisma.js';

beforeAll(async () => {
  execSync('npx prisma migrate deploy', {
    stdio: 'pipe',
    env: {
      ...process.env,
      DATABASE_URL: 'file:./test.db',
    },
  });

  const yangon = await prisma.city.upsert({
    where: { slug: 'yangon' },
    update: {},
    create: { name: 'Yangon', slug: 'yangon' },
  });
  const mandalay = await prisma.city.upsert({
    where: { slug: 'mandalay' },
    update: {},
    create: { name: 'Mandalay', slug: 'mandalay' },
  });

  await prisma.township.upsert({
    where: { slug: 'bahan' },
    update: {},
    create: { name: 'Bahan', slug: 'bahan', cityId: yangon.id },
  });
  await prisma.township.upsert({
    where: { slug: 'pabedan' },
    update: {},
    create: { name: 'Pabedan', slug: 'pabedan', cityId: yangon.id },
  });
  await prisma.township.upsert({
    where: { slug: 'chanayethazan' },
    update: {},
    create: { name: 'Chanayethazan', slug: 'chanayethazan', cityId: mandalay.id },
  });
});

beforeEach(async () => {
  await prisma.report.deleteMany();
  await prisma.listingImage.deleteMany();
  await prisma.listing.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
  await fs.rm(path.resolve(process.cwd(), 'uploads-test'), { recursive: true, force: true });
});
