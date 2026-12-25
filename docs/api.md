# API Documentation

API 总目录。每个 API 必须标注 Consumer（Admin / Client / Both），详情见对应的 `api/*.md` 文档。

本文档是已实现/已交付 API 契约的 Source of Truth，具体约定见 [`.cursor/rules/backend.md`](../.cursor/rules/backend.md) 第 43-48 节。

## Infra

| Method | Path    | Description                | Consumer | Status | Detail |
| ------ | ------- | -------------------------- | -------- | ------ | ------ |
| GET    | /health | 健康检查（含数据库连通性） | Infra    | DONE   | -      |

## F001 Customer Phone Login

OpenSpec Change: `add-customer-phone-login`（`openspec/changes/add-customer-phone-login/`）

| Method | Path                              | Description                          | Consumer | Status | Detail                           |
| ------ | --------------------------------- | ------------------------------------ | -------- | ------ | -------------------------------- |
| POST   | /customer/auth/sms-code           | 发送手机号登录验证码                 | Client   | DONE   | api/F001-customer-phone-login.md |
| POST   | /customer/auth/login/sms          | 手机号 + 验证码登录（登录即注册）    | Client   | DONE   | api/F001-customer-phone-login.md |
| POST   | /customer/auth/login/wechat-phone | 微信一键获取手机号登录（登录即注册） | Client   | DONE   | api/F001-customer-phone-login.md |

> ⚠️ 测试期说明：`AUTH_SMS_TEST_MODE=true` 时，验证码固定为 `999999`，不发送真实短信（腾讯云国际短信资质审批通过前的临时状态，见 design.md Decisions 第 6 条）。

## F002 Customer Profile Setup

OpenSpec Change: `add-customer-profile-setup`（`openspec/changes/add-customer-profile-setup/`）

全部接口需要登录（`Authorization: Bearer <accessToken>`）。

| Method | Path                                   | Description                          | Consumer | Status | Detail                             |
| ------ | -------------------------------------- | ------------------------------------ | -------- | ------ | ---------------------------------- |
| GET    | /customer/profile                      | 获取当前个人资料（含进度、脱敏展示） | Client   | DONE   | api/F002-customer-profile-setup.md |
| PUT    | /customer/profile/basic-info           | 提交基础信息（第 1 步）              | Client   | DONE   | api/F002-customer-profile-setup.md |
| PUT    | /customer/profile/lifestyle            | 提交我的生活方式（第 2 步）          | Client   | DONE   | api/F002-customer-profile-setup.md |
| PUT    | /customer/profile/accommodation-travel | 提交住宿偏好+旅行风格（第 3 步）     | Client   | DONE   | api/F002-customer-profile-setup.md |
| POST   | /customer/profile/complete             | 预览确认，标记资料完成（第 4 步）    | Client   | DONE   | api/F002-customer-profile-setup.md |
| POST   | /customer/account/avatar               | 上传头像到对象存储                    | Client   | DONE   | api/F002-customer-profile-setup.md |
| PUT    | /customer/account/wechat-identity      | 回填微信头像/昵称（小程序使用）      | Client   | DONE   | api/F002-customer-profile-setup.md |
| PATCH  | /customer/account/wechat-identity      | 同上，与 PUT 等价                    | Client   | DONE   | api/F002-customer-profile-setup.md |

> 实名信息的提交和查询见 F003。资料接口只读取已提交的姓名（脱敏）和出生日期，`realNameStatus` 为 `PENDING` 时表示待核验。

## F003 Customer Real Name Verification

OpenSpec Change: `add-customer-real-name-verification`（`openspec/changes/add-customer-real-name-verification/`）

全部接口需要登录（`Authorization: Bearer <accessToken>`）。

