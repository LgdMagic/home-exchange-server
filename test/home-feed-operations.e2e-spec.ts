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
import { HOME_FEED_SAMPLE } from '../src/modules/home-feed/home-feed.sample.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TINY_JPEG } from './support/id-card-photo.js';

describe('home feed operations (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const password = 'feed-e2e-password';
  const editor = 'e2e-feed-editor';
  const viewer = 'e2e-feed-viewer';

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
    await prisma.homeFeedConfig.deleteMany();
    const passwordHash = await bcrypt.hash(password, 4);
    await prisma.adminOperator.deleteMany({ where: { loginName: { in: [editor, viewer] } } });
    await prisma.adminOperator.create({
      data: { loginName: editor, passwordHash, menus: [AdminMenu.HOME_FEED] },
    });
    await prisma.adminOperator.create({
      data: { loginName: viewer, passwordHash, menus: [AdminMenu.MEMBERS] },
    });
  }, 30_000);

  afterAll(async () => {
    if (prisma) {
      await prisma.homeFeedConfig.deleteMany();
      await prisma.adminOperator.deleteMany({ where: { loginName: { in: [editor, viewer] } } });
    }
    if (app) await app.close();
  });

  async function token(loginName: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/admin/auth/login')
      .send({ loginName, password });
    return response.body.data.accessToken as string;
  }

  it('shows the sample until an operator with HOME_FEED replaces it', async () => {
    const editorToken = await token(editor);
    const before = await request(app.getHttpServer())
      .get('/admin/home-feed')
      .set('Authorization', `Bearer ${editorToken}`);
    expect(before.body.data.published).toBe(false);
    expect(before.body.data.content.today.place).toBe('大理 · 中国');

    const viewerToken = await token(viewer);
    const denied = await request(app.getHttpServer())
      .put('/admin/home-feed')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send(HOME_FEED_SAMPLE);
    expect(denied.status).toBe(403);
    expect(denied.body.code).toBe(24003);

    const deniedRead = await request(app.getHttpServer())
      .get('/admin/home-feed')
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(deniedRead.body.code).toBe(24003);

    const customer = await request(app.getHttpServer())
      .post('/customer/auth/login/sms')
      .send({ countryCode: '+86', phoneNumber: '13900000000', code: '000000', wechatLoginCode: 'x' });
    const customerToken = customer.body.data?.accessToken as string | undefined;
    if (customerToken) {
      const asMember = await request(app.getHttpServer())
        .get('/admin/home-feed')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(asMember.status).toBe(401);
    } else {
      const asMember = await request(app.getHttpServer())
        .get('/admin/home-feed')
        .set('Authorization', 'Bearer not-an-admin-token');
      expect(asMember.status).toBe(401);
    }

    const incomplete = structuredClone(HOME_FEED_SAMPLE);
    incomplete.today.imageKey = '';
    const rejected = await request(app.getHttpServer())
      .put('/admin/home-feed')
      .set('Authorization', `Bearer ${editorToken}`)
      .send(incomplete);
    expect(rejected.body.code).toBe(24301);
    expect(rejected.body.message).toBe('请补上今日推荐封面');

    const next = structuredClone(HOME_FEED_SAMPLE);
    next.today.place = '杭州 · 中国';
    next.inspirations = [next.inspirations[1], next.inspirations[0]];
    const saved = await request(app.getHttpServer())
      .put('/admin/home-feed')
      .set('Authorization', `Bearer ${editorToken}`)
      .send(next);
    expect(saved.body.code).toBe(0);
    expect(saved.body.data.today.place).toBe('杭州 · 中国');

    const live = await request(app.getHttpServer()).get('/customer/home-feed');
    expect(live.body.data.today.place).toBe('杭州 · 中国');
    expect(live.body.data.inspirations.map((item: { title: string }) => item.title)).toEqual([
      '在别人的城市',
      '在海边的早晨',
    ]);
    expect(live.body.data.published).toBeUndefined();
  });

  it('rejects a non-image upload before it can change the feed', async () => {
    const response = await request(app.getHttpServer())
      .post('/admin/home-feed/images')
      .set('Authorization', `Bearer ${await token(editor)}`)
      .attach('file', Buffer.from('not-an-image'), 'note.txt');
    expect(response.body.code).toBe(24302);
  });

  it('accepts a jpeg when object storage is configured', async () => {
    const response = await request(app.getHttpServer())
      .post('/admin/home-feed/images')
      .set('Authorization', `Bearer ${await token(editor)}`)
      .attach('file', TINY_JPEG, 'cover.jpg');
    if (response.body.code === 50000) {
      expect(response.body.message).toBe('对象存储未配置');
      return;
    }
    expect(response.body.code).toBe(0);
    expect(response.body.data.imageKey).toMatch(/^https:\/\/.+\/home-feed\/.+\.jpg$/);
  });
});
