# F016 Explore Cities API

OpenSpec Change：`add-explore-city-list`（`openspec/changes/add-explore-city-list/`）
对应能力：`explore-city-list`

小程序探索页「想去的城市 → 全部」打开的城市列表。一次返回精选城市和其余有已上线房源的城市。固定文案在响应里。精选、封面、描述复用城市管理（[F013](F013-city-management.md)），本接口不提供写入。探索首页 Top2 见 [F014](F014-explore-feed.md)。

## GET /customer/explore-cities

### Description

未登录可访问。只聚合 `status = ONLINE` 的房源。精选读 `cities.featured`。正在搜索时不返回精选段，匹配行（含精选城市）只出现在 `cities.items`。卡片不含 `listingCount`、不含 `featured`。

### Authentication

不需要登录。

### Query

| Field | Type | Required | Description |
| ----- | ---- | -------- | ----------- |
| name | string | 否 | 按城市名称包含匹配。去掉首尾空格后为空视为未搜索。最长 40 字。不匹配描述。 |

### Response

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "searchPlaceholder": "搜索你想去的城市",
    "featured": {
      "visible": true,
      "title": "精选城市",
      "lead": "去别人的城市，生活一段时间",
      "en": "A city living in",
      "season": "这个季节去哪里生活？",
      "find": "Find YOUR City",
      "items": [
        {
          "cityId": "532900",
          "cityName": "大理",
          "coverImageKey": "https://cdn.example/cities/dali.jpg",
          "description": "不赶景点·慢慢生活"
        }
      ]
    },
    "cities": {
      "visible": true,
      "title": "每一座城市，都有自己的生活方式",
      "more": "下滑查看更多城市",
      "items": [
        {
          "cityId": "510100",
          "cityName": "成都",
          "coverImageKey": null,
          "description": "茶馆·烟火气"
        }
      ]
    }
  }
}
```

| 条件 | `featured.visible` | `cities.visible` | `cities.items` |
| --- | --- | --- | --- |
| 未搜索，有精选和其余城市 | `true` | `true` | 非精选 |
| 未搜索，全部是精选 | `true` | `true` | `[]` |
| 未搜索，无合格精选 | `false` | `true` | 全部 ONLINE 城市 |
| 无任何 ONLINE 城市 | `false` | `false` | `[]` |
| 正在搜索且有匹配 | `false` | `true` | 名称匹配的全部（含精选） |
| 正在搜索且无匹配 | `false` | `false` | `[]` |

`coverImageKey` 是城市封面的公开 CDN 地址，未配置为 `null`。没有描述为 `null`。排序：已上线房源数降序，相同则城市名称升序。本期点击城市卡不进入详情，接口仍返回 `cityId`。

### Errors

| Code | HTTP | 何时 |
| ---- | ---- | ---- |
| 10400 | 400 | `name` 不是字符串，或去掉空格后超过 40 字 |
