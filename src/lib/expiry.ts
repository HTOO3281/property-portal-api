import cron from 'node-cron';
import { prisma } from './prisma.js';
import { ListingStatus } from '../generated/prisma/enums.js';

export async function expireOverdueListings(ownerId?: string): Promise<number> {
  const result = await prisma.listing.updateMany({
    where: {
      status: ListingStatus.ACTIVE,
      expiresAt: { lt: new Date() },
      ...(ownerId ? { ownerId } : {}),
    },
    data: { status: ListingStatus.EXPIRED },
  });
  return result.count;
}

export function startExpiryCron() {
  // Run at the top of every hour
  return cron.schedule('0 * * * *', async () => {
    try {
      const count = await expireOverdueListings();
      if (count > 0) {
        console.log(`[cron] Marked ${count} expired listing(s) as EXPIRED`);
      }
    } catch (err) {
      console.error('[cron] Failed to expire listings:', err);
    }
  });
}
