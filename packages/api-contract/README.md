# 评论数据契约

[评论契约](src/comments.ts)校验访客和已登录用户的提交、GitHub 授权码交换、公开评论和分页参数。提交包含稳定文章 ID 与正文，可选 parentId、avatar 和 email。访客另填显示名。登录用户的显示名和 GitHub ID 由服务端提供。两种身份均可手动填写联系邮箱，服务端不采用 GitHub 返回的邮箱。

公开记录包含文章 ID、评论 ID、显示名、正文和创建时间。可选字段有可见的同文父评论 parentId、头像选择 avatar 和 GitHub 数字 ID githubId。省略头像时展示首字。邮箱只作访客提供的联系信息。[备份契约](src/comment-backup.ts)接受 v1 至 v4。

库入口和迁移见 [评论存储](../../apps/api/README.md)。
