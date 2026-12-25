import { describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { CommonErrorCode } from '../../common/constants/error-code.js';
import { CityService } from './city.service.js';
import { CityErrorCode } from './city.error.js';

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);

function service(options?: { enabled?: boolean; cdn?: string }) {
  const prisma = {
    city: {
      findUnique: vi.fn().mockResolvedValue(null),
      upsert: vi.fn().mockResolvedValue({}),
    },
    homeListing: {
      findFirst: vi.fn().mockResolvedValue({ id: 'listing-1' }),
      count: vi.fn().mockResolvedValue(0),
      findMany: vi.fn().mockResolvedValue([]),
    },
    $queryRaw: vi.fn().mockResolvedValue([]),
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
    city: new CityService(prisma as never, storage as never, config),
    prisma,
    storage,
  };
}

describe('CityService.uploadCover', () => {
  it('stores a jpeg on the public cities path', async () => {
    const { city, storage } = service();
    const result = await city.uploadCover(jpeg);
    expect(result.imageKey).toMatch(/^https:\/\/img\.example\.com\/cities\/.+\.jpg$/);
    expect(storage.put).toHaveBeenCalledOnce();
  });

  it('rejects a file that is not a jpeg or png', async () => {
    const { city } = service();
    await expect(city.uploadCover(Buffer.from('hello'))).rejects.toMatchObject({
      code: CityErrorCode.COVER_IMAGE_INVALID,
    });
  });

  it('fails closed when object storage is not configured', async () => {
    const { city } = service({ enabled: false });
    await expect(city.uploadCover(jpeg)).rejects.toMatchObject({
      code: CommonErrorCode.INTERNAL_ERROR,
      message: '对象存储未配置',
    });
  });
});

describe('CityService.getCity', () => {
  it('404 when no listing has the city id', async () => {
    const { city, prisma } = service();
    prisma.$queryRaw.mockResolvedValue([]);
    await expect(city.getCity('440300')).rejects.toMatchObject({
      code: CityErrorCode.CITY_NOT_FOUND,
    });
  });

  it('404 for a malformed city id', async () => {
    const { city } = service();
    await expect(city.getCity('abc')).rejects.toMatchObject({
      code: CityErrorCode.CITY_NOT_FOUND,
    });
  });

  it('returns the aggregated city', async () => {
    const { city, prisma } = service();
    prisma.$queryRaw.mockResolvedValue([{ cityName: '深圳', listingCount: 3 }]);
    const result = await city.getCity('440300');
    expect(result).toMatchObject({
      cityId: '440300',
      cityName: '深圳',
      listingCount: 3,
      featured: false,
    });
  });
});

describe('CityService.listCities', () => {
  it('aggregates listings and joins city config', async () => {
    const { city, prisma } = service();
    prisma.$queryRaw
      .mockResolvedValueOnce([
        {
          cityId: '440300',
          cityName: '深圳',
          listingCount: 3,
          coverImageKey: null,
          description: null,
          featured: false,
        },
      ])
      .mockResolvedValueOnce([{ total: 1 }]);
    const result = await city.listCities({ page: 1, pageSize: 20 });
    expect(result.total).toBe(1);
    expect(result.list[0]).toMatchObject({ cityId: '440300', cityName: '深圳' });
  });
});

describe('CityService.saveCity', () => {
  it('upserts and deletes the replaced cover', async () => {
    const { city, prisma, storage } = service();
    prisma.$queryRaw.mockResolvedValue([{ cityName: '深圳', listingCount: 3 }]);
    prisma.city.findUnique.mockResolvedValue({
      coverImageKey: 'https://img.example.com/cities/old.jpg',
    });
    await city.saveCity('op-1', '440300', {
      coverImageKey: 'https://img.example.com/cities/new.jpg',
      description: '好地方',
      featured: true,
    } as never);
    expect(prisma.city.upsert).toHaveBeenCalledOnce();
    expect(storage.delete).toHaveBeenCalledWith('cities/old.jpg');
  });

  it('404 when no listing has the city id', async () => {
    const { city, prisma } = service();
    prisma.homeListing.findFirst.mockResolvedValue(null);
    await expect(
      city.saveCity('op-1', '440300', { featured: false } as never),
    ).rejects.toMatchObject({ code: CityErrorCode.CITY_NOT_FOUND });
  });

  it('rejects an invalid cover key', async () => {
    const { city } = service();
    await expect(
      city.saveCity('op-1', '440300', {
        coverImageKey: 'https://evil.example.com/x.jpg',
        featured: false,
      } as never),
    ).rejects.toMatchObject({ code: CityErrorCode.COVER_IMAGE_KEY_INVALID });
  });
});

describe('CityService.listCityListings', () => {
  it('404 when the city has no listings', async () => {
    const { city, prisma } = service();
    prisma.$queryRaw.mockResolvedValue([]);
    await expect(
      city.listCityListings('440300', { page: 1, pageSize: 20 }),
    ).rejects.toMatchObject({ code: CityErrorCode.CITY_NOT_FOUND });
  });
});

function exploreRow(partial: {
  cityId: string;
  cityName: string;
  listingCount?: number;
  coverImageKey?: string | null;
  description?: string | null;
  featured?: boolean;
}) {
  return {
    listingCount: 1,
    coverImageKey: null,
    description: null,
    featured: false,
    ...partial,
  };
}

