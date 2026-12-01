import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    setupFiles: ['./test/support/wechat-openid-fetch.ts'],
    // 这些用例共用一个本地数据库。并行启动多个 Prisma 连接会把 prepared statement 打乱。
    fileParallelism: false,
  },
});
