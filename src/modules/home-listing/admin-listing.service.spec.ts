import { describe, expect, it, vi } from 'vitest';
import { HomeListingStatus } from '../../generated/prisma/enums.js';
import { AdminListingService } from './admin-listing.service.js';

const listingId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1';

function service() {
  const prisma = {
    homeListing: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      findUnique: vi.fn(),
    },
  };
  const photoStorage = { signedReadUrl: vi.fn() };
  return {
    listings: new AdminListingService(prisma as never, photoStorage as never),
    prisma,
  };
}

describe('AdminListingService onlineAt', () => {
  it('writes onlineAt when approving', async () => {
    const { listings, prisma } = service();
    await listings.approve(listingId);
    expect(prisma.homeListing.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: listingId, status: HomeListingStatus.UNDER_REVIEW },
        data: expect.objectContaining({
          status: HomeListingStatus.ONLINE,
          onlineAt: expect.any(Date),
        }),
      }),
    );
  });

  it('writes onlineAt when relisting', async () => {
    const { listings, prisma } = service();
    await listings.relist(listingId);
    expect(prisma.homeListing.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: listingId, status: HomeListingStatus.UNLISTED },
        data: expect.objectContaining({
          status: HomeListingStatus.ONLINE,
          onlineAt: expect.any(Date),
        }),
      }),
    );
  });
});
