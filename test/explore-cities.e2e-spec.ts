import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { GlobalExceptionFilter } from '../src/common/filters/http-exception.filter.js';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor.js';
import { HomeListingStatus } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const IDS = {
  dali: 'dddddddd-dddd-dddd-dddd-dddddddddd01',
  chengdu: 'dddddddd-dddd-dddd-dddd-dddddddddd02',
  xiamen: 'dddddddd-dddd-dddd-dddd-dddddddddd03',
};
const CITY = {
  dali: '532900',
  chengdu: '510100',
  xiamen: '350200',
};

describe('explore cities (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalInterceptors(new ResponseInterceptor(new Reflector()));
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);

    await prisma.homeListing.deleteMany({ where: { id: { in: Object.values(IDS) } } });
    await prisma.city.deleteMany({ where: { cityId: { in: Object.values(CITY) } } });

    let account = await prisma.account.findFirst({
      where: { phoneNumber: '13800008888' },
    });
    account ??= await prisma.account.create({
      data: {
        countryCode: '86',
        phoneNumber: '13800008888',
        status: 'ACTIVE',
        nickname: '城市列表房主',
      },
    });

    await prisma.city.create({
      data: {
        cityId: CITY.dali,
        description: '不赶景点·慢慢生活',
        featured: true,
      },
    });
    await prisma.city.create({
      data: {
        cityId: CITY.chengdu,
        description: '茶馆·烟火气',
        featured: false,
      },
    });

    const base = {
      accountId: account.id,
      latitude: '25.6065',
      longitude: '100.2679',
      addressLine: '测试地址',
      homeType: 'ENTIRE_PLACE' as const,
      bedroomCount: 2,
      bedCount: 2,
      guestCapacity: 4,
      checkInTime: '14:00',
      checkOutTime: '12:00',
      minNights: 1,
      maxNights: 30,
      cleaningNotes: '',
      amenities: [],
      prohibitions: [],
    };

    await prisma.homeListing.create({
      data: {
        ...base,
        id: IDS.dali,
        status: HomeListingStatus.ONLINE,
        name: '大理一号',
        cityId: CITY.dali,
        cityName: '大理',
      },
    });
    await prisma.homeListing.create({
      data: {
        ...base,
        id: IDS.chengdu,
        status: HomeListingStatus.ONLINE,
        name: '成都一号',
        cityId: CITY.chengdu,
        cityName: '成都',
        latitude: '30.5728',
        longitude: '104.0668',
      },
    });
    await prisma.homeListing.create({
      data: {
        ...base,
        id: IDS.xiamen,
        status: HomeListingStatus.UNDER_REVIEW,
        name: '厦门审核中',
        cityId: CITY.xiamen,
        cityName: '厦门',
        latitude: '24.4798',
        longitude: '118.0894',
      },
    });
  }, 30_000);

  afterAll(async () => {
    if (prisma) {
      await prisma.homeListing.deleteMany({ where: { id: { in: Object.values(IDS) } } });
      await prisma.city.deleteMany({ where: { cityId: { in: Object.values(CITY) } } });
    }
    await app?.close();
  });

  it('returns featured and remaining cities without a token', async () => {
    const response = await request(app.getHttpServer()).get('/customer/explore-cities');
    expect(response.status).toBe(200);
    expect(response.body.code).toBe(0);
    const data = response.body.data;
    expect(data.searchPlaceholder).toBe('搜索你想去的城市');
    expect(data.featured.visible).toBe(true);
    expect(data.featured.items.map((item: { cityId: string }) => item.cityId)).toContain(
      CITY.dali,
    );
    expect(data.cities.visible).toBe(true);
    expect(data.cities.items.map((item: { cityId: string }) => item.cityId)).toContain(
      CITY.chengdu,
    );
    expect(data.cities.items.map((item: { cityId: string }) => item.cityId)).not.toContain(
      CITY.dali,
    );
    expect(
      [...data.featured.items, ...data.cities.items].map(
        (item: { cityId: string }) => item.cityId,
      ),
    ).not.toContain(CITY.xiamen);
    const dali = data.featured.items.find(
      (item: { cityId: string }) => item.cityId === CITY.dali,
    );
    expect(dali).toMatchObject({
      cityId: CITY.dali,
      cityName: '大理',
      description: '不赶景点·慢慢生活',
    });
    expect(dali).not.toHaveProperty('listingCount');
    expect(dali).not.toHaveProperty('featured');
  });

  it('hides featured and matches by city name when searching', async () => {
    const response = await request(app.getHttpServer()).get(
      '/customer/explore-cities?name=成',
    );
    expect(response.status).toBe(200);
    const data = response.body.data;
    expect(data.featured.visible).toBe(false);
    expect(data.featured.items).toEqual([]);
    expect(data.cities.visible).toBe(true);
    expect(data.cities.items.map((item: { cityId: string }) => item.cityId)).toContain(
      CITY.chengdu,
    );
    expect(data.cities.items.map((item: { cityId: string }) => item.cityId)).not.toContain(
      CITY.dali,
    );
  });

  it('rejects a name longer than 40 characters', async () => {
    const response = await request(app.getHttpServer()).get(
      `/customer/explore-cities?name=${'x'.repeat(41)}`,
    );
    expect(response.status).toBe(400);
    expect(response.body.code).toBe(10400);
  });
});
