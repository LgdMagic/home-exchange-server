import { describe, expect, it } from 'vitest';
import { HOME_FEED_SAMPLE } from './home-feed.sample.js';
import { normalizeHomeFeed } from './home-feed.content.js';
import { HomeFeedErrorCode } from './home-feed.error.js';
import { BusinessException } from '../../common/exceptions/business.exception.js';

const CDN = 'https://img.example.com';

describe('normalizeHomeFeed', () => {
  it('keeps bundled image names and two inspirations in order', () => {
    const content = normalizeHomeFeed(HOME_FEED_SAMPLE, CDN);
    expect(content.inspirations.map((item) => item.title)).toEqual([
      '在海边的早晨',
      '在别人的城市',
    ]);
    expect(content.today.imageKey).toBe('today-dali');
  });

  it('accepts a CDN image under home-feed and rejects other urls', () => {
    const body = structuredClone(HOME_FEED_SAMPLE);
    body.today.imageKey = `${CDN}/home-feed/cover.jpg`;
    expect(normalizeHomeFeed(body, CDN).today.imageKey).toBe(`${CDN}/home-feed/cover.jpg`);

    body.today.imageKey = 'https://other.example/home-feed/cover.jpg';
    expect(() => normalizeHomeFeed(body, CDN)).toThrow(BusinessException);
    try {
      normalizeHomeFeed(body, CDN);
    } catch (error) {
      expect(error).toMatchObject({ code: HomeFeedErrorCode.INCOMPLETE, message: '图片地址不正确' });
    }
  });

  it('names the missing piece and rejects the wrong inspiration count', () => {
    const missingCover = structuredClone(HOME_FEED_SAMPLE);
    missingCover.today.imageKey = ' ';
    expect(() => normalizeHomeFeed(missingCover, CDN)).toThrow(
      expect.objectContaining({ code: HomeFeedErrorCode.INCOMPLETE, message: '请补上今日推荐封面' }),
    );

    const oneInspiration = structuredClone(HOME_FEED_SAMPLE);
    oneInspiration.inspirations = [oneInspiration.inspirations[0]];
    expect(() => normalizeHomeFeed(oneInspiration, CDN)).toThrow(
      expect.objectContaining({ message: '生活灵感需要两条' }),
    );
  });
});
