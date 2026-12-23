import { Router } from 'express';
import { prisma } from '../lib/prisma.js';

export const citiesRouter = Router();

citiesRouter.get('/', async (_req, res) => {
  const cities = await prisma.city.findMany({
    orderBy: { id: 'asc' },
    include: {
      townships: {
        orderBy: { name: 'asc' },
      },
    },
  });

  res.json({ data: cities });
});
