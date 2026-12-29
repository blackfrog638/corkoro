# 开发计划

更新于 2026-12-20。操作步骤见[运行手册](runbook.md)，过去的实测范围见[验收记录](verification-history.md)。技术边界以已采用的[决策](decisions)为准。

## 当前待办

### 新主题设计

- [ ] 结合作者反馈确认文集主题的最终视觉方向。folio 已作为第二款内置模板用于接口验证，后续视觉调整继续复用[主题验收场景](themes.md#兼容性检查)。

### 扩展应用接入

按[核心、主题与扩展的职责](decisions/0030-theme-extension-boundaries.md)分三步验证。下列应用是候选样例，具体产品范围待定。

- [ ] 用 Web 小游戏验证独立页面、导航、路由冲突和资源隔离。切换主题后原地址仍可访问。
- [ ] 用音乐播放器验证组件插槽。明确主题缺少目标位置时如何提供替代位置或提示不兼容。
- [ ] 用匿名问答验证需要后端的扩展。先明确提问、审核、回复和公开规则，再设计管理授权、独立部署、数据迁移与停用后的数据保留。

### 完善评论功能

- [ ] 对照[文章页评论](runbook.md#文章页启用评论)和[评论工作台](../apps/obsidian-plugin/DESIGN.md)，分别收集访客提交、等待审核和博主管理时遇到的问题，确定下一轮改进范围。
- [ ] 在独立预览环境用专用 GitHub OAuth App 验收真实授权、取消、回调、退出和头像加载，复核带路径前缀的站点。操作见[登录配置](runbook.md#启用-github-评论登录)。

### 项目 Wiki

- [ ] 按站点作者、运维人员和贡献者整理入口，分别串起安装到首次发布、评论服务部署与恢复、架构与本地验证。主题和扩展开发指南待接口稳定后加入。
- [ ] 确定 Wiki 承载位置和更新责任。操作步骤、契约和历史验收直接链接仓库原文，避免维护多份版本。用首次发布流程检查入口是否完整。

## 已交付

| 领域 | 当前范围 | 依据 |
| --- | --- | --- |
| 外部输入与选文 | 扫描陌生 Vault、空清单初始化、手动选文、显式属性同步、稳定 ID 和版本受控的站点设置 | [发布范围](publication.md)、[配置事务](config-transactions.md) |
| 公开内容 | 引用诊断、附件校验、可解释计划和确定性内容包。引用不能扩大授权 | [内容包](content-bundle.md)、[引用规则](decisions/0008-readonly-reference-planning.md)、[图片与文字](decisions/0023-import-compatibility.md) |
| 网站 | 生成 Astro 项目和静态网站，提供内置主题、站点页、个人资料、友链、分类标签、Pagefind 搜索和配置地址后的 RSS | [站点实施记录](site-implementation-plan.md)、[文章属性](decisions/0021-article-details.md) |
| 用户自定义主题 | 共用 Theme API v1 的 default 和 folio，支持在 Vault 配置或插件中切换模板、自定义排版与配色、导入和分享严格校验的 JSON 预设。旧配置继续使用 default，构建时自动识别独立主题目录 | [操作](runbook.md#自定义网站主题)、[开发指南与兼容性检查](themes.md)、[决策](decisions/0031-theme-api.md) |
| 发布 | 本地预览、差异核对、显式提交与推送、GitHub Pages 状态查询。上传和上线分开确认 | [快照](decisions/0014-deployment-snapshot.md)、[文章比较](decisions/0022-article-review.md) |
| 评论 | 独立公开与管理 Worker、D1、访客与 GitHub 登录、头像选择、[正文批注](decisions/0037-article-annotations.md)、待审回复、审核、隐藏、按文章开关、批量管理及本地 SQLite 备份与恢复 | [评论服务](../apps/api/README.md)、[环境边界](decisions/0026-comment-deployment.md) |
| 桌面 | 原生 Obsidian 工作台、文章筛选、网站资料编辑、发布核对、评论收件箱和可选提醒 | [交互设计](../apps/obsidian-plugin/DESIGN.md)、[用户手册](obsidian-plugin-guide.md)、[配套版本](decisions/0029-desktop-release.md) |

## 持续验证

Windows 本地固定 NTFS、Linux 本地 ext4 与 macOS 本地 APFS（两种大小写模式）共用一套回归。新卷类型需要单独验证事务和构建行为。见[平台记录](cross-platform-plan.md)和[运行手册](runbook.md#桌面平台实测范围)。

[有限模型](state-machine.md)只覆盖文中列出的状态与假设。真实 CLI、恢复后服务、站点渲染、安装包和工作台交互分别验收。生产资源、真实 Vault 和部署均需单独授权。

## 待决策方向

- 外部主题包采用哪种模板语言，如何隔离代码、管理资源和版本，以及是否开放第三方设置控件声明。当前可分享 JSON 预设，新增模板随工具审查和发行。
- 扩展如何声明权限和兼容版本，缺少依赖时如何处理，动态服务由谁部署与维护。
- 邮件订阅的服务商、用户确认、退订及发送频率。留言邮箱不自动订阅。
- 移动端支持、Obsidian 社区插件目录分发和开源许可。

这些方向尚未排期。暂不引入通用任务调度、任意 shell 任务或持久化构建计划。
