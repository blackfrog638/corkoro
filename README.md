# Corkoro

由外部 Markdown、资源和站点配置驱动的博客构建与发布工具。Obsidian 是一种内容来源，插件、agent 与终端通过同一套 CLI 使用核心能力。

## 当前状态

**桌面 CLI 已通过三平台本地构建与预览验收。** 支持 Windows 本地固定 NTFS、Linux 本地 ext4 和 macOS 本地 APFS（大小写敏感和不敏感）。系统依赖、命令和适用范围见[运行手册](docs/runbook.md)。

CLI 支持检查与选择内容、生成公开内容包、构建 Astro 站点与 Pagefind 索引，以及在本地预览。发布时，`deploy` 将快照提交到指定的本地博客分支，`upload:site` 推送核对过的提交，`status` 查询 GitHub Pages 部署记录。评论公开 HTTP 接口与数据层已在 Node 和本地 SQLite 验收，管理 CLI 支持列出、批准和拒绝待审评论，以及本地 SQLite 评论备份与恢复。Cloudflare 预览环境已通过真实 Worker/D1 的提交、审核与限流验收，并完成独立 D1 备份恢复演练。文章页可通过 site.commentsOrigin 启用评论列表和待审提交表单。

源码版 0.18.1 支持在选文旁[写批注](docs/runbook.md#正文批注)、[独立 Markdown 友链表和本地头像](docs/publication.md#关于页个人资料友链与默认主题)，支持多级分类、表格、删除线、数学公式和代码着色。原生博客工作台提供可筛选的文章列表、网站资料编辑器和可选的待审提醒，可在「博客」「文章」「评论」间切换，从笔记菜单进入预览，并核对整站变化。插件使用站点自己的评论服务地址和管理凭据，支持在 Obsidian 中审核、隐藏和恢复留言，按文章设置评论权限，并保存管理连接。运行 `pnpm run package:desktop` 打包，同一发行包中的插件与 CLI 配套使用。

**下载 [0.10.0 桌面发行包](https://github.com/blackfrog638/corkoro/releases/tag/obsidian-0.10.0)。** 包内附插件、配套 CLI 和图文手册。安装程序会为所选 Vault 配置运行路径。[安装步骤](tools/desktop/INSTALL.md)

已在 Windows 的 Obsidian 1.15.1 中用发行包从空库选文、预览并推送到已有 GitHub Pages 站点，核对了新文章上线、原网址下线和恢复后的搜索结果。[操作截图与验收记录](docs/obsidian-plugin-guide.md)

## 从这里开始

- [Obsidian 插件产品设计](apps/obsidian-plugin/DESIGN.md) · 在这里记录使用反馈、修改新版流程与界面
- [Agent 协作规则](AGENTS.md)
- [架构与模块边界](docs/architecture.md)
- [已采用的技术决策](docs/decisions)
- [外部输入与构建边界](docs/decisions/0002-external-input-build.md)
- [Vault 内单配置与纯生成站点](docs/decisions/0004-vault-config-generated-site.md)
- [发布范围协议](docs/publication.md)与[CLI 契约](docs/cli.md)
- [命令状态机、反例与证明边界](docs/state-machine.md)
- [七命令结果协议](docs/cli-protocol.md)与[配置事务规则](docs/config-transactions.md)
- [开发计划](docs/roadmap.md) · [当前待办](docs/roadmap.md#当前待办) · [历史验收记录](docs/verification-history.md)
- [本地开发和运维说明](docs/runbook.md)

## 目录

| 路径 | 职责 |
| --- | --- |
| `apps/web` | 内置主题与 Astro 站点生成/渲染器 |
| `apps/api` | Cloudflare Worker API，使用 D1 保存评论等数据 |
| `apps/obsidian-plugin` | Obsidian 的发布入口与结果展示 |
| `packages/publisher` | 配置解析、构建规划、内容处理与执行编排 |
| `packages/content-contract` | 配置、发布清单、内容包及诊断格式的运行时校验 |
| `packages/api-contract` | 公开接口与管理接口的数据约定 |
| `tools/cli` | 发布及管理命令入口 |
| `tests/fixtures/vault` | 人工编写的示例笔记，不放真实私人笔记 |
| `examples/site` | Vault 配置与四种人工场景的使用说明 |

CLI、发布核心、站点和 API 由根包统一编译。Obsidian 插件通过独立入口打包，共用 pnpm 锁文件。Node 开发版本固定为 .node-version。

## 输入与输出

真实文章、关于页、头像和配置保存在用户 Vault。一个 `corkoro.config.json` 内含发布清单、个人资料、友链及主题设置，通过 CLI `--config` 引用。配置路径字段相对配置目录，文章清单中的 source 相对源根目录。构建只读输入；init/content 可显式创建或修改指定配置。

Corkoro 提供 default 列表与 folio 文集两款内置主题，支持[自定义布局、排版与配色](docs/runbook.md#自定义网站主题)，可以在插件中分享和导入主题 JSON。源码构建会[自动识别新增的主题目录](docs/themes.md#贡献内置模板)。构建生成内容包、Astro 站点项目和静态网站，输出位于 Vault 外且可完全重建。用户无需维护或修改生成的站点项目；部署上传已生成的产物。Obsidian 插件收集配置、调用 CLI 和展示本地结果。依赖分析及发布规则在核心维护。人工测试样例和示例配置可以放在本仓库。

陌生 Vault 的目标流程为 `inspect → init → content add/list → check → plan → build → preview → deploy`。初始化不选择文章；文章只有配置的 publication.entries 中 `publish: true` 的条目进入构建；关于页通过 site.pages 显式选择，资料和友链直接写在 site 中。没有文章但有页面或资料也可构建。扫描到的公开属性只是候选线索。用户显式运行 `content sync` 或为指定配置、源目录和属性启用[桌面属性选文](docs/runbook.md#桌面属性选文)后，布尔属性才会同步到清单。单独构建不会自动同步，引用也不会公开其他笔记。

## 默认技术方向

Astro + TypeScript；本地构建，显式推送到博客仓库并查询 GitHub Pages，工具仓库的 GitHub Actions 只验证人工样例；Pagefind 搜索；Cloudflare Workers + D1 承载动态业务；官方 MCP / Wrangler 支持管理。React 仅在交互组件需要时引入。

文章评论支持访客留言、[可选的 GitHub 登录](docs/runbook.md#启用-github-评论登录)、头像选择、划词批注和回复。每次可在同一段内选取最多 120 个字符。留言、批注与回复均须审核后公开。桌面版会为配置了 `site.address` 的站点生成文章 RSS，读者可从页脚订阅。[配置示例](docs/runbook.md#站点地址准备)。邮件订阅仍在规划中。

文章支持可选的[分类与标签](docs/article-taxonomy.md)，启用方式见[操作手册](docs/runbook.md#文章分类与标签)。
