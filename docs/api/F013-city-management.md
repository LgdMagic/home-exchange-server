# F013 City Management API

OpenSpec Change：`add-city-management`（`openspec/changes/add-city-management/`）
对应能力：`city-management`

运营管理城市：查看有房源的城市、编辑封面图和描述、标记精选、查看城市下房源。城市按房源手选省和市得到的 `city_id`（6 位 adcode，地级市粒度）聚合，不手动新增/删除城市。

## 权限

所有接口都需要运营 access token，并且菜单含 `CITIES`。

| Code | HTTP | 何时 |
| ---- | ---- | ---- |
| 10401 | 401 | 没有运营 token，或拿了会员 token |
| 24003 | 403 | 已登录，但没有 `CITIES` 菜单 |

## 城市记录

同一 `city_id` 只有一条城市配置记录（封面图、描述、精选）。城市名和房源数不单独存储，读取时从房源按 `city_id` 聚合。

列表/详情项字段：

| 字段 | 类型 | 说明 |
| ---- | ---- | ---- |
| cityId | string | 6 位 adcode |
| cityName | string \| null | 从房源聚合的城市名 |
| listingCount | number | 该城市下房源数（任意状态，房源一提交即计入） |
| coverImageKey | string \| null | 公开 CDN 地址；未配置为 null |
| description | string \| null | 描述；未配置为 null |
| featured | boolean | 是否精选 |

分页信封与项目一致：`data = { list, total, page, pageSize }`。

## GET /admin/cities

分页列出有房源的城市，按房源数降序、city_id 升序。

### Query

| Field | Type | Required | Description |
| ---- | ---- | ---- | ---- |
| page | number | No | 默认 1 |
| pageSize | number | No | 默认 20，上限 100 |
| cityName | string | No | 城市名模糊搜索（忽略大小写） |

### Response

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "cityId": "440300",
        "cityName": "深圳",
        "listingCount": 3,
        "coverImageKey": "https://cdn.example/cities/<uuid>.jpg",
        "description": "面朝大海",
        "featured": true
      }
    ],
    "total": 1,
    "page": 1,
    "pageSize": 20
  }
}
```

## GET /admin/cities/:cityId

单个城市详情。`cityId` 必须是 6 位数字 adcode。

### Response

`data` 为城市对象（同列表项字段）。没有该 city_id 的房源时 404。

## GET /admin/cities/:cityId/listings

该 `city_id` 下的房源分页。列表项与「房源列表」一致。

### Response

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      { "id": "<uuid>", "name": "海边公寓", "homeType": "ENTIRE_PLACE", "status": "ONLINE", "createdAt": "2026-12-11T06:00:00.000Z" }
    ],
    "total": 3,
    "page": 1,
    "pageSize": 20
  }
}
```

## PUT /admin/cities/:cityId

整份替换封面图、描述和精选标记。保存后该 city_id 只有一条记录。

### Body

| Field | Type | Required | Description |
| ---- | ---- | ---- | ---- |
| coverImageKey | string \| null | No | 公开 CDN 地址；null 或空串表示清除 |
| description | string \| null | No | ≤1000 字；null 或空串表示清除 |
| featured | boolean | Yes | 精选标记 |

### Response

`data` 为保存后的完整城市对象（含重新聚合的 cityName / listingCount）。

## POST /admin/cities/images

`multipart/form-data`，字段名 `file`。只认文件头为 JPG 或 PNG，最大 5MB。

成功：

```json
{ "code": 0, "message": "success", "data": { "imageKey": "https://cdn.example/cities/<uuid>.jpg" } }
```

上传成功不会自动改线上配置，需再 `PUT` 才会写入该城市。

## Errors

| Code | HTTP | 何时 |
| ---- | ---- | ---- |
| 24401 | 404 | city_id 不是 6 位数字，或该 city_id 下没有任何房源（禁止手动添加无房源城市） |
| 24402 | 400 | 上传的不是 5MB 以内的 JPG 或 PNG |
| 24403 | 400 | 保存的 coverImageKey 不是本环境 CDN 下 `/cities/` 路径的地址 |
| 10400 | 400 | 参数校验失败，例如描述超长、featured 不是布尔 |
| 50000 | 500 | 对象存储或 CDN 没配好，文案「对象存储未配置」 |