| Method | Path                             | Description                            | Consumer | Status | Detail                                      |
| ------ | -------------------------------- | -------------------------------------- | -------- | ------ | ------------------------------------------- |
| GET    | /customer/real-name-verification             | 查询是否已提交，以及正反面是否已上传           | Client   | DONE   | api/F003-customer-real-name-verification.md |
| GET    | /customer/real-name-verification/id-card-photo/access | 获取身份证照片的 10 分钟签名地址     | Client   | DONE   | api/F003-customer-real-name-verification.md |
| POST   | /customer/real-name-verification/id-card-photo | 上传身份证人像面或国徽面                       | Client   | DONE   | api/F003-customer-real-name-verification.md |
| POST   | /customer/real-name-verification             | 提交姓名、身份证号和已上传的正反面，记为待核验 | Client   | DONE   | api/F003-customer-real-name-verification.md |

## F004 Living Days

OpenSpec Change: `add-living-days`（`openspec/changes/add-living-days/`）

查询接口需要登录（`Authorization: Bearer <accessToken>`）。没有购买、充值或转让接口。结算不暴露给会员。

| Method | Path                  | Description                           | Consumer | Status | Detail                  |
| ------ | --------------------- | ------------------------------------- | -------- | ------ | ----------------------- |
| GET    | /customer/living-days | 查询 Living Days 余额和首次交换权益包 | Client   | DONE   | api/F004-living-days.md |

## F005 Home Feed

OpenSpec Change: `add-home-feed`（`openspec/changes/add-home-feed/`）

不需要登录。没有保存过运营配置时返回编排好的展示内容，保存后返回已发布内容。运营接口见 F012。

| Method | Path                | Description                             | Consumer | Status | Detail                |
| ------ | ------------------- | --------------------------------------- | -------- | ------ | --------------------- |
| GET    | /customer/home-feed | 首页今日推荐、灵感、故事、周末、Belong | Client   | DONE   | api/F005-home-feed.md |

## F006 Home Listing Publish

OpenSpec Change: `add-home-listing-publish`（`openspec/changes/add-home-listing-publish/`）

需要登录，并且已实名（`VERIFIED`）、个人资料已完成。

| Method | Path                              | Description                    | Consumer | Status | Detail                           |
| ------ | --------------------------------- | ------------------------------ | -------- | ------ | -------------------------------- |
| POST   | /customer/home-listing-photos     | 上传一张尚未挂接的房源照片     | Client   | DONE   | api/F006-home-listing-publish.md |
| DELETE | /customer/home-listing-photos/:photoId | 删除自己尚未挂接的照片    | Client   | DONE   | api/F006-home-listing-publish.md |
| POST   | /customer/home-listings           | 提交房源，进入审核中           | Client   | DONE   | api/F006-home-listing-publish.md |

## F007 Admin Operator Access

OpenSpec Change: `add-admin-console`（`openspec/changes/add-admin-console/`）

运营登录名和密码。会员 token 与运营 token 不能互用。

| Method | Path                              | Description              | Consumer | Status | Detail                              |
| ------ | --------------------------------- | ------------------------ | -------- | ------ | ----------------------------------- |
| POST   | /admin/auth/login                 | 运营登录                 | Admin    | DONE   | api/F007-admin-operator-access.md   |
| GET    | /admin/auth/me                    | 当前运营账号和菜单       | Admin    | DONE   | api/F007-admin-operator-access.md   |
| GET    | /admin/operators                  | 运营账号列表             | Admin    | DONE   | api/F007-admin-operator-access.md   |
| POST   | /admin/operators                  | 创建运营账号             | Admin    | DONE   | api/F007-admin-operator-access.md   |
| PUT    | /admin/operators/:id/menus        | 替换菜单权限             | Admin    | DONE   | api/F007-admin-operator-access.md   |
| PUT    | /admin/operators/:id/password     | 重置密码                 | Admin    | DONE   | api/F007-admin-operator-access.md   |
| POST   | /admin/operators/:id/disable      | 禁用运营账号             | Admin    | DONE   | api/F007-admin-operator-access.md   |
| POST   | /admin/operators/:id/enable       | 启用运营账号             | Admin    | DONE   | api/F007-admin-operator-access.md   |

