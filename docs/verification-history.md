# 历史验收记录

以下按当时的版本和环境保留实测结果。当前操作步骤以[运行手册](runbook.md)为准，桌面交互与截图另见[插件手册](obsidian-plugin-guide.md)。

## 自动识别主题目录（2026-12-14）

在 Windows 本地 NTFS 上复制 folio 为未加入 Git 的临时 aurora 主题，修改清单题签、显示名与样式。重新打包后核对 ZIP 含新模板，模拟宿主中的插件选项与 CLI 清单一致，插件不包含测试样式。用人工 Vault 构建零文章站点，首页含新标识、题签与样式。将临时目录移出源码后重新构建工具，旧配置的 check 返回退出码 2 并定位 theme.name，旧站点指针未变。另用隔离目录测试顺序、移除、无效版本、重复键、重名、无效默认值和缺失入口。

## 自定义网站主题（2026-12-14）

Windows 本地 NTFS，使用人工 Vault 和配套 CLI 对照 default 与 folio。检查带子路径的中文网址、选文、正文与附件、页面、分类标签、RSS、搜索页数和评论挂载 ID。未知主题接口版本退出 2，既有站点指针不变。旧式资料编辑、完整主题替换、版本冲突和重新选文通过真实 CLI 检查。

浏览器在 1280 px 和 390 px 检查两款主题的首页、文章、关于、友链、分类及标签页，页面宽度未溢出。另核对深色大字号文章、零文章主页。两款主题均从 Pagefind 搜索「书店」并跳转到对应子路径的中文文章。打包插件通过模拟 Obsidian 宿主调用真实 CLI 保存并重读。主题控件另在浏览器模拟宿主验证导入、导出、非法字段拒绝与跟随模板默认值。独立解压的桌面包通过安装、升级与失败回滚、选文、主题切换、构建和 HTTP 预览。上述测试使用人工数据，没有在原生 Obsidian 中执行交互验收。

## 早期 CLI 实现记录（2026-11-12 至 11-14）

2026-11-14 S5 进展：publisher 导出 captureContent(configPath, signal?)，返回只读捕获的公开 bundle、configVersion、outputDirectory、diagnostics；网站 buildSite 首参数可直接接收该 bundle。该入口已接入 build --config <file> [--json]，输出使用配置 output.directory。快照交接及后续单提交设计见 [决策 0012](decisions/0012-build-cli-snapshot-handoff.md)。

2026-11-12：可运行 inspect、init、content list/add/remove、含引用检查的 check 和只读 plan。comments 尚未实现，返回不支持。内容包 v1 已通过库入口实现转换与原子写出；2026-11-13 已增加最小 Astro 站点构建库，默认主题与搜索已实现，插件仍待开发。

## 站点与预览

S2 基础布局曾用人工样例在 1280px 和 390px 宽度检查首页、文章及导航，在移动宽度检查关于页和友链；图片可加载且无横向溢出。运行时 web.test.mjs 覆盖真实 Astro 构建、正文/属性转义、中文与 base 链接、Vault 离线、锁竞争、构建失败、取消、进程中断、非法产物和文件摘要验证。

S2 全量运行时测试 44 项通过；Unicode 组合字符路由回归先复现失败，再统一 NFC 修复。

2026-11-13：全量运行时 47 项通过，随后新增的零文档资料/友链用例与其余主题用例共 4 项单独通过，类型检查通过。真实 Astro 明暗样例构建成功；浏览器检查 1280px 桌面首页、390px 首页/文章/关于/友链，以及深色桌面首页。长代码仅在块内横向滚动，页面不横向溢出，图片加载正常，跳到正文后焦点为 main-content。

2026-11-14 S4 进展：网站库在 Astro 成功后、当前站点指针提交前生成 Pagefind 1.6.0 索引；索引进入同一静态文件摘要清单。仅逐条索引公开内容包中的文章和站点页正文，URL 复用 base/NFC 编码规则，不扫描 Vault、首页、资料或友链。零文档站点不生成索引。索引错误阻止新版本提交；取消在索引操作之间检查。已接入 Pagefind 官方组件，页面正文前提供可折叠搜索，无文档则隐藏。浏览器已验证中文“人工”“起步”、无结果提示、根路径与 /blog/ 结果跳转及 390px 无横向溢出；中文分词质量仅以人工样例验证，不承诺任意子串匹配。搜索在浏览器执行，无后端；禁用 JavaScript 时保留浏览导航。

2026-11-14 S5 验证：全量 50 项运行时测试通过。真实 CLI 在两个不同 cwd 使用同一绝对配置构建，核对 configVersion、buildId 与生成内容包；站点失败/取消/竞争及旧版本保持回归通过。

