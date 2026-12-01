# F006 Home Listing Publish API

OpenSpec Change：`add-home-listing-publish`（`openspec/changes/add-home-listing-publish/`）
对应能力：`home-listing`

会员逐张上传照片，再一次提交整套房源。没有草稿读取接口。提交成功后状态是 `UNDER_REVIEW`。房主之后查看和修改已拒绝房源见 F009。

日期是 `YYYY-MM-DD`，按北京时间日历日解释，代码使用 `Asia/Shanghai`。

发布资格：已登录、实名状态为 `VERIFIED`、个人资料已完成。否则分别是 401、`23001`、`21003`。

## POST /customer/home-listing-photos

### Authentication

Client access token，并且满足发布资格。

### Request

`multipart/form-data`，字段名 `file`。只认文件头，JPG 或 PNG，单张不超过 10MB。

### Response

```json
{ "code": 0, "message": "success", "data": { "photoId": "uuid" } }
```

不返回存储地址。未配置对象存储时文件在 `storage/home-listing-photos/`，该目录不提供静态访问。

### Errors

| Code | HTTP | 何时 |
| ---- | ---- | ---- |
| 23001 | 403 | 没有已保存的 `VERIFIED` |
| 21003 | 403 | 资料未完成 |
| 23008 | 400 | 不是 JPG/PNG，或超过 10MB，或空文件 |

## DELETE /customer/home-listing-photos/:photoId

只能删除当前会员、尚未挂到房源上的照片。不存在、别人的、已挂接，都是 `23015`，HTTP 404，文案「照片不存在」。

## POST /customer/home-listings

### Request

```json
{
  "name": "西湖边",
  "placeName": "西湖",
  "latitude": 30.25,
  "longitude": 120.15,
  "addressLine": "杭州市西湖区龙井路 1 号",
  "homeType": "ENTIRE_PLACE",
  "areaSquareMeters": 80,
  "bedroomCount": 2,
  "bedCount": 3,
  "guestCapacity": 4,
  "photoIds": ["uuid"],
  "amenities": ["WIFI"],
  "checkInTime": "14:00",
  "checkOutTime": "12:00",
  "minNights": 1,
  "maxNights": 14,
  "prohibitions": ["NO_SMOKING"],
  "cleaningNotes": "",
  "stayRanges": [{ "startDate": "2026-11-27", "endDate": "2026-12-01", "nights": 4 }]
}
```

`homeType`：`ENTIRE_PLACE`、`PRIVATE_ROOM`、`SHARED_SPACE`。
`amenities`：`WIFI`、`KITCHEN`、`WASHING_MACHINE`、`AIR_CONDITIONING`、`PARKING`、`TV`、`HEATING`、`HOT_WATER`。可空。
`prohibitions`：`NO_SMOKING`、`NO_PETS`、`NO_PARTIES`。可空。
`cleaningNotes` 必须出现，可以是空字符串。
`areaSquareMeters` 可以不传或为 null。
`photoIds` 5 到 10 个，顺序即展示顺序，第一张是封面。
`stayRanges` 至少一段。晚数等于结束日减开始日。一段的结束日等于下一段的开始日不算重叠。今天可以做开始日。

服务端不补默认值。每次提交新建一行，不改已有房源，不写 Living Days。

### Response

```json
{ "code": 0, "message": "success", "data": { "id": "uuid", "status": "UNDER_REVIEW" } }
```

### Errors

| Code | HTTP | 何时 |
| ---- | ---- | ---- |
| 10400 | 400 | 名称为空或超长，地点名称、地址、清洁说明超长，未知设施或禁止项 |
| 23003 | 400 | 坐标缺失或超出范围 |
| 23004 | 400 | 详细地址为空 |
| 23005 | 400 | 房源类型非法 |
| 23006 | 400 | 面积不是大于 0 的数 |
| 23007 | 400 | 卧室、床位或容纳人数不合法 |
| 23009 | 400 | 照片少于 5 张 |
| 23017 | 400 | 照片多于 10 张，不创建房源 |
| 23010 | 400 | 没有日期段 |
| 23011 | 400 | 结束日不晚于开始日，或晚数与日期不符 |
| 23012 | 400 | 日期早于北京时间今天 |
| 23013 | 400 | 日期段重叠，含数据库排他约束冲突 |
| 23014 | 400 | 最少晚数小于 1，或最多晚数小于最少晚数 |
| 23015 | 404 | 照片不存在、不属于本人，或已经挂到别的房源 |
| 23016 | 400 | 时刻不是 `HH:mm` |
