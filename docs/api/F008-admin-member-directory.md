# F008 Admin Member Directory API

OpenSpec Change：`add-admin-console`（`openspec/changes/add-admin-console/`）
对应能力：`admin-member-directory`

需要运营 access token，并且有 `MEMBERS`。没有权限是 `24003`，不返回会员数据。

## GET /admin/members

筛选都可选，未传不参与。多个条件同时满足，作用在全量数据上。

| 参数 | 含义 |
| ---- | ---- |
| phone | 手机号子串 |
| nickname | 昵称子串，英文不区分大小写 |
| realNameVerified | `true` 只留 `VERIFIED`。`false` 留没有实名记录或状态不是 `VERIFIED` 的会员。`PENDING` 不算已实名 |
| profileCompleted | `true` 要求资料完成时间非空 |
| page | 从 1 开始，默认 1 |
| pageSize | 默认 20，最大 100 |

按 `createdAt` 倒序。

### Response

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "list": [
      {
        "accountId": "uuid",
        "nickname": "阿青",
        "countryCode": "+86",
        "phoneNumber": "138****8000",
        "realName": "张*",
        "realNameVerified": true,
        "profileCompleted": true
      }
    ],
    "total": 1,
    "page": 1,
    "pageSize": 20
  }
}
```

未提交实名时 `realName` 为 null。列表没有完整手机号、身份证号和证件照地址。

## GET /admin/members/:accountId

返回完整区号、手机号、昵称、头像。实名记录存在时，`realName` 里有完整姓名、解密后的身份证号、出生日期、状态，以及人像面和国徽面的 10 分钟签名地址。没上传或未配置对象存储时地址为 null。没有实名记录时 `realName` 为 null。

`profile` 是已填写的个人资料字段。没有资料行时 `profile` 为 null，`profileCompleted` 为 false。

会员不存在：`24101`，HTTP 404。解密失败：500，不把密文返回，也不写入日志。

C 端 `GET /customer/real-name-verification/id-card-photo/access` 只签发当前会员自己的地址。传入别人的 `accountId` 时按未上传处理，`frontUrl` 和 `backUrl` 都是 null。
