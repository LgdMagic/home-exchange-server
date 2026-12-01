import { afterEach, beforeEach, vi } from 'vitest';

const originalFetch = globalThis.fetch.bind(globalThis);

/**
 * 端到端测试拿不到真实的 wx.login code。只拦截 jscode2session，其它微信请求仍走网络。
 * code 为 invalid-openid-code 时模拟微信拒绝。
 */
beforeEach(() => {
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    if (url.includes('/sns/jscode2session')) {
      const code = new URL(url).searchParams.get('js_code') ?? '';
      const body =
        code === 'invalid-openid-code'
          ? { errcode: 40029, errmsg: 'invalid code' }
          : { openid: `openid-${code}`.slice(0, 64), session_key: 'not-stored' };
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return originalFetch(input, init);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});
