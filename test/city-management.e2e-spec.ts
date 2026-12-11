import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test, type TestingModule } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { GlobalExceptionFilter } from '../src/common/filters/http-exception.filter.js';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor.js';
import { AdminMenu } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const CITY_ID = '440300';
const LISTING_ID = 'ffffffff-ffff-ffff-ffff-ffffffffff01';

describe('city management (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const password = 'city-e2e-password';
  const editor = 'e2e-city-editor';
  const viewer = 'e2e-city-viewer';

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
      data: { loginName: editor, passwordHash, menus: [AdminMenu.CITIES] },
    });
    await prisma.adminOperator.create({
      data: { loginName: viewer, passwordHash, menus: [AdminMenu.MEMBERS] },
    });

    await prisma.homeListing.deleteMany({ where: { id: LISTING_ID } });
    await prisma.city.deleteMany({ where: { cityId: CITY_ID } });
    let account = await prisma.account.findFirst();
    if (!account) {
      account = await prisma.account.create({
        data: { countryCode: '86', phoneNumber: '13800009999', status: 'ACTIVE' },
      });
    }
    await prisma.homeListing.create({
      data: {
        id: LISTING_ID,
        accountId: account.id,
        status: 'ONLINE',
        name: '测试房源',
        cityId: CITY_ID,
        cityName: '深圳',
        latitude: '22.5431',
        longitude: '114.0579',
        addressLine: '测试地址',
        homeType: 'ENTIRE_PLACE',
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
      },
    });
  }, 30_000);

  afterAll(async () => {
    if (prisma) {
      await prisma.homeListing.deleteMany({ where: { id: LISTING_ID } });
      await prisma.city.deleteMany({ where: { cityId: CITY_ID } });
      await prisma.adminOperator.deleteMany({ where: { loginName: { in: [editor, viewer] } } });
      await prisma.account.deleteMany({ where: { phoneNumber: '13800009999' } });
    }
    if (app) await app.close();
  });

  async function token(loginName: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/admin/auth/login')
      .send({ loginName, password });
    return response.body.data.accessToken as string;
  }

  it('lists cities aggregated from listings', async () => {
    const t = await token(editor);
    const res = await request(app.getHttpServer())
      .get('/admin/cities')
      .set('Authorization', `Bearer ${t}`);
    expect(res.status).toBe(200);
    expect(res.body.data.total).toBeGreaterThanOrEqual(1);
    const city = res.body.data.list.find((c: { cityId: string }) => c.cityId === CITY_ID);
    expect(city).toBeTruthy();
    expect(city.cityName).toBe('深圳');
    expect(city.listingCount).toBe(1);
    expect(city.featured).toBe(false);
  });

  it('saves cover, description and featured, then reads back', async () => {
    const t = await token(editor);
    const put = await request(app.getHttpServer())
      .put(`/admin/cities/${CITY_ID}`)
      .set('Authorization', `Bearer ${t}`)
      .send({ description: '好地方', featured: true });
    expect(put.status).toBe(200);
    expect(put.body.data.featured).toBe(true);
    expect(put.body.data.description).toBe('好地方');

    const get = await request(app.getHttpServer())
      .get(`/admin/cities/${CITY_ID}`)
      .set('Authorization', `Bearer ${t}`);
    expect(get.body.data.featured).toBe(true);
    expect(get.body.data.cityName).toBe('深圳');
  });

  it('lists listings under a city', async () => {
    const t = await token(editor);
    const res = await request(app.getHttpServer())
      .get(`/admin/cities/${CITY_ID}/listings`)
      .set('Authorization', `Bearer ${t}`);
    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(1);
    expect(res.body.data.list[0].name).toBe('测试房源');
  });

  it('rejects operator without CITIES', async () => {
    const t = await token(viewer);
    const res = await request(app.getHttpServer())
      .get('/admin/cities')
      .set('Authorization', `Bearer ${t}`);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe(24003);
  });

  it('rejects a malformed city id', async () => {
    const t = await token(editor);
    const res = await request(app.getHttpServer())
      .get('/admin/cities/abc')
      .set('Authorization', `Bearer ${t}`);
    expect(res.status).toBe(404);
    expect(res.body.code).toBe(24401);
  });

  it('rejects saving a city that has no listings', async () => {
    const t = await token(editor);
    const res = await request(app.getHttpServer())
      .put('/admin/cities/999999')
      .set('Authorization', `Bearer ${t}`)
      .send({ featured: true });
    expect(res.status).toBe(404);
    expect(res.body.code).toBe(24401);
  });
});