2026-11-14 preview 本地验收：51 项运行时测试、类型检查、有限模型检查通过。verify:sites 的四个人工场景通过，成功场景另通过 HTTP 核对每个真实 Astro/Pagefind 文件的摘要及脚本、SVG 类型。未重新做浏览器布局验收（本次无页面布局修改），未执行远端发布。

## 跨平台与持续集成

2026-11-14 本地实测：冻结锁安装、类型检查、有限模型、四种人工场景通过；运行时代码未变，沿用上一提交全量 50 项通过记录。YAML 解析及格式检查通过。此为推送前本地记录；远端结果见下一条验收记录。

2026-11-14 远端验收：[开发分支 CI](https://github.com/blackfrog638/corkoro/actions/runs/43599881122) 全部通过。首次运行发现 Windows 临时路径别名使两项故障注入未触发；测试目标改为 realpath 后通过，未削弱安全断言。

2026-11-18 本地验收使用 Node 26.13.0 和 pnpm 11.25.0。Windows 原生全量测试通过 60 项，跳过 1 项非 Windows 事务拒绝用例，有限模型和四种整站场景通过。WSL2 Ubuntu x86_64 在独立 Linux 临时目录完成冻结安装、类型检查与编译，当时的 cli.test.mjs 和 planning.test.mjs通过 14 项，跳过 10 项 Windows 专用用例。

2026-11-19 三平台真实事务、构建、预览、公开快照及有限模型验收见[四种环境的 CI 记录](https://github.com/blackfrog638/corkoro/actions/runs/44456391565)。macOS 任务先验证临时卷的实际大小写行为，再运行同一套 CLI。

## 0.6.2 的 GitHub Pages RSS 验收

在已有 Pages 验收站上，用桌面发行包配套的 CLI 发布了两篇人工文章。从**公开首页页脚**取得订阅地址 `/corkoro-obsidian-acceptance/feed/rss.xml`，下载该地址返回的 XML，用 .NET `SyndicationFeed` 读取条目，并逐个打开原文核对一级标题。

| 验收站版本 | 公开访问结果 |
| --- | --- |
| [首次发布](https://github.com/blackfrog638/corkoro-obsidian-acceptance/commit/0c9d4b1fc675ef4390954cd6d0181887e7fddb56) | 阅读组件读到《花园观察手记》和《河岸观察手记》。两篇原文均返回 HTTP 200，链接包含 Pages 项目子路径。 |
| [改名与撤回](https://github.com/blackfrog638/corkoro-obsidian-acceptance/commit/3d2fb1ce12a611a25be3b1f8da7d2cec529c331f) | 同一订阅地址只返回《花园观察手记：冬季篇》，GUID 仍为 `rss-garden`，原文网址保持不变。已撤回文章的原文网址返回 HTTP 404。 |

[恢复提交](https://github.com/blackfrog638/corkoro-obsidian-acceptance/commit/dddcd9cb36d5732b20a5feea3ef06d1222df0a3b) 的文件树与验收前的 `183bce92` 相同。恢复上线后，原首页和原文章 `acceptance/` 均返回 HTTP 200，响应正文的 SHA-256 与验收前逐项一致。两篇临时文章及临时订阅地址均返回 HTTP 404。

## 评论服务

2026-11-22 已从 corkoro-comments-preview 导出完整 SQL 并恢复到独立的 corkoro-comments-restore-test。源库继续服务原有 Worker。恢复配置仅供 Wrangler 管理数据库，未绑定到任何 Worker。此次演练保留恢复库与私有导出文件；恢复库也是含私有数据的副本。

2026-12-07 为 0.10.0 验收先导出预览 D1，将备份载入内存 SQLite，核对完整性、外键及 9 条评论。应用 0003_visibility 和 0004_article_access 后更新两个预览 Worker。通过 CLI 开放专用文章 fixture-release-0.10.0，公开接口提交样例 #10。实测待审不可见、批准可见、隐藏不可见、恢复后可见。关闭该样例文章后，公开查询返回 404。

## 桌面属性与文章比较

2026-12-05 在 Windows、Obsidian 1.15.1 的独立验收库中，用主干桌面包在 Bases 编辑两篇文章，用 CLI 增选和停用第二篇，在插件中查看计划并构建本地预览。共同标签篇数为 1 → 2 → 1，分类和链接随选择变化，两个索引均无私人标签。随后安装开发包，在插件中从关闭状态填写两项并保存，核对了磁盘配置。未部署。

Windows 人工库验证了本地分支和模拟线上响应，650 px 和 390 px 弹窗分别并排和上下显示换址。未对真实博客发起请求。
