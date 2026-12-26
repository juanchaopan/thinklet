# 0029 家长登录

## 背景

家长需要开放注册，能通过邮箱密码和社交账号登录与找回密码（测试环境可接 Gmail，生产环境接微信网站扫码）。前端是静态文件，CSP 只允许连本站（`connect-src 'self'`、`form-action 'self'`）。REVIEW.md 要求不依赖专有接口。早期选用了 Authing，但其免费用户池限制较多（月活 10 人、管理配置多靠网页手工操作、webhook 无签名），在筹备国内低成本生产上线时决定整体切换到支持云托管和开源自建的 Logto。

## 比较过的方案

- 身份服务产品：Logto（测试用 Logto Cloud 免费档，生产同机部署开源 Logto OSS）；继续使用 Authing；本站自己实现注册/密码/找回密码与社交 OAuth。
- 流程在哪边跑：后端跑授权码加 PKCE，用 client secret 换令牌；前端单页应用自己和 Logto 换令牌，再带着令牌调后端。
- 后端的库：openid-client；Logto Node SDK；Passport 加 openid-client。
- 协议勾选策略：`ManualRegistrationOnly`（仅注册时必须手动勾选协议，登录沿用）；`Manual`（注册和每次登录都必须手动勾选）；`Automatic`（继续即同意）。
- 退出：登录时留下 Logto 的 ID 令牌，退出时作为 `id_token_hint` 交给 `end_session_endpoint`；只清掉本站的登录状态。

## 决定

- 家长身份服务整体切换为 **Logto**：测试环境使用 Logto Cloud 美国区免费租户（先开启「邮箱 + 密码」登录，自动化脚本同时支持配置 Google 连接器），生产环境在中国大陆服务器同机部署开源 Logto OSS（开启微信扫码与邮箱登录）。本站没有自己的登录页，产品主页上的「家长登录 / 注册」直接跳到 Logto 托管登录页。
- OIDC 授权码加 PKCE（S256），流程在后端跑，继续使用标准 `openid-client`。地址全部从 `OIDC_ISSUER`（`<LOGTO_ENDPOINT>/oidc`）的发现文档读出，代码里不写专有登录地址。
- 回调地址和退出后的返回地址都在本站地址 `APP_ORIGIN` 下，经过前端 `/api/*` 转发到后端。
- 跳到 Logto、从 Logto 跳回来、跳到 Logto 退出，都是整页跳转，不用表单提交。
- 后端从 ID 令牌里取家长的标识（`sub`）、邮箱和名字；本站用 issuer 加 `sub` 认出同一位家长。
- Logto 托管登录页默认简体中文（`zh-CN`），配置 `termsOfUseUrl`（`<APP_ORIGIN>/legal/terms`）与 `privacyPolicyUrl`（`<APP_ORIGIN>/legal/privacy`），协议勾选策略设为 `ManualRegistrationOnly`（注册时必须勾选，后续登录自动沿用；本站后端仍在每次登录回调时记录同意时间与当前协议版本）。
- 退出时清掉本站的登录状态，再跳到 Logto 的 `end_session_endpoint`，带上 ID 令牌作为 `id_token_hint`（登录时放在 HttpOnly cookie 里，见决策 0030），同时退出 Logto，退完回到产品主页。
- Logto 租户的应用、登录体验、协议链接、可选社交连接器与 Webhook 由 `tools/bin/setup-logto.ts` 经 Logto Management API 幂等自动配置。
- 在测试环境上用真的 Logto 走注册、密码登录和找回密码，不纳入自动化测试。

## 理由

- Logto 同时提供免费托管版（Logto Cloud，无 10 月活限制）和开源自建版（Logto OSS，MPL-2.0，可直接同机跑在生产服务器上，零额外账号年费），且支持标准 OIDC、完整 Management API 自动配置与 HMAC-SHA256 签名 Webhook，彻底摆脱手工配控制台和国内版实名限制。
- 流程在后端跑，令牌不进浏览器，浏览器只拿到 HttpOnly cookie；前端 CSP 不用放开 Logto 域名。
- `openid-client` 只走标准 OIDC 协议，从 Authing 切到 Logto 时核心登录/回调/退出流程几乎无需改动。
- `ManualRegistrationOnly` 既保证首次注册时家长显式勾选《用户协议》和《隐私政策》，又避免老用户每次重新登录都要重复打勾，同时后端每次回调都写最新同意版本。
- 退出时带 `id_token_hint` 是 OIDC 标准做法，Logto 与本地 `mock-oauth2-server` 均支持。

## 代价

- 家长登录依赖 Logto 的可用性；测试环境依赖 Logto Cloud 美国区，生产环境需要维护同机运行的 Logto OSS 容器与数据库。
- 托管页的外观只能在 Logto Sign-in Experience 允许的范围内定制。
- 真的 Logto 托管页流程没有自动化测试，需在切换和发版时人工验证一次。
- 每次登录和退出都要离开本站一下。

## 何时重新考虑

- 建生产环境，部署自建 Logto OSS 并接微信开放平台网站应用扫码登录（`#30`）。
- Logto Cloud 免费档额度不够用，或需要自定义更复杂的登录界面。

Last changed: #36 (2026-12-25)
