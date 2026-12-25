import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import 'dotenv/config';
import COS from 'cos-nodejs-sdk-v5';
import pg from 'pg';

const ROOT = dirname(fileURLToPath(import.meta.url));
const UNIAPP_EXPLORE = join(
  ROOT,
  '../../home-exchange-uniapp/src/static/explore',
);

const PHONE = '13900001139';
const CDN = (process.env.COS_CDN_BASE_URL ?? '').replace(/\/$/, '');

const CITIES = [
  {
    cityId: '532900',
    cityName: '大理',
    description: '不赶景点·慢慢生活',
    featured: true,
    slug: 'dali',
    listingCount: 4,
    latitude: '25.606486',
    longitude: '100.267638',
  },
  {
    cityId: '510100',
    cityName: '成都',
    description: '茶馆·烟火气',
    featured: false,
    slug: 'chengdu',
    listingCount: 6,
    latitude: '30.572815',
    longitude: '104.066803',
  },
  {
    cityId: '350200',
    cityName: '厦门',
    description: '海边·老街·文艺',
    featured: false,
    slug: 'xiamen',
    listingCount: 5,
    latitude: '24.479834',
    longitude: '118.089425',
  },
  {
    cityId: '330100',
    cityName: '杭州',
    description: '湖畔·茶园·自然',
    featured: false,
    slug: 'hangzhou',
    listingCount: 3,
    latitude: '30.274085',
    longitude: '120.155070',
  },
  {
    cityId: '320500',
    cityName: '苏州',
    description: '园林·水巷·江南',
    featured: false,
    slug: 'suzhou',
    listingCount: 2,
    latitude: '31.298886',
    longitude: '120.585316',
  },
  {
    cityId: '440300',
    cityName: '深圳',
    description: '海边·创意·城市生活',
    featured: false,
    slug: 'shenzhen',
    listingCount: 2,
    latitude: '22.543096',
    longitude: '114.057865',
  },
  {
    cityId: '370200',
    cityName: '青岛',
    description: '海风·街巷·咖啡',
    featured: false,
    slug: 'qingdao',
    listingCount: 1,
    latitude: '36.067108',
    longitude: '120.382609',
  },
];

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
const cos = new COS({
  SecretId: process.env.COS_SECRET_ID,
  SecretKey: process.env.COS_SECRET_KEY,
});

async function uploadCover(slug) {
  const key = `cities/mock-${slug}.jpg`;
  const body = await readFile(join(UNIAPP_EXPLORE, `city-${slug}.jpg`));
  await cos.putObject({
    Bucket: process.env.COS_BUCKET,
    Region: process.env.COS_REGION,
    Key: key,
    Body: body,
    ContentType: 'image/jpeg',
  });
  return `${CDN}/${key}`;
}

async function main() {
  if (!CDN || !process.env.COS_BUCKET) {
    throw new Error('COS_CDN_BASE_URL / COS_BUCKET 未配置');
  }

  await db.connect();

  const existing = await db.query(
    `SELECT id FROM accounts WHERE country_code = '86' AND phone_number = $1`,
    [PHONE],
  );
  let accountId = existing.rows[0]?.id;
  if (!accountId) {
    accountId = randomUUID();
    await db.query(
      `INSERT INTO accounts (id, country_code, phone_number, nickname, status, created_at, updated_at)
       VALUES ($1, '86', $2, '城市列表演示', 'ACTIVE', NOW(), NOW())`,
      [accountId, PHONE],
    );
  }

  await db.query(`DELETE FROM home_listings WHERE account_id = $1`, [accountId]);

  for (const city of CITIES) {
    const coverImageKey = await uploadCover(city.slug);
    await db.query(
      `INSERT INTO cities (city_id, cover_image_key, description, featured, created_at, updated_at)
       VALUES ($1, $2, $3, $4, NOW(), NOW())
       ON CONFLICT (city_id) DO UPDATE SET
         cover_image_key = EXCLUDED.cover_image_key,
         description = EXCLUDED.description,
         featured = EXCLUDED.featured,
         updated_at = NOW()`,
      [city.cityId, coverImageKey, city.description, city.featured],
    );

    for (let index = 1; index <= city.listingCount; index += 1) {
      await db.query(
        `INSERT INTO home_listings (
           id, account_id, status, name, latitude, longitude, city_id, city_name,
           address_line, home_type, bedroom_count, bed_count, guest_capacity,
           check_in_time, check_out_time, min_nights, max_nights, cleaning_notes,
           amenities, prohibitions, women_safe, online_at, created_at, updated_at
         ) VALUES (
           $1, $2, 'ONLINE', $3, $4, $5, $6, $7,
           $8, 'ENTIRE_PLACE', 2, 2, 4,
           '14:00', '12:00', 1, 30, '',
           ARRAY[]::"HomeAmenity"[], ARRAY[]::"HomeProhibition"[], false, NOW(), NOW(), NOW()
         )`,
        [
          randomUUID(),
          accountId,
          `演示·${city.cityName} ${index}`,
          city.latitude,
          city.longitude,
          city.cityId,
          city.cityName,
          `${city.cityName}演示地址 ${index}`,
        ],
      );
    }
  }

  const view = await fetch('http://127.0.0.1:3000/customer/explore-cities').then(
    (res) => res.json(),
  );
  const featured = (view.data?.featured?.items ?? []).map((item) => item.cityName);
  const rest = (view.data?.cities?.items ?? []).map((item) => item.cityName);
  console.log(`account ${accountId}`);
  console.log(`featured: ${featured.join('、') || '（无）'}`);
  console.log(`cities: ${rest.join('、') || '（无）'}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.end().catch(() => undefined);
  });
