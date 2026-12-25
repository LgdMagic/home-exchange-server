import { describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { CommonErrorCode } from '../../common/constants/error-code.js';
import { HomeListingStatus } from '../../generated/prisma/enums.js';
import { ExploreFeedErrorCode } from './explore-feed.error.js';
import { ExploreFeedService } from './explore-feed.service.js';

const listingA = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1';
const listingB = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2';
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
const CDN = 'https://img.example.com';
const livingInCity = {
  imageKey: `${CDN}/explore-feed/living.jpg`,
  title: '慢下来',
  cityName: '大理',
  quote: '像当地人一样过一天。',
};
const stiry = {
  imageKey: `${CDN}/explore-feed/stiry.jpg`,
  title: '在别人的城市住下来',
  memberName: 'Luna',
  cityName: '京都',
  quote: '原来旅行和生活是不一样的。',
};
const weekend = {
  text1: '去别人的城市过一个周末',
  text2: '另一段',
  departureCityId: '440300',
  arrivalCityId: '441500',
  livingDays: 2,
};
const emptyLiving = { imageKey: '', title: '', cityName: '', quote: '' };
const emptyStory = { imageKey: '', title: '', memberName: '', cityName: '', quote: '' };
const emptyWeekend = {
  text1: '',
  text2: '',
  departureCityId: '',
  arrivalCityId: '',
  livingDays: null,
};

function service(options?: { enabled?: boolean; cdn?: string }) {
  const prisma = {
    exploreFeedConfig: {
      findUnique: vi.fn().mockResolvedValue(null),
      upsert: vi.fn().mockResolvedValue({}),
    },
    homeListing: {
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
    },
    $queryRaw: vi.fn().mockResolvedValue([]),
  };
  const photoStorage = {
    signedReadUrl: vi.fn((key: string) => `https://signed.example/${key}`),
  };
  const objectStorage = {
    enabled: options?.enabled ?? true,
    put: vi.fn().mockResolvedValue(undefined),
    publicUrl: vi.fn((key: string) => `${options?.cdn ?? CDN}/${key}`),
    delete: vi.fn().mockResolvedValue(undefined),
  };
  const config = {
    get: vi.fn().mockReturnValue(options?.cdn ?? CDN),
  } as unknown as ConfigService;
  return {
    feed: new ExploreFeedService(
      prisma as never,
      photoStorage as never,
      objectStorage as never,
      config,
    ),
    prisma,
    photoStorage,
    objectStorage,
  };
}

describe('ExploreFeedService.getPublished', () => {
  it('hides wanted cities, women-safe, weekend and discover when empty and unpublished', async () => {
    const { feed } = service();
    const view = await feed.getPublished();
    expect(view.header.zh).toBe('探索');
    expect(view.wantedCities.visible).toBe(false);
    expect(view.livingInCity.visible).toBe(true);
    expect(view.livingInCity.item).toBeNull();
    expect(view.stories.visible).toBe(true);
    expect(view.stories.en).toBe('Stiry');
    expect(view.stories.stiry).toBeNull();
    expect(view.stories.weekend).toBeNull();
    expect(view.weekend.visible).toBe(false);
    expect(view.womenSafeHomes.visible).toBe(false);
    expect(view.discoverHomes.visible).toBe(false);
  });

  it('lists wanted cities from ONLINE aggregation', async () => {
    const { feed, prisma } = service();
    prisma.$queryRaw.mockResolvedValue([
      { cityId: '110100', cityName: '北京', coverImageKey: null, description: null },
    ]);
    const view = await feed.getPublished();
    expect(view.wantedCities.visible).toBe(true);
    expect(view.wantedCities.items[0]?.cityName).toBe('北京');
  });

  it('shows women-safe homes with fixed labels', async () => {
    const { feed, prisma } = service();
    prisma.homeListing.findMany.mockResolvedValueOnce([
      {
        id: listingA,
        name: '安心小屋',
        cityName: '杭州',
        photos: [{ storageKey: 'home-listings/a/p' }],
      },
    ]);
    const view = await feed.getPublished();
    expect(view.womenSafeHomes.visible).toBe(true);
    expect(view.womenSafeHomes.items[0]).toMatchObject({
      hostLabel: '女性房主',
      homeTypeLabel: '整套',
      badge: '女性推荐',
      coverUrl: 'https://signed.example/home-listings/a/p',
    });
  });

  it('returns the saved living-in-city story', async () => {
    const { feed, prisma } = service();
    prisma.exploreFeedConfig.findUnique.mockResolvedValue({
      content: { listingIds: [], livingInCity, stiry: null, weekend: null },
    });
    const view = await feed.getPublished();
    expect(view.livingInCity.item).toEqual(livingInCity);
    expect(view.stories.stiry).toBeNull();
    expect(view.discoverHomes.visible).toBe(false);
  });

  it('hides unlisted selected homes and uses operator living days', async () => {
    const { feed, prisma } = service();
    prisma.exploreFeedConfig.findUnique.mockResolvedValue({
      content: {
        listingIds: [listingA, listingB],
        livingInCity: null,
        stiry,
        weekend,
      },
    });
    prisma.homeListing.findMany.mockResolvedValueOnce([]);
    prisma.homeListing.findMany.mockResolvedValueOnce([
      {
        id: listingA,
        name: '仍上线',
        cityName: '深圳',
        placeName: null,
        account: { nickname: 'Luna' },
        photos: [],
      },
    ]);
    prisma.$queryRaw.mockResolvedValue([
      { cityId: '440300', cityName: '深圳' },
      { cityId: '441500', cityName: '汕尾' },
    ]);
    const view = await feed.getPublished();
    expect(view.weekend.visible).toBe(true);
    expect(view.weekend.livingDays).toBe(2);
    expect(view.stories.weekend?.livingDays).toBe(2);
    expect(view.stories.stiry).toEqual(stiry);
    expect(view.discoverHomes.visible).toBe(true);
    expect(view.discoverHomes.items).toHaveLength(1);
    expect(view.discoverHomes.items[0]?.hostNickname).toBe('Luna');
  });
});

describe('ExploreFeedService.publish', () => {
  it('saves living in city without homes or weekend', async () => {
    const { feed, prisma } = service();
    prisma.exploreFeedConfig.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        content: { listingIds: [], livingInCity, stiry: null, weekend: null },
      });
    const result = await feed.publish('op-1', {
      listingIds: [],
      livingInCity,
      stiry: emptyStory,
      weekend: emptyWeekend,
    });
    expect(prisma.exploreFeedConfig.upsert).toHaveBeenCalledOnce();
    expect(result.published).toBe(true);
    expect(result.livingInCity).toEqual(livingInCity);
    expect(result.homes).toEqual([]);
    expect(result.weekend).toBeNull();
  });

  it('saves a single online listing', async () => {
    const { feed, prisma } = service();
    prisma.homeListing.findMany
      .mockResolvedValueOnce([{ id: listingA }])
      .mockResolvedValueOnce([
        { id: listingA, name: 'A', cityName: '深圳', status: HomeListingStatus.ONLINE },
      ]);
    prisma.exploreFeedConfig.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        content: { listingIds: [listingA], livingInCity: null, stiry: null, weekend: null },
      });
    const result = await feed.publish('op-1', {
      listingIds: [listingA],
      livingInCity: emptyLiving,
      stiry: emptyStory,
      weekend: emptyWeekend,
    });
    expect(result.homes).toHaveLength(1);
    expect(result.homes[0]?.listingId).toBe(listingA);
  });

  it('rejects when selected listings are not currently online', async () => {
    const { feed, prisma } = service();
    prisma.homeListing.findMany.mockResolvedValue([{ id: listingA }]);
    await expect(
      feed.publish('op-1', {
        listingIds: [listingA, listingB],
        livingInCity: emptyLiving,
        stiry: emptyStory,
        weekend: emptyWeekend,
      }),
    ).rejects.toMatchObject({ code: ExploreFeedErrorCode.LISTINGS_INVALID });
  });

  it('rejects empty weekend copy when weekend is filled', async () => {
    const { feed } = service();
    await expect(
      feed.publish('op-1', {
        listingIds: [],
        livingInCity: emptyLiving,
        stiry: emptyStory,
        weekend: { ...weekend, text1: '   ' },
      }),
    ).rejects.toMatchObject({ code: ExploreFeedErrorCode.WEEKEND_COPY_INVALID });
  });

  it('rejects weekend without living days', async () => {
    const { feed } = service();
    await expect(
      feed.publish('op-1', {
        listingIds: [],
        livingInCity: emptyLiving,
        stiry: emptyStory,
        weekend: { ...weekend, livingDays: null },
      }),
    ).rejects.toMatchObject({
      code: ExploreFeedErrorCode.WEEKEND_COPY_INVALID,
      message: '请填写 Living Days',
    });
  });

  it('rejects the same departure and arrival city', async () => {
    const { feed } = service();
    await expect(
      feed.publish('op-1', {
        listingIds: [],
        livingInCity: emptyLiving,
        stiry: emptyStory,
        weekend: { ...weekend, arrivalCityId: '440300' },
      }),
    ).rejects.toMatchObject({
      code: ExploreFeedErrorCode.WEEKEND_CITY_INVALID,
      message: '两个城市不能相同',
    });
  });

  it('saves a partial living-in-city story without cover or member', async () => {
    const { feed, prisma } = service();
    const partial = {
      imageKey: '',
      title: '大里',
      cityName: '',
      quote: '大',
    };
    prisma.exploreFeedConfig.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        content: { listingIds: [], livingInCity: partial, stiry: null, weekend: null },
      });
    const result = await feed.publish('op-1', {
      listingIds: [],
      livingInCity: partial,
      stiry: emptyStory,
      weekend: emptyWeekend,
    });
    expect(result.livingInCity).toEqual(partial);
  });

  it('drops memberName from living in city', async () => {
    const { feed, prisma } = service();
    prisma.exploreFeedConfig.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        content: {
          listingIds: [],
          livingInCity: { imageKey: '', title: '大里', cityName: '大理', quote: '大' },
          stiry: null,
          weekend: null,
        },
      });
    await feed.publish('op-1', {
      listingIds: [],
      livingInCity: { imageKey: '', title: '大里', memberName: '阿宁', cityName: '大理', quote: '大' },
      stiry: emptyStory,
      weekend: emptyWeekend,
    });
    expect(prisma.exploreFeedConfig.upsert.mock.calls[0]?.[0].create.content.livingInCity).toEqual({
      imageKey: '',
      title: '大里',
      cityName: '大理',
      quote: '大',
    });
  });

  it('rejects a living-in-city cover that is not this environment', async () => {
    const { feed } = service();
    await expect(
      feed.publish('op-1', {
        listingIds: [],
        livingInCity: { imageKey: 'https://other.example/a.jpg', title: '大里', cityName: '', quote: '大' },
        stiry: emptyStory,
        weekend: emptyWeekend,
      }),
    ).rejects.toMatchObject({ code: ExploreFeedErrorCode.LIVING_IN_CITY_INVALID });
  });

  it('rejects an empty payload', async () => {
    const { feed } = service();
    await expect(
      feed.publish('op-1', {
        listingIds: [],
        livingInCity: emptyLiving,
        stiry: emptyStory,
        weekend: emptyWeekend,
      }),
    ).rejects.toMatchObject({
      code: CommonErrorCode.VALIDATION_ERROR,
      message: '请至少填写一个模块',
    });
  });

  it('rejects malformed json with 10400', async () => {
    const { feed } = service();
    await expect(feed.publish('op-1', null)).rejects.toMatchObject({
      code: CommonErrorCode.VALIDATION_ERROR,
    });
  });

  it('upserts and returns the admin view', async () => {
    const { feed, prisma } = service();
    prisma.homeListing.findMany
      .mockResolvedValueOnce([{ id: listingA }, { id: listingB }])
      .mockResolvedValueOnce([
        { id: listingA, name: 'A', cityName: '深圳', status: HomeListingStatus.ONLINE },
        { id: listingB, name: 'B', cityName: '汕尾', status: HomeListingStatus.ONLINE },
      ]);
    prisma.$queryRaw
      .mockResolvedValueOnce([{ cityId: '440300' }, { cityId: '441500' }])
      .mockResolvedValueOnce([
        { cityId: '440300', cityName: '深圳' },
        { cityId: '441500', cityName: '汕尾' },
      ]);
    prisma.exploreFeedConfig.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        content: {
          listingIds: [listingA, listingB],
          livingInCity: null,
          stiry: null,
          weekend,
        },
      });
    const result = await feed.publish('op-1', {
      listingIds: [listingA, listingB],
      livingInCity: emptyLiving,
      stiry: emptyStory,
      weekend,
    });
    expect(prisma.exploreFeedConfig.upsert).toHaveBeenCalledOnce();
    expect(result.published).toBe(true);
    expect(result.homes).toHaveLength(2);
    expect(result.weekend?.departureCityName).toBe('深圳');
    expect(result.weekend?.livingDays).toBe(2);
  });
});

describe('ExploreFeedService.uploadImage', () => {
  it('stores a jpeg on the public explore-feed path', async () => {
    const { feed, objectStorage } = service();
    const result = await feed.uploadImage(jpeg);
    expect(result.imageKey).toMatch(/^https:\/\/img\.example\.com\/explore-feed\/.+\.jpg$/);
    expect(objectStorage.put).toHaveBeenCalledOnce();
  });

  it('rejects a file that is not a jpeg or png', async () => {
    const { feed } = service();
    await expect(feed.uploadImage(Buffer.from('hello'))).rejects.toMatchObject({
      code: ExploreFeedErrorCode.IMAGE_INVALID,
    });
  });

  it('fails closed when object storage is not configured', async () => {
    const { feed } = service({ enabled: false });
    await expect(feed.uploadImage(jpeg)).rejects.toMatchObject({
      code: CommonErrorCode.INTERNAL_ERROR,
      message: '对象存储未配置',
    });
  });
});
