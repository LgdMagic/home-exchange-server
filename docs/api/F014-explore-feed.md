# F014 Explore Feed API

OpenSpec Change：`add-explore-feed`（`openspec/changes/add-explore-feed/`）
对应能力：`explore-feed`

小程序探索页一次返回整页模块。固定标题和引导语在响应里。当地人的日常、Stiry、Weekend 和发现可交换的家来自运营配置。运营接口见 [F015](F015-explore-feed-operations.md)。

## GET /customer/explore-feed

### Description

未登录可访问。模块用 `visible` 控制是否展示。想去的城市只计已上线房源；女性友好空间只取已上线且 `womenSafe` 的房源。当地人的日常与真实交换故事模块始终返回；没有对应运营内容时 `item` / `stiry` / `weekend` 为 `null`。发现可交换的家只在已保存房源且仍上线时出现。

### Authentication

不需要登录。

### Response

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "header": {
      "en": "Explore",
      "zh": "探索",
      "subtitle": "去别人的城市，生活一段时间。"
    },
    "wantedCities": {
      "visible": true,
      "title": "想去的城市",
      "lead": "发现那些让你向往、想去生活一段时间的城市",
      "showAll": true,
      "items": [
        {
          "cityId": "110100",
          "cityName": "北京",
          "coverImageKey": "https://cdn.example/cities/x.jpg",
          "description": "首都"
        }
      ]
    },
    "livingInCity": {
      "visible": true,
      "title": "当地人的日常",
      "en": "Living in City",
      "lead": "了解一座城市真正的生活方式，而不只是旅游景点",
      "readStory": "阅读故事",
      "item": {
        "imageKey": "https://cdn.example/explore-feed/living.jpg",
        "title": "慢下来",
        "cityName": "大理",
        "quote": "像当地人一样过一天。"
      }
    },
    "stories": {
      "visible": true,
      "title": "真实交换故事",
      "en": "Stiry",
      "lead": "通过真实会员的经历，感受生活交换带来的可能性。",
      "readStory": "阅读故事",
      "stiry": {
        "imageKey": "https://cdn.example/explore-feed/stiry.jpg",
        "title": "在别人的城市住下来",
        "memberName": "Luna",
        "cityName": "京都",
        "quote": "原来旅行和生活是不一样的。"
      },
      "weekend": {
        "visible": true,
        "title": "Weekend",
        "readStory": "阅读故事",
        "text1": "去别人的城市过一个周末",
        "text2": "另一段文案",
        "departureCity": { "cityId": "440300", "cityName": "深圳" },
        "arrivalCity": { "cityId": "441500", "cityName": "汕尾" },
        "livingDays": 2
      }
    },
    "weekend": {
      "visible": true,
      "title": "Weekend",
      "readStory": "阅读故事",
      "text1": "去别人的城市过一个周末",
      "text2": "另一段文案",
      "departureCity": { "cityId": "440300", "cityName": "深圳" },
      "arrivalCity": { "cityId": "441500", "cityName": "汕尾" },
      "livingDays": 2
    },
    "womenSafeHomes": {
      "visible": true,
      "title": "女性友好空间",
      "lead": "发现让女性更安心、更自在的居住空间。",
      "showAll": true,
      "items": [
        {
          "id": "uuid",
          "name": "安心小屋",
          "cityName": "杭州",
          "coverUrl": "https://signed.example/photo",
          "hostLabel": "女性房主",
          "homeTypeLabel": "整套",
          "badge": "女性推荐"
        }
      ]
    },
    "discoverHomes": {
      "visible": true,
      "title": "发现可交换的家",
      "lead": [
        "找到真正开放交换、可以独立入住的完整住宅。",
        "可以交换的整套住宅"
      ],
      "showAll": true,
      "items": [
        {
          "id": "uuid",
          "name": "西湖边的整套",
          "cityName": "杭州",
          "placeName": null,
          "hostNickname": "Luna",
          "coverUrl": null
        }
      ]
    }
  }
}
```

`coverImageKey` 是城市封面的公开 CDN 地址，未配置为 `null`。房源 `coverUrl` 是第一张照片的 10 分钟签名地址，没有封面为 `null`。`livingInCity.item`、`stories.stiry` 未配置时为 `null`。Weekend 在 `stories.weekend`；顶层 `weekend` 为同一份内容，未配置时 `visible: false`。`livingDays` 为运营填写的整数；未填写为 `null`，客户端不展示该标签。

本期点击「全部」「阅读故事」和卡片不进入详情，接口仍返回 `id` / `cityId`。