## F008 Admin Member Directory

OpenSpec Change: `add-admin-console`（`openspec/changes/add-admin-console/`）

需要 `MEMBERS`。列表脱敏，详情含完整手机号和身份证号。

| Method | Path                         | Description          | Consumer | Status | Detail                               |
| ------ | ---------------------------- | -------------------- | -------- | ------ | ------------------------------------ |
| GET    | /admin/members               | 会员列表             | Admin    | DONE   | api/F008-admin-member-directory.md   |
| GET    | /admin/members/:accountId    | 会员详情             | Admin    | DONE   | api/F008-admin-member-directory.md   |

## F009 Listing Review

OpenSpec Change: `add-admin-console`（`openspec/changes/add-admin-console/`）

审核、已上线房源对其他会员可见、申请，以及房主查看和再交。

| Method | Path                                              | Description                    | Consumer | Status | Detail                    |
| ------ | ------------------------------------------------- | ------------------------------ | -------- | ------ | ------------------------- |
| GET    | /admin/listings                                   | 房源审核列表                   | Admin    | DONE   | api/F009-listing-review.md |
| GET    | /admin/listings/:id                               | 房源审核详情                   | Admin    | DONE   | api/F009-listing-review.md |
| POST   | /admin/listings/:id/approve                       | 审核通过并上线                 | Admin    | DONE   | api/F009-listing-review.md |
| POST   | /admin/listings/:id/reject                        | 拒绝                           | Admin    | DONE   | api/F009-listing-review.md |
| POST   | /admin/listings/:id/unlist                        | 下架                           | Admin    | DONE   | api/F009-listing-review.md |
| POST   | /admin/listings/:id/relist                        | 再上架                         | Admin    | DONE   | api/F009-listing-review.md |
| GET    | /customer/exchange/listings                       | 已上线房源列表                 | Client   | DONE   | api/F009-listing-review.md |
| GET    | /customer/exchange/listings/:id                   | 已上线房源详情                 | Client   | DONE   | api/F009-listing-review.md |
| POST   | /customer/exchange/listings/:id/applications      | 申请交换，只记录待处理         | Client   | DONE   | api/F009-listing-review.md |
| GET    | /customer/home-listings                           | 房主自己的房源                 | Client   | DONE   | api/F009-listing-review.md |
| GET    | /customer/home-listings/:id                       | 房主自己的房源详情             | Client   | DONE   | api/F009-listing-review.md |
| PUT    | /customer/home-listings/:id                       | 已拒绝房源修改后再交           | Client   | DONE   | api/F009-listing-review.md |

## F011 WeChat Pay

服务费支付架子。会员下单接口尚未开放，目前只有微信服务器回调。

| Method | Path                         | Description          | Consumer | Status      | Detail                 |
| ------ | ---------------------------- | -------------------- | -------- | ----------- | ---------------------- |
| POST   | /payments/wechat/notify      | 微信支付结果通知     | WeChat   | IN_PROGRESS | api/F011-wechat-pay.md |

## F012 Home Feed Operations

OpenSpec Change: `add-home-feed-operations`（`openspec/changes/add-home-feed-operations/`）

需要运营登录，并且有 `HOME_FEED` 菜单。保存后立刻成为 `GET /customer/home-feed` 的内容。

| Method | Path                      | Description                          | Consumer | Status      | Detail                            |
| ------ | ------------------------- | ------------------------------------ | -------- | ----------- | --------------------------------- |
| GET    | /admin/home-feed          | 当前线上首页；没保存过则是示例       | Admin    | DONE   | api/F012-home-feed-operations.md  |
| PUT    | /admin/home-feed          | 整份替换线上首页                     | Admin    | DONE   | api/F012-home-feed-operations.md  |
| POST   | /admin/home-feed/images   | 上传首页图片，返回公开 CDN 地址      | Admin    | DONE   | api/F012-home-feed-operations.md  |

