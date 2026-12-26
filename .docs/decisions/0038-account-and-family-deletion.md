# 0038 删除家长账号和家庭

## 背景

家长需要能删除自己的账号、管理员能删除家庭，删掉的数据在数据库和对象存储里不留下。家长的账号由 Logto 管理：名字、邮箱和密码存在 Logto，本站只存 Logto 给的标识和家长的名字（决策 0029）。在 Logto 控制台或经 Management API 删除用户时，Logto 会发出 `User.Deleted` webhook，请求头 `logto-signature-sha-256` 携带使用 webhook signingKey 对原始请求体计算的 HMAC-SHA256 十六进制签名。

## 比较过的方案

- Logto 上的账号：只删本站的数据，Logto 的账号留着；先删 Logto 的账号，成功了再删本站的。
- 本站什么时候删：后端调管理 API，Logto 返回成功后在同一个请求里删；等 Logto 的 `User.Deleted` webhook 来了再删；两种都做。
- 调管理 API：Node 自带的 fetch；引入官方 SDK。
- Webhook 验签：开启 NestJS `rawBody: true`，用原始请求体字节流计算 HMAC-SHA256 并与 `logto-signature-sha-256` 做定长比较；用解析后再 `JSON.stringify` 的对象验签（不可靠）。
- 怎么删：当场在一个事务里真删；先标记待删，冷静期过后由定时任务真删。
- 谁能删家庭：只有管理员，随时能删；只有管理员，且家里只剩他一位家长；管理员发起、其他家长都同意。
- 家长删除账号的条件：不是任何家庭的管理员就能删。
- 控制台里直接删掉的管理员：管理员交给最早加入的家长；只剩他一位家长的家庭整个删掉。
- 开发机和测试里的 Logto 管理 API 和 webhook：仓库里写一个小的替身服务；测试里用 msw 拦截。

## 决定

- 家长删除账号时，后端先用 M2M 应用凭据（`LOGTO_M2M_APP_ID`、`LOGTO_M2M_APP_SECRET`）经 `POST <LOGTO_ENDPOINT>/oidc/token`（`grant_type=client_credentials`，`resource=<LOGTO_ENDPOINT>/api`，`scope=all`）换取 Management API 令牌，再调用 `DELETE <LOGTO_ENDPOINT>/api/users/<id>` 删除这个 Logto 用户；请求用 Node 自带的 fetch，接入放在 `apps/api/src/infrastructure/identity-provider/`。
- Logto 返回成功后，在同一个请求里用一个事务删掉这位家长在本站的数据，并清掉他的登录；Logto 返回失败就什么都不删。
- NestJS 启动时开启 `rawBody: true` 保存原始请求体。后端接收 `POST /api/webhooks/logto`，不要登录、不查 `Origin`，用 `LOGTO_WEBHOOK_SIGNING_KEY` 对原始请求体计算 HMAC-SHA256 并与请求头 `logto-signature-sha-256` 定长比较；验证不通过返回 401 `unauthenticated`。收到 `event === 'User.Deleted'` 后，按 `OIDC_ISSUER` 和 `data.id` 找到家长，在一个事务里删掉这位家长在本站的数据。找不到的用户（例如家长自己删时已经删过）直接返回成功，幂等；其他事件忽略并返回成功。
- 家长只有不是任何家庭的管理员时才能删除自己的账号：先把管理员设给别人，或者删掉只剩他的家庭。删掉时，他在各个家庭的成员关系、站内信和他发的加入申请一起删掉。
- 在 Logto 控制台里直接删掉、绕过了这个条件的家长：他是管理员、家里还有别的家长的家庭，管理员交给其余家长里最早加入的一位；只剩他一位家长的家庭整个删掉。
- 只有管理员能删除家庭，家里还有别的家长时也能删。在一个事务里当场删掉：家庭里的孩子（连同记住的设备、扫码登录链接、分派的书和学习记录）、家庭获取的书、解锁授权、加入申请和所有家长在这个家庭的成员关系；家长的账号留着；已领取的解锁钥匙清空 `claimed_family_id` 但保留 `claimed` 状态永不复用。
- 都是真删，不留待删标记，也没有冷静期；审计表里的记录不删（决策 0040），只剩编号。
- 环境变量：`LOGTO_ENDPOINT`、`LOGTO_M2M_APP_ID`（变量），`LOGTO_M2M_APP_SECRET`、`LOGTO_WEBHOOK_SIGNING_KEY`（密钥）。
- 开发机和测试里用仓库里的替身服务（`apps/api/test/support/logto-stub.ts`）代替 Logto Management API 和 webhook：它实现 `POST /oidc/token` 和 `DELETE /api/users/:id`，删除后计算正确的 `logto-signature-sha-256` 回调后端 `POST /api/webhooks/logto`。集成和端到端测试自己起它、测完关掉，`task dev` 也起它。

## 理由

- 账号由 Logto 管理，删账号必须同步删除 Logto 侧的名字、邮箱和密码；先删 Logto 成功再删本站数据，同时保留 Webhook 处理控制台直接删人的场景。
- 只用到两个标准 HTTP 接口，用 Node 自带 `fetch` 零新增依赖、易测试。
- 相对旧方案仅比对明文请求头密钥，Logto 的原始请求体 HMAC-SHA256 签名可防止请求体篡改，且不直接暴露共享密钥。
- 管理员规则、即时真删与不可篡改审计日志保持不变。

## 代价

- 后端持有带 `all` 权限的 M2M 密钥，泄漏后可管理整个 Logto 租户；需严格保管在环境密钥中。
- 删除账号与 Webhook 仍依赖 Logto 专有管理 API 和事件格式，再换身份服务时需重写 `identity-provider/` 与 webhook 控制器。
- Logto 删成功但本站事务失败时，需依赖 Logto Webhook 重试完成本站数据清理。

## 何时重新考虑

- Logto 支持更细粒度的 Management API 权限作用域（仅删除用户），可收窄 M2M 角色权限。
- 更换身份服务。

Last changed: #36 (2026-12-25)
