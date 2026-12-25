# F015 Explore Feed Operations API

OpenSpec Change：`add-explore-feed`（`openspec/changes/add-explore-feed/`）
对应能力：`explore-feed-operations`

运营配置探索页中「当地人的日常」「真实交换故事（Stiry 和 Weekend）」和「发现可交换的家」。保存后立刻成为 [F014](F014-explore-feed.md) 的内容。模块标题、引导语、想去的城市和女性友好空间不在本接口里。

## 权限

都需要运营 access token，并且菜单含 `EXPLORE_FEED`。

| Code | HTTP | 何时 |
| ---- | ---- | ---- |
| 10401 | 401 | 没有运营 token，或拿了会员 token |
| 24003 | 403 | 已登录，但没有 `EXPLORE_FEED`。线上内容不变 |

## GET /admin/explore-feed

### Response

未保存过：

```json
{
  "published": false,
  "homes": [],
  "livingInCity": null,
  "stiry": null,
  "weekend": null
}
```

已保存：

```json
{
  "published": true,
  "homes": [
    {
      "listingId": "uuid",
      "name": "西湖边的整套",
      "cityName": "杭州",
      "status": "ONLINE"
    }
  ],
  "livingInCity": {
    "imageKey": "https://cdn.example/explore-feed/living.jpg",
    "title": "慢下来",
    "cityName": "大理",
    "quote": "像当地人一样过一天。"
  },
  "stiry": {
    "imageKey": "https://cdn.example/explore-feed/stiry.jpg",
    "title": "在别人的城市住下来",
    "memberName": "Luna",
    "cityName": "京都",
    "quote": "原来旅行和生活是不一样的。"
  },
  "weekend": {
    "text1": "去别人的城市过一个周末",
    "text2": "另一段文案",
    "departureCityId": "440300",
    "departureCityName": "深圳",
    "arrivalCityId": "441500",
    "arrivalCityName": "汕尾",
    "livingDays": 2
  }
}
```

`homes` 按保存顺序，最多 2 条。被选后下架的仍带出，`status` 不是 `ONLINE`。未填写的模块为 `null`。故事封面是公开 CDN 地址。

## PUT /admin/explore-feed

Body 整份替换，不接受只改一块。各模块可空，但至少要有一个模块有内容。

```json
{
  "listingIds": ["uuid-1", "uuid-2"],
  "livingInCity": {
    "imageKey": "https://cdn.example/explore-feed/living.jpg",
    "title": "慢下来",
    "cityName": "大理",
    "quote": "像当地人一样过一天。"
  },
  "stiry": {
    "imageKey": "https://cdn.example/explore-feed/stiry.jpg",
    "title": "在别人的城市住下来",
    "memberName": "Luna",
    "cityName": "京都",
    "quote": "原来旅行和生活是不一样的。"
  },
  "weekend": {
    "text1": "去别人的城市过一个周末",
    "text2": "另一段文案",
    "departureCityId": "440300",
    "arrivalCityId": "441500",
    "livingDays": 2
  }
}
```

成功时 `data` 与已保存时的 GET 相同。公开接口立刻使用这份配置。

### 内容规则

- 当地人的日常、Stiry、Weekend、发现可交换的家任一有内容即可保存；全部为空时拒绝。
- `listingIds` 0–2 个、互不相同、提交时均为已上线。只选 1 套可以保存。
- 填写当地人的日常时：封面、标题、城市、引言，不含会员名。已填字段去掉首尾空格后保存。若提供封面，须为本环境 `explore-feed/` 图片地址。标题 ≤ 80 字，城市 ≤ 40 字，引言 ≤ 300 字。
- 填写 Stiry 时：封面、标题、会员名、城市、引言。已填字段去掉首尾空格后保存。若提供封面，须为本环境 `explore-feed/` 图片地址。标题 ≤ 80 字，会员名 / 城市 ≤ 40 字，引言 ≤ 300 字。
- 填写 Weekend 时：`text1` / `text2` 去掉首尾空格后非空，各不超过 80 字；`livingDays` 为 ≥ 1 的整数；`departureCityId` / `arrivalCityId` 为 6 位数字、互不相同，且各自属于至少有一套房源（任意状态）的城市。

### Errors

| Code | HTTP | 何时 |
| ---- | ---- | ---- |
| 24501 | 400 | 选中的房源不是互不相同的当前已上线房源，或超过 2 套。文案「需要 2 套已上线房源」。线上不变 |
| 24502 | 400 | Weekend 文案空或超长，或 Living Days 不是 ≥ 1 的整数。空文案「请补上文案」，Living Days 文案「请填写 Living Days」。线上不变 |
| 24503 | 400 | 城市缺失、相同、非法 adcode、或不在已有房源城市中。相同城市文案「两个城市不能相同」，其他「请选择城市」。线上不变 |
| 24505 | 400 | Stiry 封面地址不正确或字段超长。文案「请补上 Stiry」。线上不变 |
| 24506 | 400 | 当地人的日常封面地址不正确或字段超长。文案「请补上当地人的日常」。线上不变 |
| 10400 | 400 | JSON 类型不对，或全部模块都为空。空模块文案「请至少填写一个模块」 |

## POST /admin/explore-feed/images

上传当地人的日常 / Stiry 封面。`multipart/form-data`，字段名 `file`。

成功：`{ "imageKey": "https://cdn.example/explore-feed/uuid.jpg" }`。

| Code | HTTP | 何时 |
| ---- | ---- | ---- |
| 24504 | 400 | 不是 5MB 以内的 JPG 或 PNG。文案「封面需为 5MB 以内的 JPG 或 PNG」 |

## GET /admin/explore-feed/listings

只返回已上线房源，供选择器使用。

### Query

| Field | Type | Required | Description |
| ---- | ---- | ---- | ---- |
| page | number | No | 默认 1 |
| pageSize | number | No | 默认 20，上限 100 |
| name | string | No | 名称模糊搜索 |

分页信封：`data = { list, total, page, pageSize }`。列表项：`id`、`name`、`cityName`、`status`（恒为 `ONLINE`）。

## GET /admin/explore-feed/cities

列出已有房源的城市（任意状态，`city_id` 非空），一次返回全部。

```json
{
  "list": [{ "cityId": "440300", "cityName": "深圳" }],
  "total": 1
}
```
