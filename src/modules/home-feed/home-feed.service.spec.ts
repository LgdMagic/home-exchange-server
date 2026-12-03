import { describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { CommonErrorCode } from '../../common/constants/error-code.js';
import { HOME_FEED_SAMPLE } from './home-feed.sample.js';
import { HomeFeedService } from './home-feed.service.js';
import { HomeFeedErrorCode } from './home-feed.error.js';

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);

function service(options?: { enabled?: boolean; cdn?: string }) {
  const prisma = {
    homeFeedConfig: {
      findUnique: vi.fn().mockResolvedValue(null),
      upsert: vi.fn().mockResolvedValue({ id: 'published' }),
    },
  };
  const storage = {
    enabled: options?.enabled ?? true,
    put: vi.fn().mockResolvedValue(undefined),
    publicUrl: vi.fn((key: string) => `https://img.example.com/${key}`),
    delete: vi.fn().mockResolvedValue(undefined),
  };
  const config = {
    get: vi.fn().mockReturnValue(options?.cdn ?? 'https://img.example.com'),
  } as unknown as ConfigService;
  return {
    homeFeed: new HomeFeedService(prisma as never, storage as never, config),
    storage,
    prisma,
  };
}

describe('HomeFeedService.uploadImage', () => {
  it('stores a jpeg on the public home-feed path', async () => {
    const { homeFeed, storage } = service();
    const result = await homeFeed.uploadImage(jpeg);
    expect(result.imageKey).toMatch(/^https:\/\/img\.example\.com\/home-feed\/.+\.jpg$/);
    expect(storage.put).toHaveBeenCalledOnce();
  });

  it('rejects a file that is not a jpeg or png', async () => {
    const { homeFeed } = service();
    await expect(homeFeed.uploadImage(Buffer.from('hello'))).rejects.toMatchObject({
      code: HomeFeedErrorCode.IMAGE_INVALID,
    });
  });

  it('fails closed when object storage is not configured', async () => {
    const { homeFeed } = service({ enabled: false });
    await expect(homeFeed.uploadImage(jpeg)).rejects.toMatchObject({
      code: CommonErrorCode.INTERNAL_ERROR,
      message: '对象存储未配置',
    });
  });
});

describe('HomeFeedService.publish', () => {
  it('does not write when the content is incomplete', async () => {
    const { homeFeed, prisma } = service();
    const body = structuredClone(HOME_FEED_SAMPLE);
    body.today.imageKey = '';
    await expect(homeFeed.publish('operator-1', body)).rejects.toMatchObject({
      code: HomeFeedErrorCode.INCOMPLETE,
    });
    expect(prisma.homeFeedConfig.upsert).not.toHaveBeenCalled();
  });
});