describe('CityService.listExploreCities', () => {
  it('splits featured from the rest and strips listingCount/featured', async () => {
    const { city, prisma } = service();
    prisma.$queryRaw.mockResolvedValue([
      exploreRow({
        cityId: '532900',
        cityName: '大理',
        listingCount: 5,
        coverImageKey: 'https://cdn.example/cities/dali.jpg',
        description: '不赶景点·慢慢生活',
        featured: true,
      }),
      exploreRow({
        cityId: '510100',
        cityName: '成都',
        listingCount: 3,
        description: '茶馆·烟火气',
      }),
    ]);
    const result = await city.listExploreCities();
    expect(result.searchPlaceholder).toBe('搜索你想去的城市');
    expect(result.featured.visible).toBe(true);
    expect(result.featured.title).toBe('精选城市');
    expect(result.featured.lead).toBe('去别人的城市，生活一段时间');
    expect(result.featured.en).toBe('A city living in');
    expect(result.featured.season).toBe('这个季节去哪里生活？');
    expect(result.featured.find).toBe('Find YOUR City');
    expect(result.featured.items).toEqual([
      {
        cityId: '532900',
        cityName: '大理',
        coverImageKey: 'https://cdn.example/cities/dali.jpg',
        description: '不赶景点·慢慢生活',
      },
    ]);
    expect(result.cities.visible).toBe(true);
    expect(result.cities.title).toBe('每一座城市，都有自己的生活方式');
    expect(result.cities.more).toBe('下滑查看更多城市');
    expect(result.cities.items).toEqual([
      {
        cityId: '510100',
        cityName: '成都',
        coverImageKey: null,
        description: '茶馆·烟火气',
      },
    ]);
    expect(JSON.stringify(result)).not.toContain('listingCount');
    expect(result.featured.items[0]).not.toHaveProperty('featured');
    expect(result.cities.items[0]).not.toHaveProperty('featured');
    const sql = String(prisma.$queryRaw.mock.calls[0]?.[0]?.join?.(' ') ?? '');
    expect(sql).toContain('ONLINE');
    expect(sql).toContain('MAX(l.city_name) ASC');
    expect(sql).not.toContain('ILIKE');
  });

  it('hides featured when no featured city has online listings', async () => {
    const { city, prisma } = service();
    prisma.$queryRaw.mockResolvedValue([
      exploreRow({ cityId: '510100', cityName: '成都', featured: false }),
    ]);
    const result = await city.listExploreCities();
    expect(result.featured.visible).toBe(false);
    expect(result.featured.items).toEqual([]);
    expect(result.cities.visible).toBe(true);
    expect(result.cities.items).toHaveLength(1);
  });

  it('keeps the list title when every online city is featured', async () => {
    const { city, prisma } = service();
    prisma.$queryRaw.mockResolvedValue([
      exploreRow({ cityId: '532900', cityName: '大理', featured: true }),
      exploreRow({ cityId: '330100', cityName: '杭州', featured: true }),
    ]);
    const result = await city.listExploreCities();
    expect(result.featured.visible).toBe(true);
    expect(result.featured.items).toHaveLength(2);
    expect(result.cities.visible).toBe(true);
    expect(result.cities.items).toEqual([]);
  });

  it('hides both sections when there are no online cities', async () => {
    const { city, prisma } = service();
    prisma.$queryRaw.mockResolvedValue([]);
    const result = await city.listExploreCities();
    expect(result.featured.visible).toBe(false);
    expect(result.cities.visible).toBe(false);
    expect(result.featured.items).toEqual([]);
    expect(result.cities.items).toEqual([]);
  });

  it('hides featured while searching and puts matches including featured cities in cities', async () => {
    const { city, prisma } = service();
    prisma.$queryRaw.mockResolvedValue([
      exploreRow({ cityId: '532900', cityName: '大理', featured: true }),
    ]);
    const result = await city.listExploreCities('大');
    expect(result.featured.visible).toBe(false);
    expect(result.featured.items).toEqual([]);
    expect(result.cities.visible).toBe(true);
    expect(result.cities.items).toEqual([
      {
        cityId: '532900',
        cityName: '大理',
        coverImageKey: null,
        description: null,
      },
    ]);
    const sql = String(prisma.$queryRaw.mock.calls[0]?.[0]?.join?.(' ') ?? '');
    expect(sql).toContain('l.city_name ILIKE');
    expect(sql).not.toContain('description ILIKE');
    expect(prisma.$queryRaw.mock.calls[0]?.[1]).toBe('%大%');
  });

  it('treats a blank name as not searching', async () => {
    const { city, prisma } = service();
    prisma.$queryRaw.mockResolvedValue([
      exploreRow({ cityId: '532900', cityName: '大理', featured: true }),
    ]);
    const result = await city.listExploreCities('   ');
    expect(result.featured.visible).toBe(true);
    const sql = String(prisma.$queryRaw.mock.calls[0]?.[0]?.join?.(' ') ?? '');
    expect(sql).not.toContain('ILIKE');
  });

  it('escapes % and _ so they are not LIKE wildcards', async () => {
    const { city, prisma } = service();
    prisma.$queryRaw.mockResolvedValue([]);
    await city.listExploreCities('%_\\');
    expect(prisma.$queryRaw.mock.calls[0]?.[1]).toBe('%\\%\\_\\\\%');
  });

  it('returns empty search results without featured', async () => {
    const { city, prisma } = service();
    prisma.$queryRaw.mockResolvedValue([]);
    const result = await city.listExploreCities('北极');
    expect(result.featured.visible).toBe(false);
    expect(result.cities.visible).toBe(false);
    expect(result.cities.items).toEqual([]);
  });

  it('rejects names longer than 40 characters', async () => {
    const { city } = service();
    await expect(city.listExploreCities('x'.repeat(41))).rejects.toMatchObject({
      code: CommonErrorCode.VALIDATION_ERROR,
    });
  });
});
