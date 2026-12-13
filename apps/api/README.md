# 评论服务

每个博客环境独立使用一份 D1。公开与管理 Worker 绑定同一份 DB。更新前备份，按序执行[全部 SQL 迁移](migrations)，再更新两端。环境配置、本地启动和恢复见[运行手册](../../docs/runbook.md#本地评论服务)。

## 公开入口

[src/worker.ts](src/worker.ts) 提供 GET 和 POST /comments。两种请求都先按稳定文章 ID 查询显式开关，记录缺失时才使用 COMMENT_ARTICLES。两个 Worker 要配置相同的默认列表。关闭后两种请求均返回 404，原留言保留。撤回文章不自动关闭评论。[文章权限决策](../../docs/decisions/0025-article-comment-access.md)

GET 接受 articleId、可选 after 和 limit，按 ID 升序分页。刷新应从第一页开始，以包含后来获批的早期留言。public_comments 只返回已批准且未隐藏记录的公开字段。POST 接受[契约](../../packages/api-contract/src/comments.ts)定义的 JSON，限制为 32 KiB。插入时再次检查文章权限，成功返回 202，初始状态固定为 pending。

COMMENT_SITE_ORIGIN 指定允许跨域访问的博客来源。COMMENT_LIMITER 在受信任的 Cloudflare 入口按 CF-Connecting-IP 限流。本地演练使用模拟绑定。

## 管理入口

[src/admin.ts](src/admin.ts) 认证后提供待审、已公开和已隐藏队列，支持批准、拒绝、隐藏、恢复及单篇或批量权限操作。公开入口不挂载管理路由。管理凭据不进入网站配置和产物。见[管理员操作](../../docs/runbook.md#管理员审核评论)及[命令契约](../../docs/cli.md#评论管理命令)。