## F013 City Management

OpenSpec Change: `add-city-management`（`openspec/changes/add-city-management/`）

需要运营登录，并且有 `CITIES` 菜单。城市按房源手选省和市得到的 `city_id` 聚合，不手动新增。

| Method | Path                        | Description                          | Consumer | Status | Detail                            |
| ------ | --------------------------- | ------------------------------------ | -------- | ------ | --------------------------------- |
| GET    | /admin/cities               | 分页列出有房源的城市                 | Admin    | DONE   | api/F013-city-management.md       |
| GET    | /admin/cities/:cityId       | 城市详情                             | Admin    | DONE   | api/F013-city-management.md       |
| GET    | /admin/cities/:cityId/listings | 该城市下的房源分页                | Admin    | DONE   | api/F013-city-management.md       |
| PUT    | /admin/cities/:cityId       | 保存封面图、描述、精选标记           | Admin    | DONE   | api/F013-city-management.md       |
| POST   | /admin/cities/images        | 上传城市封面图，返回公开 CDN 地址    | Admin    | DONE   | api/F013-city-management.md       |

## F014 Explore Feed

OpenSpec Change: `add-explore-feed`（`openspec/changes/add-explore-feed/`）

不需要登录。没有保存过运营配置时不返回发现可交换的家，当地人的日常 / Stiry / Weekend 条目为 `null`。运营接口见 F015。

| Method | Path                     | Description                          | Consumer | Status | Detail                      |
| ------ | ------------------------ | ------------------------------------ | -------- | ------ | --------------------------- |
| GET    | /customer/explore-feed   | 探索页整页内容                       | Client   | DONE   | api/F014-explore-feed.md    |

## F015 Explore Feed Operations

OpenSpec Change: `add-explore-feed`（`openspec/changes/add-explore-feed/`）

需要运营登录，并且有 `EXPLORE_FEED` 菜单。保存后立刻成为 `GET /customer/explore-feed` 的当地人的日常、真实交换故事和发现可交换的家。

| Method | Path                           | Description                          | Consumer | Status | Detail                                |
| ------ | ------------------------------ | ------------------------------------ | -------- | ------ | ------------------------------------- |
| GET    | /admin/explore-feed            | 当前探索运营配置；没保存过是空表单   | Admin    | DONE   | api/F015-explore-feed-operations.md   |
| PUT    | /admin/explore-feed            | 整份替换当地人的日常、故事和房源     | Admin    | DONE   | api/F015-explore-feed-operations.md   |
| POST   | /admin/explore-feed/images     | 上传当地人的日常 / Stiry 封面        | Admin    | DONE   | api/F015-explore-feed-operations.md   |
| GET    | /admin/explore-feed/listings   | 搜索已上线房源，供选择器             | Admin    | DONE   | api/F015-explore-feed-operations.md   |
| GET    | /admin/explore-feed/cities     | 列出已有房源的城市                   | Admin    | DONE   | api/F015-explore-feed-operations.md   |

## F016 Explore Cities

OpenSpec Change: `add-explore-city-list`（`openspec/changes/add-explore-city-list/`）

不需要登录。只返回至少有一套已上线房源的城市。精选、封面、描述来自城市管理。正在搜索时不返回精选段。

| Method | Path                         | Description                          | Consumer | Status | Detail                         |
| ------ | ---------------------------- | ------------------------------------ | -------- | ------ | ------------------------------ |
| GET    | /customer/explore-cities     | 探索全部城市：精选 + 其余 / 名称搜索 | Client   | DONE   | api/F016-explore-cities.md     |

<!--
后续新增 API 时，按能力/模块分组追加表格，例如：

## F002 Xxx

| Method | Path | Description | Consumer | Status | Detail |
|---|---|---|---|---|---|
| POST | /api/xxx | Xxx | Client | IN_PROGRESS | api/F002-xxx.md |
-->
