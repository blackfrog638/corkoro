# 评论服务

每个博客环境独立使用一份 D1。公开与管理 Worker 绑定同一份 DB。更新前备份，按序执行[全部 SQL 迁移](migrations)，再更新两端。环境配置、本地启动和恢复见[运行手册](../../docs/runbook.md#本地评论服务)。

## 公开入口

[src/worker.ts](src/worker.ts) 提供 GET 和 POST /comments。两种请求都先按稳定文章 ID 查询显式开关，记录缺失时才使用 COMMENT_ARTICLES。两个 Worker 要配置相同的默认列表。关闭后两种请求均返回 404，原留言保留。撤回文章不自动关闭评论。[文章权限决策](../../docs/decisions/0025-article-comment-access.md)

GET 接受 articleId、可选 after 和 limit，按 ID 升序分页。刷新应从第一页开始，以包含后来获批的早期留言。public_comments 只返回已批准且未隐藏记录的公开字段。POST 接受[契约](../../packages/api-contract/src/comments.ts)定义的 JSON，限制为 32 KiB。插入时再次检查文章权限，成功返回 202，初始状态固定为 pending。

COMMENT_SITE_ORIGIN 指定允许跨域访问的博客来源。COMMENT_LIMITER 在受信任的 Cloudflare 入口按 CF-Connecting-IP 限流。本地演练使用模拟绑定。

批注可附带 `annotation`，例如 `{"quote":"雨停了","block":0,"start":0}`。选文上限为 120 个 Unicode 码点。不能同时传 parentId。格式非法或超限返回 400。身份、限流、审核和隐藏规则与普通评论相同。公开与管理列表在有批注时返回该字段。服务端不持有文章，审核时需核对读者选文。即使文章已修改，公开接口仍保留已批准且未隐藏的选文。见[定位与撤回规则](../../docs/decisions/0037-article-annotations.md)。

可选 parentId 指向同一文章中仍公开的留言。父项不可回复时 POST 返回 409，文章关闭时返回 404。已获批的回复独立展示，父项隐藏后公开记录不再提供 parentId。头像只接受[共享契约](../../packages/api-contract/src/comments.ts)中的选项。

## GitHub 登录

按[运行手册](../../docs/runbook.md#启用-github-评论登录)设置 GITHUB_CLIENT_ID 和 GITHUB_CLIENT_SECRET。只有两者和站点来源都已配置时，GET /comments 才提供 githubClientId。以下接口由公开 Worker 提供。

- 从博客来源向 POST /auth/github 提交 JSON，字段为 code、verifier 和 redirectUri。使用独立的 IP 限流键。成功返回仅含 token 的对象，鉴权失败返回 401，限流返回 429，上游不可用返回 503。
- 使用 Authorization 请求头，以 Bearer 方式携带评论令牌。GET /comments 在会话有效时另返回 viewer，含 id 和 login。POST /comments 使用服务端会话提供的身份，拒绝客户端指定账号和显示名。会话无效返回 401，不自动降为访客。
- 从博客来源向 DELETE /auth/github 发送同一鉴权头可结束会话。登录或退出都无需携带 Cookie，公开与管理凭据不能混用。登录流程见[决策 0035](../../docs/decisions/0035-comment-identities-and-replies.md)。

## 管理入口

[src/admin.ts](src/admin.ts) 认证后提供待审、已公开和已隐藏队列，支持批准、拒绝、隐藏、恢复及单篇或批量权限操作。公开入口不挂载管理路由。管理凭据不进入网站配置和产物。见[管理员操作](../../docs/runbook.md#管理员审核评论)及[命令契约](../../docs/cli.md#评论管理命令)。
