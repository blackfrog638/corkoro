# 架构

[发布范围协议](publication.md)定义输入和授权，[CLI 契约](cli.md)定义调用方式。技术边界按[已采用的决策](decisions)演进，最新的细化决策优先。

## 三类位置

| 位置 | 内容 | 维护者 |
| --- | --- | --- |
| 用户 Vault | 原始文章、关于页、头像；一个配置文件内的发布清单、个人资料、友链或其文件路径、主题引用与设置 | 用户 / 插件 / 明确配置编辑命令 |
| Corkoro 工具仓库 | 发布核心、CLI、内置主题及渲染器、插件、人工测试数据 | 工具开发者 |
| Vault 外的输出目录 | 公开内容包、生成的 Astro 站点项目、静态网站与构建记录 | 生成器 |

用户不维护额外的站点源码项目。删除输出目录后，仅凭 Vault 输入、配置及固定版本的 Corkoro 可以重建；输出中不得存放唯一一份文章 ID、资料或主题设置。

## 数据流

```text
Obsidian / agent / 终端
       ↓ --config Vault/网站/corkoro.config.json
配置（含 publication.entries、site、theme）
       ↓ 显式文件引用
文章 + 关于页 + 头像等资源
       ↓ 解析、选择、依赖规划、校验
公开内容包（文章、站点页、公开资料和被引用资源）
       ↓ 公共渲染层 → Theme API v1 → 所选内置模板
生成的 Astro 站点项目 → 静态网站 → 显式 deploy

访客 → 评论组件 → Worker API → D1
管理员 / agent → 管理命令 → 审核记录
```

配置是唯一入口，不等于把 Markdown 长文或图片二进制塞进 JSON。发布清单、资料和设置内联。友链可内联或引用 Markdown 表格。关于页和头像是 Vault 中的独立文件，通过配置引用。工具读取普通文件，不依赖 Obsidian 进程。

## 模块职责

- `tools/cli`：读取显式配置并调用核心；init 创建配置，content 选文操作只编辑 publication.entries，site、comments 和 taxonomy 子命令分别更新网站资料与主题、评论地址和文章属性映射。
- `packages/publisher`：扫描线索、解析统一配置、确定文章和页面入口、分析资源、规划与执行生成。读取和写出使用适配边界，不导入 Obsidian API。
- `packages/content-contract`：统一配置（含清单、资料和主题设置）、公开内容包及诊断的类型与运行时校验。
- `apps/web`：提供内置主题与站点生成/渲染能力，读取已筛选的内容包，不读取私人 Vault。用户不修改这里的源码或生成站点的文件。
- `apps/obsidian-plugin`：编辑 Vault 内配置、选择文章、调用同一 CLI、展示结果；不复制构建规则。
- `apps/api`、`packages/api-contract`：动态业务及公开/管理数据边界，匿名评论审核约定不变。

## 路径与写入边界

配置、独立内容包和站点指针共用 publisher 的事务入口。扩展桌面平台时，由后端适配目标卷的锁和原子提交，上层沿用同一套发布选择、捕获和站点生成规则。已验证 Windows 本地固定 NTFS、Linux 本地 ext4 与 macOS 本地 APFS（两种大小写模式）。[跨平台事务决策](decisions/0015-cross-platform-cli.md)

配置可以位于 Vault 内，推荐 `网站/corkoro.config.json`，无需放进 `.obsidian`。配置字段的文件路径相对配置文件目录；文章 entry.source 相对 source.root；Markdown 正文的相对资源路径按正文文件目录解析。

输出必须在 Vault、附件根目录及配置文件之外，不能覆盖输入。配置文件本身及其完整内容不能进入公开资源包。关于页源文件只因 site.pages 显式声明而进入对应页面，不会自动成为文章。

inspect/check/plan/build 对所有输入只读；init 明确创建配置，content 仅更新对应命令授权的字段，保留其他区块。CLI 不修改文章、关于页和资源。桌面插件在作者勾选时通过 Obsidian 写指定布尔属性，再由 CLI 显式同步清单。合作写入者需从读取到提交串行化并检测版本冲突；手工编辑器/同步软件不得同时写同一配置。仅“复核后替换”无法保证零丢失。配置写锁使用规范路径槽位及稳定载体，锁忙立即拒绝；事务元数据位于排除公开的 .corkoro-state，详见 [配置事务协议](config-transactions.md)。

## 公开范围与主题

文章按 publication.entries 中 publish true 选择；站点页按 site.pages 中 publish true 选择；配置中填写的 profile 和 friends 是明确提供给网站展示的资料。两类页面的依赖都不自动公开其他笔记。文章列表和 RSS 默认只含文章，不包含关于页。

单配置的 site 与 theme 字段也要经运行时校验。文章和页面的 ID/路由需检查冲突；配置内只提取允许的公开资料，不拷贝整份 JSON。没有文章但有站点页、个人资料或友链时可以构建，完全没有内容时不回退全库构建。

构建工具时从 apps/web/src/themes 自动生成主题清单和模板注册表。默认包含 default 和 folio。公共层准备导航、摘要、地址与正文，内置模板通过 Theme API v1 取得展示数据。可以分享经过严格校验的主题 JSON。模板随工具发行，不加载外部代码或样式。见[主题开发指南](themes.md)、[职责划分](decisions/0030-theme-extension-boundaries.md)和[版本决策](decisions/0031-theme-api.md)。

主题与公共渲染职责、可选 site.address 地址契约见 [ADR 0010](decisions/0010-site-address-and-theme-boundaries.md)。地址校验及内容包传递、公共正文渲染与默认主题已实现；静态搜索已接入，完整 build CLI 已实现。

## 构建与部署

Corkoro 工具仓库不需要 GitHub Pages。用户将 build 产生的当前静态站点发布到自己的博客产物仓库，由该仓库的 Pages 托管。部署快照仅用于工具间交接文件字节，不能把快照 JSON 本身当作网站；详见 [ADR 0014](decisions/0014-deployment-snapshot.md)。

第二阶段已实现单文件公开内容包，规范化正文树与 base64 资源一起原子提交，见[内容包协议](content-bundle.md)及[决策 0009](decisions/0009-public-content-bundle.md)。网站库另消费公开内容包并生成 Astro 项目与静态网站，采用[单指针版本切换](decisions/0011-generated-site-publication.md)；完整 build 已按该边界实现。

build 只写指定输出，可生成内容包、Astro 项目和静态网站；任何手工修改产物都会在下次重建丢失。校验与渲染消费同一批捕获字节，输出先暂存后提交，不能直接破坏当前有效版本。提交前失败与提交后响应未知分别处理，文件系统保证需经实现验证；详见 [状态机](state-machine.md)。部署是另一项显式操作，区分上传、构建和真实部署完成。

工具仓库 CI 仅对人工样例执行回归，不推送博客或上传 Vault。原始配置可能包含未启用条目和本地路径，因此也不能原样上传为公开站点配置。

## 评论与订阅

访客或 GitHub 用户的评论、[正文批注](decisions/0037-article-annotations.md)和回复都进入 pending，管理员审核后公开。公开接口不含邮箱和内部审核字段；未验证邮箱不授予修改权限，也不自动订阅。身份、头像、引用和隐藏行为见[评论决策](decisions/0035-comment-identities-and-replies.md)。RSS 可静态生成；邮件订阅后续单独设计。MCP / Wrangler 仅供管理员和 agent 使用。
