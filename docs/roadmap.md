# 开发计划

更新于 2026-12-13。这里记录已交付的范围和仍待决策的方向。操作步骤见[运行手册](runbook.md)，过去的实测范围见[验收记录](verification-history.md)。技术边界以已采用的[决策](decisions)为准。

## 已交付

| 领域 | 当前范围 | 依据 |
| --- | --- | --- |
| 外部输入与选文 | 扫描陌生 Vault、空清单初始化、手动选文、显式属性同步、稳定 ID 和版本受控的站点设置 | [发布范围](publication.md)、[配置事务](config-transactions.md) |
| 公开内容 | 引用诊断、附件校验、可解释计划和确定性内容包。引用不能扩大授权 | [内容包](content-bundle.md)、[引用规则](decisions/0008-readonly-reference-planning.md)、[图片与文字](decisions/0023-import-compatibility.md) |
| 网站 | 生成 Astro 项目和静态网站，提供内置主题、站点页、个人资料、友链、分类标签、Pagefind 搜索和配置地址后的 RSS | [站点实施记录](site-implementation-plan.md)、[文章属性](decisions/0021-article-details.md) |
| 发布 | 本地预览、差异核对、显式提交与推送、GitHub Pages 状态查询。上传和上线分开确认 | [快照](decisions/0014-deployment-snapshot.md)、[文章比较](decisions/0022-article-review.md) |
| 评论 | 独立公开与管理 Worker、D1、匿名待审、审核、隐藏、按文章开关、批量管理及本地 SQLite 备份与恢复 | [评论服务](../apps/api/README.md)、[环境边界](decisions/0026-comment-deployment.md) |
| 桌面 | 原生 Obsidian 工作台、文章筛选、网站资料编辑、发布核对、评论收件箱和可选提醒 | [交互设计](../apps/obsidian-plugin/DESIGN.md)、[用户手册](obsidian-plugin-guide.md)、[配套版本](decisions/0029-desktop-release.md) |

## 持续验证

Windows 本地固定 NTFS、Linux 本地 ext4 与 macOS 本地 APFS（两种大小写模式）共用一套回归。新卷类型需要单独验证事务和构建行为。见[平台记录](cross-platform-plan.md)和[运行手册](runbook.md#桌面平台实测范围)。

[有限模型](state-machine.md)只覆盖文中列出的状态与假设。真实 CLI、恢复后服务、站点渲染、安装包和工作台交互分别验收。生产资源、真实 Vault 和部署均需单独授权。

## 待决策方向

- 主题和应用扩展的接口及维护边界。当前仅支持内置 default 与配置项。
- 评论管理的后续体验和项目知识库的组织方式。
- 邮件订阅的服务商、用户确认、退订及发送频率。留言邮箱不自动订阅。
- 移动端支持、Obsidian 社区插件目录分发和开源许可。

这些方向尚未排期。暂不引入通用任务调度、任意 shell 任务或持久化构建计划。
