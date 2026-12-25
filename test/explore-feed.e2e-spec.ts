import 'dotenv/config';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test, type TestingModule } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { GlobalExceptionFilter } from '../src/common/filters/http-exception.filter.js';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor.js';
import { AdminMenu, HomeListingStatus } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const IDS = {
  a: 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeee01',
  b: 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeee02',
  c: 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeee03',
  women: 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeee04',
};
const CDN = (process.env.COS_CDN_BASE_URL ?? 'https://cdn.example').replace(/\/$/, '');

describe('explore feed (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const password = 'explore-e2e-password';
  const editor = 'e2e-explore-editor';
  const viewer = 'e2e-explore-viewer';
  let accountId = '';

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

    const passwordHash = await bcrypt.hash(password, 4);
    await prisma.adminOperator.deleteMany({ where: { loginName: { in: [editor, viewer] } } });
    await prisma.adminOperator.create({
      data: { loginName: editor, passwordHash, menus: [AdminMenu.EXPLORE_FEED] },
    });
    await prisma.adminOperator.create({
      data: { loginName: viewer, passwordHash, menus: [AdminMenu.MEMBERS] },
    });

    await prisma.homeListing.deleteMany({ where: { id: { in: Object.values(IDS) } } });
    await prisma.exploreFeedConfig.deleteMany({ where: { id: 'published' } });
    await prisma.city.deleteMany({ where: { cityId: { in: ['110100', '310100'] } } });

    let account = await prisma.account.findFirst({
      where: { phoneNumber: '13800008888' },
    });
    account ??= await prisma.account.create({
      data: {
        countryCode: '86',
        phoneNumber: '13800008888',
        status: 'ACTIVE',
        nickname: '探索房主',
      },
    });
    accountId = account.id;

    await prisma.city.create({
      data: { cityId: '110100', description: '首都', featured: false },
    });

    const base = {
      accountId,
      latitude: '39.9042',
      longitude: '116.4074',
      addressLine: '测试地址',
      homeType: 'ENTIRE_PLACE' as const,
      bedroomCount: 2,
      bedCount: 2,
      guestCapacity: 4,
      checkInTime: '14:00',
      checkOutTime: '12:00',
      maxNights: 30,
      cleaningNotes: '',
      amenities: [],
      prohibitions: [],
    };

    await prisma.homeListing.create({
      data: {
        ...base,
        id: IDS.a,
        status: HomeListingStatus.ONLINE,
        name: '北京一号',
        cityId: '110100',
        cityName: '北京',
        minNights: 2,
        onlineAt: new Date('2026-12-01T00:00:00Z'),
      },
    });
    await prisma.homeListing.create({
      data: {
        ...base,
        id: IDS.b,
        status: HomeListingStatus.ONLINE,
        name: '上海一号',
        cityId: '310100',
        cityName: '上海',
        minNights: 3,
        latitude: '31.2304',
        longitude: '121.4737',
        onlineAt: new Date('2026-12-02T00:00:00Z'),
      },
    });
    await prisma.homeListing.create({
      data: {
        ...base,
        id: IDS.c,
        status: HomeListingStatus.UNDER_REVIEW,
        name: '未上线不进探索',
        cityId: '110100',
        cityName: '北京',
        minNights: 1,
      },
    });
    await prisma.homeListing.create({
      data: {
        ...base,
        id: IDS.women,
        status: HomeListingStatus.ONLINE,
        name: '女性安心房',
        cityId: '110100',
        cityName: '北京',
        minNights: 5,
        womenSafe: true,
        onlineAt: new Date('2026-12-10T00:00:00Z'),
      },
    });
  }, 30_000);

  afterAll(async () => {
    if (prisma) {
      await prisma.homeListing.deleteMany({ where: { id: { in: Object.values(IDS) } } });
      await prisma.exploreFeedConfig.deleteMany({ where: { id: 'published' } });
      await prisma.city.deleteMany({ where: { cityId: { in: ['110100', '310100'] } } });
      await prisma.adminOperator.deleteMany({ where: { loginName: { in: [editor, viewer] } } });
      await prisma.account.deleteMany({ where: { phoneNumber: '13800008888' } });
    }
    if (app) await app.close();
  });

  async function token(loginName: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/admin/auth/login')
      .send({ loginName, password });
    return response.body.data.accessToken as string;
  }

  it('allows anonymous read and hides unpublished modules', async () => {
    const res = await request(app.getHttpServer()).get('/customer/explore-feed');
    expect(res.status).toBe(200);
    expect(res.body.data.header.zh).toBe('探索');
    expect(res.body.data.livingInCity.visible).toBe(true);
    expect(res.body.data.livingInCity.item).toBeNull();
    expect(res.body.data.stories.visible).toBe(true);
    expect(res.body.data.stories.stiry).toBeNull();
    expect(res.body.data.stories.weekend).toBeNull();
    expect(res.body.data.weekend.visible).toBe(false);
    expect(res.body.data.discoverHomes.visible).toBe(false);
    expect(res.body.data.wantedCities.visible).toBe(true);
    expect(res.body.data.wantedCities.items[0].cityId).toBe('110100');
    expect(res.body.data.wantedCities.items[0].description).toBe('首都');
    expect(res.body.data.womenSafeHomes.visible).toBe(true);
    expect(res.body.data.womenSafeHomes.items[0].id).toBe(IDS.women);
    expect(res.body.data.womenSafeHomes.items[0].badge).toBe('女性推荐');
  });

  it('forbids operators without EXPLORE_FEED', async () => {
    const t = await token(viewer);
    const res = await request(app.getHttpServer())
      .get('/admin/explore-feed')
      .set('Authorization', `Bearer ${t}`);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe(24003);
  });

  it('returns an empty admin form before the first save', async () => {
    const t = await token(editor);
    const res = await request(app.getHttpServer())
      .get('/admin/explore-feed')
      .set('Authorization', `Bearer ${t}`);
    expect(res.status).toBe(200);
    expect(res.body.data.published).toBe(false);
    expect(res.body.data.homes).toEqual([]);
    expect(res.body.data.livingInCity).toBeNull();
    expect(res.body.data.stiry).toBeNull();
    expect(res.body.data.weekend).toBeNull();
  });

  it('saves a partial living in city story and exposes it publicly', async () => {
    const t = await token(editor);
    const partial = {
      imageKey: '',
      title: '大里',
      cityName: '',
      quote: '大',
    };
    const put = await request(app.getHttpServer())
      .put('/admin/explore-feed')
      .set('Authorization', `Bearer ${t}`)
      .send({
        listingIds: [],
        livingInCity: partial,
        stiry: { imageKey: '', title: '', memberName: '', cityName: '', quote: '' },
        weekend: {
          text1: '',
          text2: '',
          departureCityId: '',
          arrivalCityId: '',
          livingDays: null,
        },
      });
    expect(put.status).toBe(200);
    expect(put.body.data.livingInCity).toEqual(partial);

    const publicRes = await request(app.getHttpServer()).get('/customer/explore-feed');
    expect(publicRes.body.data.livingInCity.item).toEqual(partial);
  });

  it('saves living in city without homes then exposes it publicly', async () => {
    const t = await token(editor);
    const livingInCity = {
      imageKey: `${CDN}/explore-feed/living.jpg`,
      title: '慢下来',
      cityName: '大理',
      quote: '像当地人一样过一天。',
    };
    const put = await request(app.getHttpServer())
      .put('/admin/explore-feed')
      .set('Authorization', `Bearer ${t}`)
      .send({
        listingIds: [],
        livingInCity,
        stiry: { imageKey: '', title: '', memberName: '', cityName: '', quote: '' },
        weekend: {
          text1: '',
          text2: '',
          departureCityId: '',
          arrivalCityId: '',
          livingDays: null,
        },
      });
    expect(put.status).toBe(200);
    expect(put.body.data.published).toBe(true);
    expect(put.body.data.livingInCity).toEqual(livingInCity);
    expect(put.body.data.homes).toEqual([]);

    const publicRes = await request(app.getHttpServer()).get('/customer/explore-feed');
    expect(publicRes.body.data.livingInCity.item).toEqual(livingInCity);
    expect(publicRes.body.data.discoverHomes.visible).toBe(false);
  });

  it('saves config then exposes weekend and discover homes publicly', async () => {
    const t = await token(editor);
    const put = await request(app.getHttpServer())
      .put('/admin/explore-feed')
      .set('Authorization', `Bearer ${t}`)
      .send({
        listingIds: [IDS.a, IDS.b],
        livingInCity: { imageKey: '', title: '', cityName: '', quote: '' },
        stiry: { imageKey: '', title: '', memberName: '', cityName: '', quote: '' },
        weekend: {
          text1: '去别人的城市过一个周末',
          text2: '另一段文案',
          departureCityId: '110100',
          arrivalCityId: '310100',
          livingDays: 2,
        },
      });
    expect(put.status).toBe(200);
    expect(put.body.data.published).toBe(true);
    expect(put.body.data.homes.map((h: { listingId: string }) => h.listingId)).toEqual([
      IDS.a,
      IDS.b,
    ]);
    expect(put.body.data.weekend.livingDays).toBe(2);

    const publicRes = await request(app.getHttpServer()).get('/customer/explore-feed');
    expect(publicRes.body.data.weekend.visible).toBe(true);
    expect(publicRes.body.data.weekend.text1).toBe('去别人的城市过一个周末');
    expect(publicRes.body.data.weekend.arrivalCity.cityName).toBe('上海');
    expect(publicRes.body.data.weekend.livingDays).toBe(2);
    expect(publicRes.body.data.stories.weekend.livingDays).toBe(2);
    expect(publicRes.body.data.discoverHomes.visible).toBe(true);
    expect(publicRes.body.data.discoverHomes.items).toHaveLength(2);
    expect(publicRes.body.data.discoverHomes.items[0].hostNickname).toBe('探索房主');
  });

  it('rejects saving the same weekend cities', async () => {
    const t = await token(editor);
    const res = await request(app.getHttpServer())
      .put('/admin/explore-feed')
      .set('Authorization', `Bearer ${t}`)
      .send({
        listingIds: [IDS.a, IDS.b],
        livingInCity: { imageKey: '', title: '', cityName: '', quote: '' },
        stiry: { imageKey: '', title: '', memberName: '', cityName: '', quote: '' },
        weekend: {
          text1: '去别人的城市过一个周末',
          text2: '另一段文案',
          departureCityId: '110100',
          arrivalCityId: '110100',
          livingDays: 2,
        },
      });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe(24503);
  });

  it('drops unlisted homes from discover and hides the module when both are gone', async () => {
    await prisma.homeListing.update({
      where: { id: IDS.b },
      data: { status: HomeListingStatus.UNLISTED },
    });
    const one = await request(app.getHttpServer()).get('/customer/explore-feed');
    expect(one.body.data.discoverHomes.items).toHaveLength(1);
    expect(one.body.data.discoverHomes.items[0].id).toBe(IDS.a);

    await prisma.homeListing.update({
      where: { id: IDS.a },
      data: { status: HomeListingStatus.UNLISTED },
    });
    const none = await request(app.getHttpServer()).get('/customer/explore-feed');
    expect(none.body.data.discoverHomes.visible).toBe(false);
    expect(none.body.data.weekend.visible).toBe(true);
  });

  it('lists only ONLINE listings and cities that have listings', async () => {
    const t = await token(editor);
    const listings = await request(app.getHttpServer())
      .get('/admin/explore-feed/listings')
      .set('Authorization', `Bearer ${t}`);
    expect(listings.status).toBe(200);
    const ids = listings.body.data.list.map((row: { id: string }) => row.id);
    expect(ids).toContain(IDS.women);
    expect(ids).not.toContain(IDS.c);

    const cities = await request(app.getHttpServer())
      .get('/admin/explore-feed/cities')
      .set('Authorization', `Bearer ${t}`);
    expect(cities.status).toBe(200);
    const cityIds = cities.body.data.list.map((row: { cityId: string }) => row.cityId);
    expect(cityIds).toEqual(expect.arrayContaining(['110100', '310100']));
  });
});
