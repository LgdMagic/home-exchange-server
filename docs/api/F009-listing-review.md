# F009 Listing Review API

OpenSpec Change：`add-admin-console`（`openspec/changes/add-admin-console/`）
对应能力：`listing-review`

房源发布见 F006。本文件是审核、交换页可见性和房主再交。

状态只能按这五步变：`UNDER_REVIEW → ONLINE`，`UNDER_REVIEW → REJECTED`，`ONLINE → UNLISTED`，`UNLISTED → ONLINE`，`REJECTED → UNDER_REVIEW`（仅房主再交）。其他组合是 `24211`，状态不变。

## 管理端

需要 `LISTINGS`。没有权限是 `24003`，状态不变。

| Method | Path | 作用 |
| ------ | ---- | ---- |
| GET | /admin/listings | 分页列表 |
| GET | /admin/listings/:id | 审核详情 |
| POST | /admin/listings/:id/approve | 审核中 → 已上线 |
| POST | /admin/listings/:id/reject | body `{ "reason": "..." }`，审核中 → 已拒绝 |
| POST | /admin/listings/:id/unlist | 已上线 → 已下架 |
| POST | /admin/listings/:id/relist | 已下架 → 已上线 |

列表筛选：`status`、`name`（子串）、`homeType`，以及 `page` / `pageSize`。响应 `{ list, total, page, pageSize }`。列表项只有 `id`、`name`、`homeType`、`status`、`createdAt`。

详情包含提交时的全部字段和按 `position` 排列的照片签名地址（10 分钟，0 是封面）。`REJECTED` 时带 `rejectionReason`，其他状态该字段为 null。不含房主手机号和身份证号。不存在是 `24202`。

拒绝原因去掉空格后必须非空，最长 500。空原因是 `24212`，状态不变。超长是 `10400`。

通过、拒绝、下架、再上架成功时返回 `{ id, status }`。

## 交换页

需要会员 access token。不要求实名或资料完成。未登录 401。

| Method | Path | 作用 |
| ------ | ---- | ---- |
| GET | /customer/exchange/listings | 只返回 `ONLINE`，分页 |
| GET | /customer/exchange/listings/:id | 只打开 `ONLINE`。其他状态 `24202` |

公开字段含名称、类型、面积、卧室、床位、容纳人数、照片签名地址、设施、入住和退房时刻、最少和最多晚数、日期段、禁止项、清洁说明、详细地址、地点名称、经纬度。不返回 `accountId`、手机号、姓名、身份证号。

列表项含封面、名称、地点、地址、坐标、可住人数和晚数。

## 申请

`POST /customer/exchange/listings/:id/applications`

```json
{ "checkInDate": "2026-11-27", "checkOutDate": "2026-11-29" }
```

资格：已登录、`VERIFIED`（否则 `23001`）、资料已完成（否则 `21003`）、申请人不是房主（否则 `24215`）。房源必须是 `ONLINE`，否则 `24213`。不存在是 `24202`。

| Code | HTTP | 何时 |
| ---- | ---- | ---- |
| 24216 | 400 | 入住日或退房日早于北京时间今天 |
| 24214 | 400 | 退房日不晚于入住日、晚数不在最少和最多之间，或不在同一段可交换日期内 |

成功插入一行，响应 `{ id, status: "PENDING" }`。不锁日期，不写 Living Days。同一段可以再次申请。

## 房主

需要会员 access token。

| Method | Path | 作用 |
| ------ | ---- | ---- |
| GET | /customer/home-listings | 自己的全部房源 |
| GET | /customer/home-listings/:id | 自己的详情。别人的 id 是 `24202` |
| PUT | /customer/home-listings/:id | body 与 F006 提交相同。只有 `REJECTED` 可以再交 |

列表含状态。只有 `REJECTED` 返回 `rejectionReason`。再交成功后状态变为 `UNDER_REVIEW`，原因变为 null，响应 `{ id, status: "UNDER_REVIEW" }`。校验失败不改状态，也不清原因。不是已拒绝时 `24217`。
