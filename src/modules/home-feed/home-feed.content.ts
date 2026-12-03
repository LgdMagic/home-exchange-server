import { HttpStatus } from '@nestjs/common';
import { CommonErrorCode } from '../../common/constants/error-code.js';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { HomeFeedErrorCode } from './home-feed.error.js';

export interface HomeFeedInspiration {
  imageKey: string;
  title: string;
  subtitle: string;
}

export interface HomeFeedMoment {
  period: string;
  text: string;
}

export interface HomeFeedContent {
  today: {
    imageKey: string;
    place: string;
    description: string;
    tags: string[];
    weatherText: string;
    livingTipTitle: string;
    livingTipBody: string;
  };
  inspirations: HomeFeedInspiration[];
  story: {
    imageKey: string;
    avatarKey: string;
    memberName: string;
    statusText: string;
    quote: string;
    timeText: string;
  };
  weekend: {
    imageKey: string;
    place: string;
    watchingText: string;
    startedText: string;
    durationText: string;
  };
  belong: {
    imageKey: string;
    title: string;
    moments: HomeFeedMoment[];
  };
}

const LOCAL_IMAGE_KEY = /^[a-z0-9-]{1,64}$/;
const BELONG_PERIODS = ['早晨', '下午', '晚上'] as const;

export function normalizeHomeFeed(input: unknown, cdnBaseUrl: string): HomeFeedContent {
  const body = record(input, '首页内容');
  const today = record(body.today, '今日推荐');
  const story = record(body.story, '故事');
  const weekend = record(body.weekend, '周末计划');
  const belong = record(body.belong, 'Belong');
  if (!Array.isArray(body.inspirations)) {
    throw invalidShape('生活灵感');
  }
  if (body.inspirations.length !== 2) {
    throw incomplete('生活灵感需要两条');
  }
  if (!Array.isArray(belong.moments) || belong.moments.length !== 3) {
    throw incomplete('Belong 需要早晨、下午、晚上三段');
  }

  return {
    today: {
      imageKey: imageKey(today.imageKey, '请补上今日推荐封面', cdnBaseUrl),
      place: text(today.place, 40, '请补上今日推荐地点'),
      description: text(today.description, 300, '请补上今日推荐的生活描述'),
      tags: tags(today.tags),
      weatherText: text(today.weatherText, 80, '请补上天气与适合天数'),
      livingTipTitle: text(today.livingTipTitle, 80, '请补上 Living Tip 标题'),
      livingTipBody: text(today.livingTipBody, 300, '请补上 Living Tip 正文'),
    },
    inspirations: body.inspirations.map((item, index) => {
      const card = record(item, `生活灵感 ${index + 1}`);
      return {
        imageKey: imageKey(card.imageKey, `请补上第 ${index + 1} 条灵感封面`, cdnBaseUrl),
        title: text(card.title, 80, `请补上第 ${index + 1} 条灵感标题`),
        subtitle: text(card.subtitle, 80, `请补上第 ${index + 1} 条灵感的地点与居住方式`),
      };
    }),
    story: {
      imageKey: imageKey(story.imageKey, '请补上故事封面', cdnBaseUrl),
      avatarKey: imageKey(story.avatarKey, '请补上故事头像', cdnBaseUrl),
      memberName: text(story.memberName, 40, '请补上故事里的会员名'),
      statusText: text(story.statusText, 80, '请补上故事里的生活说明'),
      quote: text(story.quote, 300, '请补上故事引言'),
      timeText: text(story.timeText, 80, '请补上故事的相对时间'),
    },
    weekend: {
      imageKey: imageKey(weekend.imageKey, '请补上周末计划封面', cdnBaseUrl),
      place: text(weekend.place, 40, '请补上周末计划地点'),
      watchingText: text(weekend.watchingText, 80, '请补上本周关注文案'),
      startedText: text(weekend.startedText, 80, '请补上已发起文案'),
      durationText: text(weekend.durationText, 80, '请补上推荐生活时间'),
    },
    belong: {
      imageKey: imageKey(belong.imageKey, '请补上 Belong 封面', cdnBaseUrl),
      title: text(belong.title, 40, '请补上 Belong 标题'),
      moments: belong.moments.map((item, index) => {
        const moment = record(item, `Belong 第 ${index + 1} 段`);
        const period = BELONG_PERIODS[index];
        if (moment.period !== period) {
          throw incomplete('Belong 需要早晨、下午、晚上三段');
        }
        return {
          period,
          text: text(moment.text, 300, `请补上${period}的 Belong 文案`),
        };
      }),
    },
  };
}

export function homeFeedImageRefs(content: HomeFeedContent): string[] {
  return [
    content.today.imageKey,
    ...content.inspirations.map((item) => item.imageKey),
    content.story.imageKey,
    content.story.avatarKey,
    content.weekend.imageKey,
    content.belong.imageKey,
  ];
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw invalidShape(label);
  }
  return value as Record<string, unknown>;
}

function text(value: unknown, max: number, message: string): string {
  if (typeof value !== 'string') throw invalidShape(message);
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) throw incomplete(message);
  return trimmed;
}

function tags(value: unknown): string[] {
  if (!Array.isArray(value)) throw invalidShape('今日推荐标签');
  const items = value.map((item) => {
    if (typeof item !== 'string') throw invalidShape('今日推荐标签');
    return item.trim();
  });
  if (items.length < 1 || items.length > 6 || items.some((item) => !item || item.length > 20)) {
    throw incomplete('请补上今日推荐标签');
  }
  return items;
}

function imageKey(value: unknown, emptyMessage: string, cdnBaseUrl: string): string {
  if (typeof value !== 'string') throw invalidShape(emptyMessage);
  const trimmed = value.trim();
  if (!trimmed) throw incomplete(emptyMessage);
  if (LOCAL_IMAGE_KEY.test(trimmed)) return trimmed;
  const base = cdnBaseUrl.replace(/\/$/, '');
  if (
    base &&
    trimmed.startsWith(`${base}/home-feed/`) &&
    !trimmed.includes('..')
  ) {
    return trimmed;
  }
  throw incomplete('图片地址不正确');
}

function incomplete(message: string): BusinessException {
  return new BusinessException(HomeFeedErrorCode.INCOMPLETE, message, HttpStatus.BAD_REQUEST);
}

function invalidShape(message: string): BusinessException {
  return new BusinessException(CommonErrorCode.VALIDATION_ERROR, message, HttpStatus.BAD_REQUEST);
}
