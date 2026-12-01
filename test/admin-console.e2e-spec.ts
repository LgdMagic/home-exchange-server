import { rm } from 'node:fs/promises';
import path from 'node:path';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PiiEncryptionService } from '../src/common/crypto/pii-encryption.service.js';
import { GlobalExceptionFilter } from '../src/common/filters/http-exception.filter.js';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor.js';
import { RealNameVerificationStatus } from '../src/generated/prisma/enums.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { addCalendarDays, beijingToday } from '../src/modules/home-listing/beijing-date.js';
import { isStayRangeExclusionViolation } from '../src/modules/home-listing/home-listing.validation.js';
import { maskPhoneNumber } from '../src/modules/customer-profile/mask.util.js';
import { TINY_JPEG, removeIdCardPhotos, uploadBothIdCardPhotos } from './support/id-card-photo.js';

/**
 * add-home-listing-publish 与 add-admin-console 的服务端场景。
 * 手机号段 +86 139004xxxxx，和资料、实名 e2e 分开。
 */
describe('admin console and home listing publish (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let pii: PiiEncryptionService;
  let idSequence = 320;

  const countryCode = '+86';
  const phonePrefix = '139004';
  const today = beijingToday();

  beforeAll(async () => {
    process.env.FACEID_TEST_MODE = 'true';
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalInterceptors(new ResponseInterceptor(new Reflector()));
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);
    pii = app.get(PiiEncryptionService);
  }, 30_000);

  afterAll(async () => {
    if (prisma) {
      const accounts = await prisma.account.findMany({
        where: { countryCode, phoneNumber: { startsWith: phonePrefix } },
        select: { id: true },
      });
      const accountIds = accounts.map((account) => account.id);
      await removeIdCardPhotos(accountIds);
      await Promise.all(
        accountIds.map((accountId) =>
          rm(path.join(process.cwd(), 'storage', 'home-listing-photos', accountId), {
            recursive: true,
            force: true,
          }),
        ),
      );
      await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
      await prisma.phoneVerificationCode.deleteMany({
        where: { countryCode, phoneNumber: { startsWith: phonePrefix } },
      });
      await prisma.adminOperator.deleteMany({
        where: { isBootstrap: false, loginName: { startsWith: 'e2e-' } },
      });
    }
    if (app) await app.close();
  });

  function server(): App {
    return app.getHttpServer();
  }

  function nextPhone(): string {
    idSequence += 1;
    return `${phonePrefix}${String(idSequence).padStart(5, '0')}`;
  }

  function nextIdCard(): string {
    idSequence += 1;
    const body = `11010119900307${String(idSequence).padStart(3, '0')}`;
    const weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
    const codes = '10X98765432';
    const sum = body.split('').reduce((total, digit, index) => total + Number(digit) * weights[index], 0);
    return body + codes[sum % 11];
  }

  async function login(phone = nextPhone()): Promise<{ token: string; accountId: string; phone: string }> {
    await request(server()).post('/customer/auth/sms-code').send({ countryCode, phoneNumber: phone });
    const response = await request(server()).post('/customer/auth/login/sms').send({
      countryCode,
      phoneNumber: phone,
      code: '999999',
      agreedToTerms: true,
      wechatLoginCode: phone,
    });
    expect(response.status).toBe(200);
    const account = await prisma.account.findFirstOrThrow({
      where: { countryCode, phoneNumber: phone },
    });
    return { token: response.body.data.accessToken as string, accountId: account.id, phone };
  }

  async function markProfileComplete(accountId: string): Promise<void> {
    await prisma.customerProfile.upsert({
      where: { accountId },
      create: { accountId, profileCompletedAt: new Date(), currentStep: 'COMPLETED' },
      update: { profileCompletedAt: new Date(), currentStep: 'COMPLETED' },
    });
  }

  async function verify(token: string): Promise<string> {
    const idCard = nextIdCard();
    await uploadBothIdCardPhotos(server(), token);
    const response = await request(server())
      .post('/customer/real-name-verification')
      .set('Authorization', `Bearer ${token}`)
      .send({ realName: '张三', idCardNumber: idCard });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return idCard;
  }

  async function publisher(): Promise<{
    token: string;
    accountId: string;
    phone: string;
    idCard: string;
  }> {
    const member = await login();
    const idCard = await verify(member.token);
    await markProfileComplete(member.accountId);
    return { ...member, idCard };
  }

  async function uploadPhotos(token: string, count: number): Promise<string[]> {
    const ids: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const response = await request(server())
        .post('/customer/home-listing-photos')
        .set('Authorization', `Bearer ${token}`)
        .attach('file', TINY_JPEG, `photo-${index}.jpg`);
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      expect(response.body.data).toEqual({ photoId: expect.any(String) });
      expect(JSON.stringify(response.body)).not.toContain('home-listings/');
      ids.push(response.body.data.photoId as string);
    }
    return ids;
  }

  function listingBody(photoIds: string[], patch: Record<string, unknown> = {}) {
    return {
      name: '西湖边的房子',
      placeName: '西湖',
      latitude: 30.25,
      longitude: 120.15,
      addressLine: '杭州市西湖区龙井路 1 号',
      homeType: 'ENTIRE_PLACE',
      areaSquareMeters: 80,
      bedroomCount: 2,
      bedCount: 3,
      guestCapacity: 4,
      photoIds,
      amenities: [],
      checkInTime: '14:00',
      checkOutTime: '12:00',
      minNights: 1,
      maxNights: 14,
      prohibitions: [],
      cleaningNotes: '',
      stayRanges: [{ startDate: today, endDate: addCalendarDays(today, 4), nights: 4 }],
      ...patch,
    };
  }

  async function adminLogin(loginName?: string, password?: string) {
    const response = await request(server()).post('/admin/auth/login').send({
      loginName: loginName ?? process.env.ADMIN_BOOTSTRAP_USERNAME,
      password: password ?? process.env.ADMIN_BOOTSTRAP_PASSWORD,
    });
    return response;
  }

  it('rejects photo upload without login, real name, a finished profile, or a real image', async () => {
    const anonymous = await request(server())
      .post('/customer/home-listing-photos')
      .attach('file', TINY_JPEG, 'photo.jpg');
    expect(anonymous.status).toBe(401);

    const unverified = await login();
    const beforeRealName = await request(server())
      .post('/customer/home-listing-photos')
      .set('Authorization', `Bearer ${unverified.token}`)
      .attach('file', TINY_JPEG, 'photo.jpg');
    expect(beforeRealName.body.code).toBe(23001);

    const verifiedOnly = await login();
    await verify(verifiedOnly.token);
    const beforeProfile = await request(server())
      .post('/customer/home-listing-photos')
      .set('Authorization', `Bearer ${verifiedOnly.token}`)
      .attach('file', TINY_JPEG, 'photo.jpg');
    expect(beforeProfile.body.code).toBe(21003);

    const member = await publisher();
    const badFile = await request(server())
      .post('/customer/home-listing-photos')
      .set('Authorization', `Bearer ${member.token}`)
      .attach('file', Buffer.from('not-an-image'), 'note.txt');
    expect(badFile.body.code).toBe(23008);

    const [photoId] = await uploadPhotos(member.token, 1);
    const filePath = path.join(
      process.cwd(),
      'storage',
      'home-listing-photos',
      member.accountId,
      photoId,
    );
    await expect(rm(filePath, { force: false })).resolves.toBeUndefined();
    await request(server())
      .post('/customer/home-listing-photos')
      .set('Authorization', `Bearer ${member.token}`)
      .attach('file', TINY_JPEG, 'restore.jpg');
  });

  it('publishes a listing, keeps the first one unchanged, and rejects bad photo counts', async () => {
    const member = await publisher();
    const ledgerBefore = await prisma.livingDaysLedgerEntry.count({
      where: { accountId: member.accountId },
    });
    const photos = await uploadPhotos(member.token, 5);
    const created = await request(server())
      .post('/customer/home-listings')
      .set('Authorization', `Bearer ${member.token}`)
      .send(listingBody(photos, { name: '第一套', cleaningNotes: '', amenities: [], prohibitions: [] }));
    expect(created.status).toBe(200);
    expect(created.body.data).toEqual({ id: expect.any(String), status: 'UNDER_REVIEW' });

    const tooFew = await request(server())
      .post('/customer/home-listings')
      .set('Authorization', `Bearer ${member.token}`)
      .send(listingBody(photos.slice(0, 4)));
    expect(tooFew.body.code).toBe(23009);

    const extraPhotos = await uploadPhotos(member.token, 11);
    const listingsBefore = await prisma.homeListing.count({ where: { accountId: member.accountId } });
    const tooMany = await request(server())
      .post('/customer/home-listings')
      .set('Authorization', `Bearer ${member.token}`)
      .send(listingBody(extraPhotos));
    expect(tooMany.body.code).toBe(23017);
    expect(await prisma.homeListing.count({ where: { accountId: member.accountId } })).toBe(listingsBefore);

    const overlap = await request(server())
      .post('/customer/home-listings')
      .set('Authorization', `Bearer ${member.token}`)
      .send(
        listingBody(await uploadPhotos(member.token, 5), {
          stayRanges: [
            { startDate: today, endDate: addCalendarDays(today, 4), nights: 4 },
            { startDate: addCalendarDays(today, 1), endDate: addCalendarDays(today, 3), nights: 2 },
          ],
        }),
      );
    expect(overlap.body.code).toBe(23013);

    const secondPhotos = await uploadPhotos(member.token, 5);
    const second = await request(server())
      .post('/customer/home-listings')
      .set('Authorization', `Bearer ${member.token}`)
      .send(listingBody(secondPhotos, { name: '第二套' }));
    expect(second.status).toBe(200);
    const first = await prisma.homeListing.findUniqueOrThrow({ where: { id: created.body.data.id as string } });
    expect(first.name).toBe('第一套');
    expect(first.status).toBe('UNDER_REVIEW');
    expect(await prisma.livingDaysLedgerEntry.count({ where: { accountId: member.accountId } })).toBe(ledgerBefore);

    const removeAttached = await request(server())
      .delete(`/customer/home-listing-photos/${photos[0]}`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(removeAttached.body.code).toBe(23015);

    const stranger = await publisher();
    const removeOthers = await request(server())
      .delete(`/customer/home-listing-photos/${secondPhotos[0]}`)
      .set('Authorization', `Bearer ${stranger.token}`);
    expect(removeOthers.body.code).toBe(23015);

    const adjacentEnd = addCalendarDays(today, 4);
    await prisma.$executeRawUnsafe(
      `INSERT INTO home_listing_stay_ranges (id, listing_id, start_date, end_date, nights)
       VALUES ($1, $2, $3::date, $4::date, $5)`,
      '00000000-0000-4000-8000-000000009001',
      first.id,
      adjacentEnd,
      addCalendarDays(adjacentEnd, 2),
      2,
    );
    await expect(
      prisma.$executeRawUnsafe(
        `INSERT INTO home_listing_stay_ranges (id, listing_id, start_date, end_date, nights)
         VALUES ($1, $2, $3::date, $4::date, $5)`,
        '00000000-0000-4000-8000-000000009002',
        first.id,
        addCalendarDays(today, 1),
        addCalendarDays(today, 2),
        1,
      ),
    ).rejects.toSatisfy(isStayRangeExclusionViolation);
  }, 30_000);

  it('separates admin and customer tokens and enforces operator rules', async () => {
    const member = await login();
    const customerOnAdmin = await request(server())
      .get('/admin/auth/me')
      .set('Authorization', `Bearer ${member.token}`);
    expect(customerOnAdmin.status).toBe(401);

    const unknown = await adminLogin('missing-operator', 'wrong-password');
    expect(unknown.body.code).toBe(24001);
    const badPassword = await adminLogin(process.env.ADMIN_BOOTSTRAP_USERNAME, 'wrong-password');
    expect(badPassword.body.code).toBe(24001);

    const loggedIn = await adminLogin();
    expect(loggedIn.status).toBe(200);
    expect(loggedIn.body.data.isBootstrap).toBe(true);
    expect(loggedIn.body.data.menus).toEqual(expect.arrayContaining(['MEMBERS', 'LISTINGS', 'SETTINGS']));
    const adminToken = loggedIn.body.data.accessToken as string;
    const adminOnCustomer = await request(server())
      .get('/customer/home-listings')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminOnCustomer.status).toBe(401);

    const me = await request(server()).get('/admin/auth/me').set('Authorization', `Bearer ${adminToken}`);
    expect(me.body.data.loginName).toBe(process.env.ADMIN_BOOTSTRAP_USERNAME);

    const duplicateName = `e2e-op-${Date.now()}`;
    const created = await request(server())
      .post('/admin/operators')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ loginName: duplicateName, password: 'secret-1', menus: ['LISTINGS', 'SETTINGS'] });
    expect(created.status).toBe(200);
    expect(created.body.data.passwordHash).toBeUndefined();
    const again = await request(server())
      .post('/admin/operators')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ loginName: duplicateName, password: 'secret-1', menus: ['LISTINGS'] });
    expect(again.body.code).toBe(24004);

    const emptyMenus = await request(server())
      .post('/admin/operators')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ loginName: `e2e-empty-${Date.now()}`, password: 'secret-1', menus: [] });
    expect(emptyMenus.body.code).toBe(24005);
    const badName = await request(server())
      .post('/admin/operators')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ loginName: 'ab', password: 'secret-1', menus: ['MEMBERS'] });
    expect(badName.body.code).toBe(10400);

    const operatorId = created.body.data.id as string;
    const asOperator = await adminLogin(duplicateName, 'secret-1');
    const operatorToken = asOperator.body.data.accessToken as string;
    const disableSelf = await request(server())
      .post(`/admin/operators/${operatorId}/disable`)
      .set('Authorization', `Bearer ${operatorToken}`);
    expect(disableSelf.body.code).toBe(24006);
    const dropOwnSettings = await request(server())
      .put(`/admin/operators/${operatorId}/menus`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ menus: ['LISTINGS'] });
    expect(dropOwnSettings.body.code).toBe(24008);

    const disableBootstrap = await request(server())
      .post(`/admin/operators/${loggedIn.body.data.id}/disable`)
      .set('Authorization', `Bearer ${operatorToken}`);
    expect(disableBootstrap.body.code).toBe(24007);
    const dropBootstrapSettings = await request(server())
      .put(`/admin/operators/${loggedIn.body.data.id}/menus`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ menus: ['MEMBERS', 'LISTINGS'] });
    expect(dropBootstrapSettings.body.code).toBe(24009);

    const reset = await request(server())
      .put(`/admin/operators/${operatorId}/password`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ password: 'secret-2' });
    expect(reset.status).toBe(200);
    const staleAfterReset = await request(server())
      .get('/admin/operators')
      .set('Authorization', `Bearer ${operatorToken}`);
    expect(staleAfterReset.status).toBe(401);
    const refreshed = await adminLogin(duplicateName, 'secret-2');
    expect(refreshed.status).toBe(200);

    const disabled = await request(server())
      .post(`/admin/operators/${operatorId}/disable`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(disabled.status).toBe(200);
    const staleAfterDisable = await request(server())
      .get('/admin/auth/me')
      .set('Authorization', `Bearer ${refreshed.body.data.accessToken}`);
    expect(staleAfterDisable.status).toBe(401);
    const wrongWhileDisabled = await adminLogin(duplicateName, 'nope');
    expect(wrongWhileDisabled.body.code).toBe(24001);
    const rightWhileDisabled = await adminLogin(duplicateName, 'secret-2');
    expect(rightWhileDisabled.body.code).toBe(24002);

    const missing = await request(server())
      .post('/admin/operators/00000000-0000-4000-8000-000000000099/enable')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(missing.body.code).toBe(24010);
  }, 30_000);

  it('masks the member list, decrypts the detail, and blocks another member from id card urls', async () => {
    const verified = await publisher();
    const nickname = `E2E-Verified-${verified.accountId.slice(0, 8)}`;
    await prisma.account.update({ where: { id: verified.accountId }, data: { nickname } });
    const plain = await login();
    const plainName = `E2E-Plain-${plain.accountId.slice(0, 8)}`;
    await prisma.account.update({ where: { id: plain.accountId }, data: { nickname: plainName } });
    const pending = await login();
    const pendingName = `E2E-Pending-${pending.accountId.slice(0, 8)}`;
    const pendingId = nextIdCard();
    await prisma.account.update({ where: { id: pending.accountId }, data: { nickname: pendingName } });
    await prisma.accountRealNameVerification.create({
      data: {
        accountId: pending.accountId,
        realName: '李四',
        idCardNumberEncrypted: pii.encrypt(pendingId),
        idCardNumberHash: pii.hmacSha256(pendingId),
        birthDate: new Date('1990-03-07T00:00:00.000Z'),
        status: RealNameVerificationStatus.PENDING,
        source: 'TEST',
      },
    });

    const admin = await adminLogin();
    const adminToken = admin.body.data.accessToken as string;
    const listingsOnly = await request(server())
      .post('/admin/operators')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ loginName: `e2e-list-${Date.now()}`, password: 'secret-1', menus: ['LISTINGS'] });
    const listingsToken = (await adminLogin(listingsOnly.body.data.loginName as string, 'secret-1')).body.data
      .accessToken as string;
    const forbidden = await request(server())
      .get(`/admin/members/${verified.accountId}`)
      .set('Authorization', `Bearer ${listingsToken}`);
    expect(forbidden.body.code).toBe(24003);

    const list = await request(server())
      .get('/admin/members')
      .query({ phone: verified.phone, nickname, realNameVerified: 'true', profileCompleted: 'true' })
      .set('Authorization', `Bearer ${adminToken}`);
    expect(list.status).toBe(200);
    expect(list.body.data.list).toEqual([
      expect.objectContaining({
        accountId: verified.accountId,
        phoneNumber: maskPhoneNumber(verified.phone),
        realName: '张*',
        realNameVerified: true,
        profileCompleted: true,
      }),
    ]);
    expect(JSON.stringify(list.body)).not.toContain(verified.phone);
    expect(JSON.stringify(list.body)).not.toContain(verified.idCard);

    const pendingList = await request(server())
      .get('/admin/members')
      .query({ nickname: pendingName, realNameVerified: 'true' })
      .set('Authorization', `Bearer ${adminToken}`);
    expect(pendingList.body.data.list).toEqual([]);
    const pendingAsUnverified = await request(server())
      .get('/admin/members')
      .query({ nickname: pendingName, realNameVerified: 'false' })
      .set('Authorization', `Bearer ${adminToken}`);
    expect(pendingAsUnverified.body.data.list[0].realNameVerified).toBe(false);
    expect(pendingAsUnverified.body.data.list[0].realName).toBe('李*');

    const detail = await request(server())
      .get(`/admin/members/${verified.accountId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(detail.body.data.phoneNumber).toBe(verified.phone);
    expect(detail.body.data.realName.idCardNumber).toBe(verified.idCard);
    expect(detail.body.data.realName.frontUrl).toBeNull();

    const missing = await request(server())
      .get('/admin/members/00000000-0000-4000-8000-000000000088')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(missing.body.code).toBe(24101);

    const leaked = await request(server())
      .get('/customer/real-name-verification/id-card-photo/access')
      .query({ accountId: verified.accountId })
      .set('Authorization', `Bearer ${plain.token}`);
    expect(leaked.status).toBe(200);
    expect(leaked.body.data).toEqual({ frontUrl: null, backUrl: null, expiresIn: 600 });
  }, 30_000);

  it('reviews listings, shows only online homes, and accepts applications without locking dates', async () => {
    const host = await publisher();
    const photos = await uploadPhotos(host.token, 5);
    const name = `e2e-home-${host.accountId.slice(0, 8)}`;
    const created = await request(server())
      .post('/customer/home-listings')
      .set('Authorization', `Bearer ${host.token}`)
      .send(listingBody(photos, { name }));
    const listingId = created.body.data.id as string;
    const ledgerBefore = await prisma.livingDaysLedgerEntry.count({ where: { accountId: host.accountId } });

    const guest = await login();
    const hidden = await request(server())
      .get('/customer/exchange/listings')
      .query({ page: 1, pageSize: 100 })
      .set('Authorization', `Bearer ${guest.token}`);
    expect(hidden.body.data.list.map((item: { id: string }) => item.id)).not.toContain(listingId);
    const hiddenDetail = await request(server())
      .get(`/customer/exchange/listings/${listingId}`)
      .set('Authorization', `Bearer ${guest.token}`);
    expect(hiddenDetail.body.code).toBe(24202);
    const anonymous = await request(server()).get('/customer/exchange/listings');
    expect(anonymous.status).toBe(401);

    const admin = await adminLogin();
    const adminToken = admin.body.data.accessToken as string;
    const membersOnly = await request(server())
      .post('/admin/operators')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ loginName: `e2e-mem-${Date.now()}`, password: 'secret-1', menus: ['MEMBERS'] });
    const membersToken = (await adminLogin(membersOnly.body.data.loginName as string, 'secret-1')).body.data
      .accessToken as string;
    const noListingPermission = await request(server())
      .post(`/admin/listings/${listingId}/approve`)
      .set('Authorization', `Bearer ${membersToken}`);
    expect(noListingPermission.body.code).toBe(24003);
    expect((await prisma.homeListing.findUniqueOrThrow({ where: { id: listingId } })).status).toBe('UNDER_REVIEW');

    const emptyReason = await request(server())
      .post(`/admin/listings/${listingId}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: '   ' });
    expect(emptyReason.body.code).toBe(24212);

    const rejected = await request(server())
      .post(`/admin/listings/${listingId}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: ' 照片太少 ' });
    expect(rejected.body.data.status).toBe('REJECTED');
    const approveRejected = await request(server())
      .post(`/admin/listings/${listingId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(approveRejected.body.code).toBe(24211);

    const ownerView = await request(server())
      .get(`/customer/home-listings/${listingId}`)
      .set('Authorization', `Bearer ${host.token}`);
    expect(ownerView.body.data.rejectionReason).toBe('照片太少');
    const stranger = await publisher();
    const strangerView = await request(server())
      .get(`/customer/home-listings/${listingId}`)
      .set('Authorization', `Bearer ${stranger.token}`);
    expect(strangerView.body.code).toBe(24202);

    const resubmitted = await request(server())
      .put(`/customer/home-listings/${listingId}`)
      .set('Authorization', `Bearer ${host.token}`)
      .send(listingBody(photos, { name: `${name}-改` }));
    expect(resubmitted.body.data).toEqual({ id: listingId, status: 'UNDER_REVIEW' });
    const afterResubmit = await prisma.homeListing.findUniqueOrThrow({ where: { id: listingId } });
    expect(afterResubmit.rejectionReason).toBeNull();
    expect(afterResubmit.name).toBe(`${name}-改`);

    const [firstApprove, secondApprove] = await Promise.all([
      request(server()).post(`/admin/listings/${listingId}/approve`).set('Authorization', `Bearer ${adminToken}`),
      request(server()).post(`/admin/listings/${listingId}/approve`).set('Authorization', `Bearer ${adminToken}`),
    ]);
    const approveCodes = [firstApprove.body.code, secondApprove.body.code].sort();
    expect(approveCodes).toEqual([0, 24211]);

    const onlinePut = await request(server())
      .put(`/customer/home-listings/${listingId}`)
      .set('Authorization', `Bearer ${host.token}`)
      .send(listingBody(photos, { name: '不该改成功' }));
    expect(onlinePut.body.code).toBe(24217);
    expect((await prisma.homeListing.findUniqueOrThrow({ where: { id: listingId } })).name).toBe(`${name}-改`);

    const visible = await request(server())
      .get(`/customer/exchange/listings/${listingId}`)
      .set('Authorization', `Bearer ${guest.token}`);
    expect(visible.status).toBe(200);
    expect(visible.body.data.addressLine).toContain('龙井路');
    const visibleText = JSON.stringify(visible.body);
    expect(visibleText).not.toContain(host.accountId);
    expect(visibleText).not.toContain(host.phone);
    expect(visibleText).not.toContain(host.idCard);

    const ownApply = await request(server())
      .post(`/customer/exchange/listings/${listingId}/applications`)
      .set('Authorization', `Bearer ${host.token}`)
      .send({ checkInDate: today, checkOutDate: addCalendarDays(today, 2) });
    expect(ownApply.body.code).toBe(24215);

    const unverifiedApply = await request(server())
      .post(`/customer/exchange/listings/${listingId}/applications`)
      .set('Authorization', `Bearer ${guest.token}`)
      .send({ checkInDate: today, checkOutDate: addCalendarDays(today, 2) });
    expect(unverifiedApply.body.code).toBe(23001);

    await verify(guest.token);
    const incomplete = await request(server())
      .post(`/customer/exchange/listings/${listingId}/applications`)
      .set('Authorization', `Bearer ${guest.token}`)
      .send({ checkInDate: today, checkOutDate: addCalendarDays(today, 2) });
    expect(incomplete.body.code).toBe(21003);
    await markProfileComplete(guest.accountId);

    const past = await request(server())
      .post(`/customer/exchange/listings/${listingId}/applications`)
      .set('Authorization', `Bearer ${guest.token}`)
      .send({ checkInDate: addCalendarDays(today, -1), checkOutDate: addCalendarDays(today, 1) });
    expect(past.body.code).toBe(24216);
    const outside = await request(server())
      .post(`/customer/exchange/listings/${listingId}/applications`)
      .set('Authorization', `Bearer ${guest.token}`)
      .send({ checkInDate: addCalendarDays(today, 2), checkOutDate: addCalendarDays(today, 6) });
    expect(outside.body.code).toBe(24214);

    const applied = await request(server())
      .post(`/customer/exchange/listings/${listingId}/applications`)
      .set('Authorization', `Bearer ${guest.token}`)
      .send({ checkInDate: today, checkOutDate: addCalendarDays(today, 2) });
    expect(applied.body.data.status).toBe('PENDING');
    const appliedAgain = await request(server())
      .post(`/customer/exchange/listings/${listingId}/applications`)
      .set('Authorization', `Bearer ${guest.token}`)
      .send({ checkInDate: today, checkOutDate: addCalendarDays(today, 2) });
    expect(appliedAgain.body.data.status).toBe('PENDING');
    expect(await prisma.listingApplication.count({ where: { listingId } })).toBe(2);
    expect(await prisma.livingDaysLedgerEntry.count({ where: { accountId: host.accountId } })).toBe(ledgerBefore);

    const unlisted = await request(server())
      .post(`/admin/listings/${listingId}/unlist`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(unlisted.body.data.status).toBe('UNLISTED');
    const applyUnlisted = await request(server())
      .post(`/customer/exchange/listings/${listingId}/applications`)
      .set('Authorization', `Bearer ${guest.token}`)
      .send({ checkInDate: today, checkOutDate: addCalendarDays(today, 2) });
    expect(applyUnlisted.body.code).toBe(24213);
    const hiddenAfterUnlist = await request(server())
      .get(`/customer/exchange/listings/${listingId}`)
      .set('Authorization', `Bearer ${guest.token}`);
    expect(hiddenAfterUnlist.body.code).toBe(24202);

    const relisted = await request(server())
      .post(`/admin/listings/${listingId}/relist`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(relisted.body.data.status).toBe('ONLINE');
    const relistAgain = await request(server())
      .post(`/admin/listings/${listingId}/relist`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(relistAgain.body.code).toBe(24211);
    const adminList = await request(server())
      .get('/admin/listings')
      .query({ name, status: 'ONLINE', homeType: 'ENTIRE_PLACE' })
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminList.body.data.list.map((item: { id: string }) => item.id)).toContain(listingId);
    expect(JSON.stringify(adminList.body)).not.toContain('龙井路');
  }, 40_000);
});
