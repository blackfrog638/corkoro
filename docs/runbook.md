# 开发与运维

这里维护当前操作步骤。命令和返回值以[CLI 契约](cli.md)为准，过往测试范围、平台和版本见[历史验收记录](verification-history.md)。[桌面用户手册](obsidian-plugin-guide.md)提供从空库到发布的图文步骤。

## 英文提交规范

手写 Git 提交统一使用英文 Conventional Commits。标题采用 `type(scope): summary`，冒号后留一个空格。类型和范围用小写英文，摘要用动词原形开头，简明说明改动，末尾不加句号。需要补充原因、兼容性或迁移步骤时，空一行再写英文正文。

按改动目的选择类型。新增能力用 `feat`，修复缺陷用 `fix`，文档用 `docs`，测试用 `test`，重构用 `refactor`，构建和持续集成分别用 `build`、`ci`。范围写主要受影响的模块或主题，例如 `web`、`obsidian`、`publisher`、`roadmap` 和 `workflow`。不兼容变更在右括号后加 `!`，正文说明迁移方法。

```text
feat(web): discover bundled themes from source directories at build time
fix(publisher): classify concurrent initialization errors correctly
docs(workflow): standardize English commit messages
```

提交前核对暂存内容与标题是否一致。提交后用 `git log -1 --format=%B` 复查标题和正文。合并时若手写合并或压缩提交消息，也沿用此格式。

## 本地开发与验证

开发运行版本固定 Node 26.13.0（.node-version），pnpm 11.25.0。package.json 的 Node 范围兼容 pnpm 自身携带的 24.22.1；运行 `pnpm exec node --version` 可核对真正执行脚本的 Node。依赖精确固定并提交 pnpm-lock.yaml；无须真实 Vault 或云凭据。

```powershell
pnpm install --frozen-lockfile
pnpm run build
pnpm run typecheck
pnpm run format:check
pnpm run verify:docs
pnpm test
pnpm run verify:model
```

build 编译 TypeScript 并复制 Windows 和 POSIX 事务辅助脚本、核对并复制 SQL 迁移到 dist；test 先构建，再运行真实测试。有限状态模型是另一项验证，不能代替运行时测试。三平台的 CI 任务均执行真实入口验收。

检查范围见[CI 与本地回归](#ci-与本地回归)。

## 桌面平台实测范围

| 平台与目标卷 | 只读 CLI | 配置、独立内容包和站点指针写入 | 整站构建与预览 |
| --- | --- | --- | --- |
| Windows，本地固定 NTFS | 已验证 | 已验证，使用 Windows PowerShell/.NET | 已在 Windows CI 验证 |
| Linux，本地 ext4 | 运行全量验收 | 系统 Python 3、findmnt、flock 与 renameat2 | 运行四种整站场景 |
| macOS，本地 APFS | 运行全量验收 | 系统 Python 3、diskutil、flock 与 renameatx_np | 在 APFS 和大小写敏感 APFS 卷运行整站验收 |

三平台执行 `pnpm test`、`pnpm run verify:model` 和 `pnpm run verify:sites`。macOS CI 为两种大小写模式分别挂载临时卷。请从仓库根先运行 `pnpm install --frozen-lockfile`。验收只使用临时目录中的人工 Vault。[CI 运行记录](https://github.com/blackfrog638/corkoro/actions/workflows/ci.yml)

POSIX 写入依赖 /usr/bin/python3 及上述系统工具。POSIX 后端以 0600 创建候选文件及锁载体。替换已有配置时沿用属主、属组、普通权限位及访问 ACL，例如 0640 的共享配置更新后仍为 0640。无法复制访问权限时在提交前报错。缺少 findmnt 时返回 TRANSACTION_UNSUPPORTED。Linux 拒绝开启目录 casefold 的 ext4。网络共享、其它文件系统和缺少所需原语的环境不属于支持范围。持锁进程终止后可重新调用；提交响应未知时先重读配置或站点指针。

## 桌面发行包

在仓库根运行 `pnpm run package:desktop`（打包机需要 Python 3），得到 `dist/corkoro-desktop-<插件版本>.zip`。[桌面契约](../packages/content-contract/src/desktop.ts)统一定义发行版本。插件、CLI 和安装包必须同版。变更后重新运行完整打包命令，用 `pnpm --silent corkoro --version` 核对。压缩包包含已编译 CLI、原生事务助手、数据库迁移、插件及带截图的手册。用户端在解压目录安装锁定的生产依赖，再用 `node install.mjs` 安装到选定的 Vault。使用当前源码打出的包升级已有库时，关闭该库，在新版解压目录运行 `pnpm install --prod --frozen-lockfile` 和 `node install.mjs --upgrade "库路径" [配置目录名]`。重复升级和切换失败回滚由发行包 smoke 测试覆盖。[发行包安装步骤](../tools/desktop/INSTALL.md)

## Obsidian 桌面插件

从侧边栏或「打开博客面板」命令进入原生标签页。在「文章 → 添加文章」搜索笔记并勾选，回到「博客」点「本地预览」。笔记文件菜单提供选文、文章预览和评论入口，编辑器命令为「管理当前笔记的发布」。按站点设置连接后，在「评论」处理留言。推送成功后自动查询 Pages，待定时每隔 15 秒再查，最多追加 8 次。关闭标签页会停止部署轮询，可重开后手动核对。

在「建站与连接 → 编辑网站资料」维护名称、地址、资料、链接及[网站主题](#自定义网站主题)。保存会调用带版本的 `content site`。在「评论 → 评论权限」点「查询全部权限」读取文章状态与公开评论数。批量修改需要配套的管理服务和 `comments articles`。自动检查默认关闭，在设置开启后即使关闭工作台仍按 5、15、30 或 60 分钟的间隔查询。重新保存管理连接后需再次启用。见 [CLI 参数](cli.md#编辑网站资料)。

从仓库根运行 `pnpm run build` 和 `pnpm run build:obsidian`。后者会运行 `pnpm run typecheck:obsidian` 并将插件安装文件写到 `apps/obsidian-plugin/dist/corkoro`。`pnpm run verify:obsidian` 同时构建 CLI 和插件，验证独立加载、工作台选文、计划、预览和异步操作。CI 另用隔离 Vault 验证桌面包首装、升级、站点资料保存与首页内容。源码安装和本地回归步骤见[插件开发说明](../apps/obsidian-plugin/README.md)。发行包首装、公开网址与站内搜索的验收结果见[图文使用手册](obsidian-plugin-guide.md)。

插件使用配套 CLI 和用户指定的本地 Node。用户显式启动的预览服务会在插件停止预览、卸载或父进程退出时关闭。面板通过配套 CLI 提交和推送。

查看发布差异时，在插件设置填写博客仓库本地目录和已有发布分支。在「博客」点「核对并发布」自动构建并比较。也可以展开「检查、发布计划与高级工具」，点「查看发布差异」复核已有构建。它调用 `pnpm corkoro compare-site --out-dir <目录> --repo <本地仓库根目录> --branch <分支> --json`，读取当前构建和该本地分支。核对新增、更新和「本次移除」，同时检查保留、未变化及冲突文件。用新 Vault 发布到已有站点时，「本次移除」可能包含旧文章及其资源，确认推送并完成 Pages 部署后，旧网址才会下线。核对差异后点击「确认并提交到本地分支」。目标分支须未被任何工作区检出。面板显示基准提交、新提交和快照标识，设置 GitHub 地址后可直接在面板确认推送、查询 Pages 状态。设置页的「测试连接」先检查桌面协议和发行版本，再扫描 Vault。推送结果未知时在博客面板点「核对推送状态」。首次连接和重试步骤见[插件使用指南](obsidian-plugin-guide.md)。

## 自定义网站主题

开发者按[主题目录规范](themes.md#贡献内置模板)添加或移除源码目录后运行 `pnpm run package:desktop`。清单与模板会在编译前自动生成。更新配套插件和 CLI 后再打开网站资料。桌面端不会扫描 Vault 中的代码。

1. 在 Obsidian 打开「建站与连接 → 编辑网站资料」。切换前可先在「分享与导入主题」生成 JSON，复制留存。只分享主题对象，网站设置和首页题签会随站点公开。
2. 选择 default 列表、folio 文集或 dawn 晨曦，展开「自定义布局与排版」调整。切换模板保留已填写的值，包括强调色。想采用新模板的整套默认值，点「恢复本主题默认值」。也可以粘贴[示例预设](../examples/site/folio.theme.json)的内容并点「应用到表单」。导入失败时表单保持原样。
3. 核对题签、配色、字号等选项后点「保存网站资料」。CLI 使用打开表单时的配置版本，发生冲突或结果不明时重新打开核对。保存后点「本地预览」重新构建，旧预览不会自动刷新。上线需另行核对和发布。
4. 如要回退，重新导入上次留存的主题并保存，或选择 default 后恢复本主题默认值。切换之前的构建仍保留在输出目录，不能直接编辑或发布整个目录。

终端用户可在配置中只替换 `theme` 对象，详见[主题设置表](themes.md#设置与默认值)。也可用带版本的 [content site](cli.md#编辑网站资料) 一次保存网站资料和主题。运行 check 后再 build。下面两条命令用零文章的 folio 样例验证，产物写到仓库内忽略的 `.local/example-sites/pages-only`。

```powershell
pnpm --silent corkoro check --config "tests/fixtures/vault/网站/pages-only.config.json" --json
pnpm --silent corkoro build --config "tests/fixtures/vault/网站/pages-only.config.json" --json
```

## 站点地址准备

可在配置 site 内添加 `"address": { "origin": "https://example.org", "base": "/blog/" }`。origin 不带尾斜线，base 必须带首尾斜线；根站点使用 `/`。check 会校验格式，构建会使用配置的地址生成链接。没有指定时按根路径生成，构建本身不会部署。详见 [ADR 0010](decisions/0010-site-address-and-theme-boundaries.md)和[任务拆解](site-implementation-plan.md)。

配置 `site.address` 后重新构建，可在站点页脚点击「RSS 订阅」，复制链接到订阅阅读器。以上述地址为例，订阅网址为 `https://example.org/blog/feed/rss.xml`。Dawn 主题弹窗可复制配置的公开订阅地址、跳转到 Feedly 或 Inoreader，或查看当前站点的原始 XML。禁用脚本时直接打开 XML。

各主题的 RSS 都提供已选文章的标题、完整网址和稳定 ID。摘要沿用首页规则，优先使用文章简介，否则摘取首个含文字的正文段落，最多 140 字。已映射且填写的文章日期按当天 UTC 零点写入 pubDate，缺省时省略。撤回文章并重新构建、发布后，线上订阅源会移除对应条目；阅读器可能保留已下载的文章。只有页面或资料的站点会生成空频道。省略地址时，本地站点隐藏订阅入口。

## 独立友链表

在配置文件旁新建 `友链.md`。先把原友链逐行填入，再将配置的 `site.friends` 替换为 `{ "source": "./友链.md" }`。例如：

```md
# 友链

| 名称 | 网址 | 简介 | 头像 |
| --- | --- | --- | --- |
| 示例博客 | https://example.org/ | 读书笔记 | ![[友链头像/示例.png]] |
| 另一站 | https://example.net/ | | |
```

图片路径相对友链文件，需在已允许的资源根内。没有图片时留空即可。使用「检查」核对条数，「发布计划」核对资源，再本地预览 `/friends/`。修改后需重新构建。原有数组仍可使用。详见[发布协议](publication.md)。

## 本地 CLI

从仓库根运行；脚本不需要全局安装。--silent 抑制 pnpm 包装层日志，CLI 自身 --json 只输出一个封装对象。插件/agent 可直接以 Node 可执行文件加绝对 dist/tools/cli/src/main.js 路径调用，避免依赖工作目录或拼接 shell。

```powershell
pnpm --silent corkoro inspect --source "tests/fixtures/vault" --format obsidian-markdown --json
pnpm --silent corkoro content list --config "tests/fixtures/vault/网站/selected.config.json" --json
pnpm --silent corkoro check --config "tests/fixtures/vault/网站/selected.config.json" --json
pnpm --silent corkoro plan --config "tests/fixtures/vault/网站/selected.config.json" --json
pnpm --silent corkoro plan --config "tests/fixtures/vault/网站/blocked.config.json" --json
```

selected 样例 check/plan 返回 complete=true、buildable=true；plan 列出两篇文章、一页、diagram.svg 与 avatar.svg 的引用理由。blocked 样例退出 3，分别列出未选笔记的链接/嵌入错误，complete=true、buildable=false。完全空的配置退出 0、buildable=false；缺失入口或 IO 中止会留下未完成的检查范围。plan 不写文件、不生成网站、不上传内容；changes=null、BASELINE_NOT_SUPPORTED 表示未比较旧构建。

当前支持 CommonMark 链接/图片/引用式链接，以及 Obsidian 双链/别名和图片引用。只读取已选正文，代码、公式和 frontmatter 内的引用不参与依赖。允许被引用的 PNG/JPEG/GIF/WebP 与受限静态 SVG，不包含未引用附件。标题/块锚点、笔记嵌入、原始 HTML、Dataview 明确拒绝。详细语法、SVG 与格式校验边界见[决策 0008](decisions/0008-readonly-reference-planning.md)和[决策 0023](decisions/0023-import-compatibility.md)。

升级至 0.16.0 后重新构建预览。检查表头下有分隔行，表格前后留空行。补充说明单独成段，避免挤在表格的首列。删除线用双波浪线包围，起止标记紧贴文字。行内公式用 `$x^2$`，独立公式把 `$$` 放在公式前后各一行。公式无法解析时显示原文。代码围栏可标明语言，如 `cpp`、`python` 或 `js`。不识别的语言保留普通代码。详见[文章排版决策](decisions/0034-article-rendering.md)。

在用户选择的外部 Vault 创建配置（替换示例路径和文章 ID）：

```powershell
pnpm --silent corkoro init --source "E:/notes/my-vault" --config "E:/notes/my-vault/网站/corkoro.config.json" --out-dir "E:/generated/my-blog" --format obsidian-markdown --json
pnpm --silent corkoro content add "技术/第一篇文章.md" --slug first-post --config "E:/notes/my-vault/网站/corkoro.config.json" --json
pnpm --silent corkoro content remove article-id --config "E:/notes/my-vault/网站/corkoro.config.json" --json
```

init 创建空配置和必要事务元数据，不创建输出站点。用户填写允许资源根目录、关于页/资料/友链。add/remove 只修改配置内清单，保留其它字段；remove 可停用缺失正文，重复调用不改写配置。扫描属性不是授权。

## 桌面属性选文

点击侧边栏的书本图标，首次建站初始化空清单，核对源目录和属性后点击「启用属性选文」。在笔记或 Bases 勾选 `blog_publish`，或用面板搜索笔记后勾选。打开面板时、面板打开期间选文属性或映射网址改变、文件增删或改名后，以及检查、规划、构建、比较、提交和推送前自动同步。面板关闭时不后台改配置。配置路径、源根或属性改变后需重新启用。

取消勾选写回 false，读取缺失属性不补写。若同步失败，核对报错路径和属性类型后点击「重试同步」。改名时在配置更新原条目的 source，保留 id 和 slug。提交或推送提示配置变化时，重新构建并查看发布差异。详见[插件使用指南](obsidian-plugin-guide.md)。

## 文章分类与标签

使用包含此功能的 CLI 和插件。在站点配置现有的 `site` 对象中合并以下字段，保留其他设置。

```json site
{
  "taxonomy": { "category": "blog_category", "tags": "blog_tags" }
}
```

在已选文章的开头填写属性，也可以在 Obsidian Bases 编辑同名列。

```yaml
---
blog_category: 技术
blog_tags:
  - Obsidian
  - 写作
---
```

分类用文本或从父到子的文本列表，例如 `blog_category: [技术, 系统, Linux]`。父分类汇总所有下级文章。标签用列表。数字或布尔值作为名称时加引号。可以只配置一项，删除整个 `taxonomy` 即关闭。若将标签映射到 `tags`，已选文章该属性内的所有标签都会公开。启用后首行独立的 `---` 视为属性开头，必须闭合。正文开头的水平线可改用 `***`。

先查看插件发布计划或运行 `pnpm corkoro plan --config <配置路径> --json`，核对每篇文章的公开值，再构建并预览分类与标签导航。编辑属性后需重新构建，线上更新还需单独部署。

也可在 Obsidian 的「设置 → Corkoro → 文章 → 设置公开属性」选择或输入属性名。建议列表来自本库的属性名缓存，未列出的名称可以手填。留空关闭对应项。点击「保存公开属性」后查看计划并重新构建。若提示冲突或结果未知，关闭并重新打开设置核对当前值。需要配套 CLI。

## 文章公开属性

打开「设置 → Corkoro → 文章 → 设置公开属性」。填写笔记属性名，留空关闭。例如发布时间填 blog_date，简介填 blog_summary，封面填 blog_cover，文章标题填 blog_title，网址后缀填 blog_slug。保存后在已选笔记填写对应值。

```yaml
---
blog_publish: true
blog_date: 2026-12-06
blog_summary: 这篇文章介绍我的花园。
blog_cover: attachments/garden.png
blog_title: 花园手记
blog_slug: garden
---
```

封面相对配置的源根，需在 source.assetRoots 允许的目录内。日期用于首页倒序，不能预约上线。修改网址后旧链接会失效，ID 不变。标题覆盖显示，原正文仍公开。打开面板可展开「网站配置」查看 JSON 和刷新。核对计划后重新构建预览。「查看发布差异」对比本地发布分支，线上状态需单独查询。

## 核对文章更新和旧链接

构建后点「查看发布差异」对比本地分支，或核对面板显示的 HTTPS 地址后点「对比线上文章」。后者无需配置 Git，读取 site.address 下的公开内容包。按稳定 ID 列出新增、移出、更新、换址及旧网址被复用的情况。线上读取失败时检查站点地址、文件是否公开以及 32 MiB 大小限制。线上比较仅反映读取时取得的内容包，可能受站点缓存影响。完整文件差异和 Pages 状态仍需分别核对。

构建时重新编码 JPEG，支持 SVG 内部渐变，保留公式及 C++ 限定名。遇到报错先查看发布计划中的源路径和行列，无需为文字误判扩大附件目录。见[决策 0023](decisions/0023-import-compatibility.md)。

## 完整构建 CLI

```powershell
pnpm run build
pnpm corkoro build --config "tests/fixtures/vault/网站/selected.config.json" --json
```

成功结果 data.siteDirectory 是唯一应服务或部署的目录，其中 content.bundle.json 是同版本公开内容包，不包含原始私有配置。site.current.json 的摘要清单同时保护内容包、HTML 和搜索文件。不要公开输出根。旧版本与失败目录保留；退出 5 或失去响应后用网站库 readSite 核对。构建支持本页列出的本地卷，使用已安装的工具依赖。

两款主题都优先使用映射的标题和简介，其次取正文一级标题或文件名、首个顶层段落的摘要。Pagefind 索引只包含已公开文章和站点页正文，零文档时隐藏搜索。索引失败会阻止切换当前站点。外观选项见[自定义网站主题](#自定义网站主题)。

## 本地预览

`pnpm corkoro preview --out-dir <构建输出根目录> [--port 4321] [--json]`

先运行 build，再将配置 output.directory 的实际目录传给 preview。--out-dir 相对当前工作目录；不读取 Vault 或当前配置，不重新构建。只绑定 127.0.0.1，端口 0 自动分配空闲端口。启动时验证 site.current.json 和全部文件摘要，捕获同一版本的公开字节；后续修改文件或重建不会改变运行中的预览，需停止后重新启动。只服务摘要清单中的文件，不列目录，不暴露项目源码、旧版本或输出根。子路径使用构建内 content.bundle.json 的 site.address.base。

启动成功时输出地址；--json 输出一个标准结果对象，data 为 { url, buildId }，effect=none、configVersion=null。进程持续服务，Ctrl+C 或 SIGTERM 停止并正常退出；启动前取消退出 130，端口占用等启动错误返回非零。成功对象仅表示已开始监听，不表示部署或进程已结束。首版将站点装入内存，适合本地博客预览，不提供热更新或生产托管。

## 公开内容包库入口

先执行 `pnpm run build`。从仓库根可用以下 PowerShell 示例构建人工样例，输出到样例配置指定的 `.local/example-sites/selected/content.bundle.json`（Git 已忽略 .local）。此处展示独立内容包库；完整网站请使用下文的 `corkoro build`。

```powershell
@'
import { buildContentBundle, readContentBundle } from './dist/packages/publisher/src/index.js';
const result = await buildContentBundle('tests/fixtures/vault/网站/selected.config.json');
console.log(JSON.stringify(result, null, 2));
if (result.ok) {
  const bundle = await readContentBundle(result.bundlePath);
  console.log(JSON.stringify(bundle.manifest, null, 2));
}
process.exitCode = result.exitCode;
'@ | pnpm exec node --input-type=module
```

接入外部 Vault 时仅替换配置参数（建议传绝对路径）；不要复制内容进源码。库读取配置内 output.directory，只包含启用入口和获准引用资源。包中含规范化正文树、公开资料及资源字节，尚无 HTML 网站。具体字段与错误见[内容包协议](content-bundle.md)。

相同输入返回相同 buildId、effect=none；修改选择后重建会整体替换包，撤回文档和无引用附件随之消失；其它输出文件不受影响。完全空内容或错误引用保留旧包。已有 content.bundle.json 若不是合法内容包，返回 OUTPUT_NOT_OWNED；不会自动删除或修补。尚未创建有效包时，失败也可能留下输出目录和事务元数据。

内容包写入锁忙为 OUTPUT_BUSY，冲突为 OUTPUT_CHANGED。effect=unknown、退出 5 或调用方未收到响应时，先用 readContentBundle 读取目标，核对 buildId/manifest，再用当前配置重试；不重放 .tmp，不把历史结果当作当前发布授权。输入正文和资源始终只读；源编辑发生在捕获之后不会改变本次转换，下一次构建会重新检查。

## Astro 站点库入口

先构建内容包，再从仓库根调用网站库（不是 `corkoro build`）：

```powershell
@'
import { buildSite, readSite } from './dist/apps/web/src/index.js';
const result = await buildSite('.local/example-sites/selected/content.bundle.json', '.local/site-preview');
console.log(JSON.stringify(result, null, 2));
if (result.ok) console.log((await readSite('.local/site-preview')).siteDirectory);
process.exitCode = result.exitCode;
'@ | pnpm exec node --input-type=module
```

网站库只读公开包，不需要 Vault 或 Obsidian。两款内置模板都提供首页文章摘要、作者资料、文章与普通页面阅读布局及友链列表，支持配置外观及 base；完整 build CLI 已交付。Astro 7.4.11 已固定在锁文件，构建复用工具依赖，不另行联网安装。

输出根保留随机版本目录与 site.current.json。`readSite` 验证活动静态文件摘要并返回 siteDirectory / projectDirectory。只服务或上传 siteDirectory，不要公开整个输出根，其中包含旧版本。可用本地静态服务器查看该目录；配置了 base 时服务器须把该目录挂载到相应前缀。也可使用下文的 preview 命令。

失败保留上次站点，失败目录和旧版本均不自动删除。result.effect 表示当前记录是否提交，retainedDirectory 表示本次分配的目录；unknown 或调用方失去响应时，重新 readSite 核对。坏记录、被手工修改的站点不会自动修复。库仅检查输出与传入包的隔离，使用者仍应选择 Vault 外的输出位置；配置级 build 已统一校验所有输入。完整格式、所有权及恢复边界见 [决策 0011](decisions/0011-generated-site-publication.md)。

## Windows 写入与恢复

运行环境为 Windows + 本地固定 NTFS 卷 + Windows PowerShell/.NET。辅助进程以 windowsHide、参数数组启动；结构化 stdin 传路径/内容信息，不拼 shell。稳定空锁文件由 FileShare.None 互斥持有；更新通过 File.Replace，首次创建用同卷 File.Move。Windows UNC 或不支持卷返回 TRANSACTION_UNSUPPORTED。PowerShell 被环境策略禁用时不绕过策略。

手工编辑器/同步软件不得与命令同时写同一配置。锁忙立即返回 CONFIG_BUSY，不自动重试；不要删除 .corkoro-state 锁载体。进程退出后 OS 释放锁，可重用遗留载体。事务目录被扫描和发布规则排除；旧临时文件不自动重放，给 CLEANUP_PENDING，需人工确认后清理。

多个进程同时初始化同一个配置时，只有一个可以创建配置。其他进程遇到 CONFIG_BUSY 或 CONFIG_EXISTS 时先重读配置。若 POSIX 辅助程序报告 IO_ERROR，诊断会在可用时附带阶段（support、install-state、lock、commit）、操作和系统错误名。例如 `lock open-carrier failed (ENOENT)` 表示无法取得锁文件，不能据此判定已有进程持锁。提交结果未知时仍先重读，不能自动重试。

退出 5/effect=unknown 或无响应时，先 list/读取配置，再决定是否重试。130 仅表示已知提交前取消。已提交后取消不回滚。效果、错误和恢复详见 [结果协议](cli-protocol.md)与[事务规则](config-transactions.md)。尚未验证断电耐久性，也不保证恶意本地进程并发替换路径时安全。

## 部署交接

build 在本地生成静态网站。用户可自行选择静态托管服务；使用 GitHub Pages 时，由用户为该博客选择产物仓库和分支。

`pnpm --silent package:site <构建输出根目录>` 将当前站点捕获为完整 JSON 快照并写到 stdout。先执行 pnpm run build 编译工具；目录相对调用工作目录，不读取 Vault、不重新构建、不写入或上传。参数错误退出 2，捕获失败返回非零且 stderr 给出诊断；失败不输出可用包。此开发工具不是 corkoro deploy 命令。

库入口为 apps/web 的 captureDeployment；读取移交快照使用 content-contract 的 parseDeployment 复核摘要。快照不是直接供 Pages 服务的网页，deploy 将快照文件提交到显式指定的本地博客分支。详细边界见 [部署快照决策](decisions/0014-deployment-snapshot.md)。下文分别列出本地提交、远端推送和状态查询的操作步骤。

## 核对博客仓库的发布差异

先编译工具并完成网站 build。下面的 PowerShell 示例从工具仓库根运行。将输出根目录、目标博客仓库的本地副本和本地分支替换为实际值。示例将快照保存为 UTF-8（Windows PowerShell 5 的默认重定向编码为 UTF-16）。
```powershell
$payload = pnpm --silent package:site "E:/generated/my-blog"
if ($LASTEXITCODE -ne 0) { throw "未生成快照" }
$snapshotFile = Join-Path ([IO.Path]::GetTempPath()) ("corkoro-" + [guid]::NewGuid() + ".json")
[IO.File]::WriteAllText($snapshotFile, $payload, [Text.UTF8Encoding]::new($false))
pnpm --silent compare:site "$snapshotFile" "E:/sites/my-blog" main
```

compare:site 校验快照后读取指定本地分支的 Git 树。JSON 报告给出 commit、deploymentId，以及 add、update、unchanged、preserve、conflict 路径列表。remove 列出上一发布快照中已弃用且 Git 字节仍匹配的文件。提交会移除这些路径。preserve 列出来源无法验证的已有文件。比较以仓库根为发布目录，使用 Git 路径大小写和提交中的原始字节。工作区改动、未跟踪文件和远端分支更新不参与比较。目标分支需已有提交。成功退出 0，参数错误 2，有冲突 3，快照或 Git 读取失败 1。操作不写仓库、不推送，也不表示 Pages 已上线。

## 将核对后的快照提交到本地博客分支

目标是已配置 Git 提交者姓名、邮箱的可信本地仓库，分支须有初始提交。选择未被任何工作区检出的分支，例如预先创建的 publish 分支；也可使用裸仓库。执行期间不要在其他进程检出目标分支。路径使用仓库根目录。先按上文保存快照，再运行：

```powershell
$blogRepo = "E:/sites/my-blog"
$branch = "publish"
$diffJson = pnpm --silent compare:site "$snapshotFile" "$blogRepo" "$branch"
if ($LASTEXITCODE -ne 0) { throw "无法提交，请检查冲突或诊断" }
$review = $diffJson | ConvertFrom-Json
$review | Format-List
# 核对改动后使用同一份报告提交
pnpm --silent corkoro deploy --snapshot "$snapshotFile" --repo "$blogRepo" --branch "$branch" --expected $review.commit --deployment-id $review.deploymentId --json
```

成功结果含 stage=local_commit、commit、branch 和 deploymentId。只有实际更新分支时 effect=committed。已是相同内容时返回 none；原请求重试遇到该请求生成的直接后继提交，也会返回 none。提交前分支已变化或 Git 拒绝原子更新时，重新比较再决定。失去响应后先核对目标分支。操作保留快照以外文件及用户工作区/索引。随后可执行 upload:site 推送该提交，再用 status 核对 Pages 部署。

## 上传已核对的博客提交

先保存 compare:site 的输出为 $review，将本地 deploy 的 JSON 输出解析为 $local。目标仓库已有同名分支，其当前提交应为 $review.commit。Git 凭据使用本机凭据管理器。命令所有位置参数均必填：

```powershell
pnpm --silent upload:site "$snapshotFile" "$blogRepo" "$branch" "https://github.com/OWNER/BLOG.git" $review.commit $local.data.commit $review.deploymentId
```

支持显式 GitHub HTTPS 仓库 URL，测试可使用本机裸仓库绝对路径。要求本地提交以核对过的远端提交为唯一父提交，检查快照中所有文件以及该提交的全部改动路径。推送只更新指定分支，旧提交号在 Git 服务端再次校验。成功 JSON 的 stage 为 remote_commit。重复请求发现完全相同的远端提交时返回 changed=false；远端分支已经前进时停止，重新比较后再操作。初次接入先基于目标已有分支做本地部署；不创建远端、不发送标签，删除路径由基准快照和本次差异复核。失败时 stderr 输出诊断；退出 5 表示推送响应丢失且无法查明远端状态，恢复连接后先核对远端提交。Pages 是否已上线仍需独立确认。

## 查询 GitHub Pages 发布状态

在本地 build、preview 确认页面后，按上文 compare:site、deploy、upload:site 顺序发布。上传成功后查询同一提交，可重复执行：

```powershell
pnpm --silent corkoro status --repo OWNER/BLOG --branch "$branch" --expected $local.data.commit --json
```

命令只读查询 GitHub 的 github-pages 环境中最近 20 条部署，按分支名和完整 40 位提交号识别目标。state 为 live、pending、failed、superseded 或 unknown。liveCommit 是这批记录中最近一条当前状态为 success 的提交，无法确认时为 null。该值反映 GitHub 部署记录，CDN 缓存可能稍后刷新。pending 可稍后重查，failed 可查看仓库 Actions 日志，unknown 时核对目标及部署历史。退出 0 表示查询成功，应读取 state 判断是否上线。退出 4 表示网络、权限或响应错误，可在恢复访问后重查。私有仓库可通过 GH_TOKEN 提供具有 Deployments 读取权限的令牌。需要代理的 Node 环境可设置 HTTPS_PROXY 和 NODE_USE_ENV_PROXY=1。

## 本地评论服务

本地服务与 CLI 恢复共用[迁移清单](../apps/api/src/local-database.ts)。新增迁移在 apps/api/migrations 下按序追加 SQL 并更新清单。构建会核对名称、顺序和连续编号。服务自动迁移自己的数据库，拒绝陌生非空库或未知版本。

本地测试先运行 `pnpm build`。生成 32 字节随机数并编码为 base64url，原令牌用于插件，服务进程通过 CORKORO_LOCAL_TOKEN_SHA256 接收它的 SHA-256 小写十六进制摘要。运行 `node tools/comments-local.mjs --database <库外专用SQLite绝对路径>`。服务仅监听回环地址，公开端为 http://127.0.0.1:8787，管理端为 http://127.0.0.1:8788。把两者分别填到站点配置和插件预览管理连接。附加 `--ephemeral-ports` 可让系统分配两个空闲端口，每个就绪服务输出一行含 service 和 port 的 JSON。初始文章权限为空，先在管理面板开放测试文章，再构建并预览。重启服务时传入相同数据库和摘要。浏览器可从本机 127.0.0.1 的 HTTP 预览页访问，兼容插件分配的临时端口。此演练服务的限流绑定固定放行。

本地如需测试 GitHub 登录，使用专用测试应用。持久模式启动前明确设置 CORKORO_LOCAL_SITE_ORIGIN（例如 http://127.0.0.1:4321）、GITHUB_CLIENT_ID 和 GITHUB_CLIENT_SECRET。此时只允许指定的预览来源，浏览器须用相同端口。回调地址按下方[登录步骤](#启用-github-评论登录)拼接。未指定固定来源时本地服务不启用登录。

一次性人工样例仍可使用 `node tools/comments-local.mjs <证书路径> <私钥路径>`，并设置配对的 CORKORO_ADMIN_TOKEN 与 CORKORO_ADMIN_ORIGIN。该模式沿用内存库、两篇样例及固定的 4321 预览端口。

## 插件评论连接

预览服务的 `COMMENT_SITE_ORIGIN` 若固定为 `http://127.0.0.1:4327`，在插件设置 → 评论 → 本地预览端口填写 `4327`，重新启动本地预览。其他端口按实际来源填写，允许 1 至 65535，留空自动分配。指定端口被占用时不会自动切换。该设置只影响当前库的本地预览。

打开插件设置 → 评论 → 设置与测试连接。选择预览或正式，填写管理地址和令牌，点击「测试并保存连接」。令牌存入 Obsidian 密钥存储，按管理地址查找。也可在填写地址后点击「导入地址匹配的启动凭据」，将本次启动环境中与地址配对的令牌验证后保存。保存成功后可从桌面正常启动 Obsidian。旧工作流可选「启动环境变量」，沿用配对的 CORKORO_ADMIN_ORIGIN 和 CORKORO_ADMIN_TOKEN。

公开服务地址单独保存，修改后重新构建。逐篇检查使用已保存地址，浏览器跨域权限需从实际站点验证。博客面板 → 评论显示所选管理服务的评论，操作前请核对地址。

## 管理员审核评论

管理入口为单独的 apps/api/src/admin.ts，使用同一博客的 DB。更新 Worker 前先备份，在目标环境按顺序应用[全部迁移](../apps/api/migrations)，见下方 Cloudflare 步骤。每个环境单独生成 32 个随机字节并编码为无填充 base64url。将该字符串的 SHA-256 小写十六进制摘要设为 ADMIN_TOKEN_SHA256，原令牌仅供管理员客户端通过 HTTPS 的 Authorization 请求头以 Bearer 方式使用。更换绑定的摘要即可轮换令牌。

- GET /admin/comments 返回最多 50 条待审评论；下一页传入 ?after=上一页最后一条评论的数字ID。
- POST /admin/comments/{id}/approve 或 /reject 决定结果。相同决定重试返回 200，相反决定返回 409，不存在的 ID 返回 404。缺少有效凭据返回 401。
- 审核决定及 UTC 时间与评论状态在同一 SQL 语句中提交。当前凭据代表单一管理员，不区分多位操作者。公开 Worker 不挂载管理入口。

- 已批准评论的可见性可以单独更改。隐藏与恢复不会改动原审核决定。页面刷新后生效。
- 文章显式开关优先于 COMMENT_ARTICLES，未设置时才使用白名单，默认关闭。关闭后公开查询和提交均返回 404，重新开放保留留言。移出文章、构建和部署都不会自动关掉评论权限。两个 Worker 应配置相同的默认白名单。

### 用 CLI 审核

在管理员进程的环境中提供 CORKORO_ADMIN_TOKEN 和与之配对的 CORKORO_ADMIN_ORIGIN（规范 HTTPS origin，无尾斜线）。本机测试可使用 http://127.0.0.1:端口 或 IPv6 回环地址。下面的 origin 必须与凭据对应。命令不跟随重定向。

```powershell
pnpm --silent corkoro comments list --origin "$env:CORKORO_ADMIN_ORIGIN" --json
pnpm --silent corkoro comments list --origin "$env:CORKORO_ADMIN_ORIGIN" --after 50 --json
pnpm --silent corkoro comments approve 12 --origin "$env:CORKORO_ADMIN_ORIGIN" --json
pnpm --silent corkoro comments reject 13 --origin "$env:CORKORO_ADMIN_ORIGIN" --json

pnpm --silent corkoro comments list --status visible --origin "$env:CORKORO_ADMIN_ORIGIN" --json
pnpm --silent corkoro comments hide 12 --origin "$env:CORKORO_ADMIN_ORIGIN" --json
pnpm --silent corkoro comments unhide 12 --origin "$env:CORKORO_ADMIN_ORIGIN" --json
pnpm --silent corkoro comments article-status fixture-first --origin "$env:CORKORO_ADMIN_ORIGIN" --json
```

列表最多返回 50 条，用上一页最后一条的 id 继续。管理命令 JSON 含 command、ok、exitCode 和 data 或 error。退出 0 表示查询成功或服务端确认指定决定，2 表示参数或凭据配置错误，4 表示查询失败或服务端拒绝操作，130 表示已知取消。写请求响应丢失、超时或回执不匹配时返回 5；只对同一目标和 ID 重试原决定。审核正文是访客数据。

### 本地评论数据库备份与恢复

```powershell
pnpm --silent corkoro comments export --db "$sourceDb" --file "$privateBackup" --json
pnpm --silent corkoro comments restore --file "$privateBackup" --db "$newDb" --json
```

指定已应用全部迁移的本地 SQLite 源库。导出在同一读事务内捕获所有文章的评论、邮箱、审核决定与时间、隐藏标记、文章权限以及自增 ID 水位。当前导出 v5，保留批注、回复关系、GitHub 数字 ID 和头像选择，排除登录会话。读取 v1 至 v5。v1 至 v4 恢复后没有批注，v1 至 v3 的头像使用显示名首字。备份为明文 JSON，保存在受访问控制的仓库外私有目录。恢复和本地服务共用 [迁移清单](../apps/api/src/local-database.ts)，在同一事务写入表结构、应用标识、版本与数据。恢复后可用 `node tools/comments-local.mjs --database <新库绝对路径>` 启动并核对权限与待审列表。恢复目标路径须不存在，目录须支持硬链接。使用独占的新数据库路径，避免其他程序并发打开。数据集需能放入内存。成功返回数量和退出 0；参数错误退出 2；输入无效、文件已存在或读写失败退出 4。命令不连接云端 D1。人工往返验收使用 `node --test tests/runtime/comment-backup.test.mjs`（先构建）。

## Cloudflare 评论预览环境

每个博客环境使用自己的公开 Worker、管理 Worker 和 D1。将 apps/api 下两份 wrangler.*.preview.example.json 模板复制到同目录，把 .example.json 后缀改为 .local.json。填写自己的账号 ID、两个不同的 Worker 名称、同一个专用 D1 的名称与 UUID，以及公开 Worker 的数值限流 namespace_id。COMMENT_SITE_ORIGIN 填读者实际打开博客的来源（协议、主机及端口），例如 https://blog.example.org。路径前缀不属于来源。先备份目标库，给两个 Worker 设置相同的 COMMENT_ARTICLES。初始文章列表为空，可在管理面板逐篇开放。

在管理 Worker 配置指向的环境使用 `pnpm dlx wrangler@4.165.0 secret put ADMIN_TOKEN_SHA256 --config apps/api/wrangler.admin.preview.local.json` 录入本环境令牌的 SHA-256 摘要。将实际公开 Worker 地址填到 Vault 的 site.commentsOrigin，将实际管理 Worker 地址和原令牌填到插件管理连接。

更新时从仓库根目录运行以下命令。管理令牌摘要由 Wrangler secret ADMIN_TOKEN_SHA256 单独管理。公开配置和管理配置中的 DB 必须指向同一预览数据库。

```powershell
pnpm dlx wrangler@4.165.0 d1 migrations apply DB --remote --config apps/api/wrangler.public.preview.local.json
pnpm dlx wrangler@4.165.0 deploy --config apps/api/wrangler.public.preview.local.json
pnpm dlx wrangler@4.165.0 deploy --config apps/api/wrangler.admin.preview.local.json
```

### 文章页启用评论

在 Vault 配置的 site 中填写 commentsOrigin，值为公开评论 Worker 的规范 HTTPS origin（无路径、无尾斜线）。Worker 的 COMMENT_SITE_ORIGIN 填博客的 origin。文章权限见[管理员审核评论](#管理员审核评论)。更改公开服务地址后重新构建并发布博客。只改文章权限时无需重新构建。省略 commentsOrigin 时站点不会加载评论客户端。

文章页按提交顺序分页显示公开评论，列表下方单独提供「写评论」表单。访客可以填写昵称，也可使用已登录的 GitHub 账号。点击昵称旁的头像可选择显示名首字或六款内置图案，按 Esc 可收起。访客和 GitHub 用户均可选填联系邮箱。邮箱随留言私下保存，不公开、不自动订阅，也不会自动发送回复通知。

在提交栏勾选「匿名评论」后可直接留言、批注或回复，表单只发送固定显示名「匿名」、正文、文章 ID 和可选的批注或回复对象 ID，不随投稿发送邮箱、头像或登录凭据。取消勾选恢复原身份。匿名不会退出 GitHub，也不会隐藏正文中自行透露的信息。

点击「回复」后可在表单确认对象或取消回复，已有的留言文字保留。留言和回复均须审核后公开。点击回复中的引用可跳转至原留言。隐藏原留言后，刷新页面时已公开的回复仍在，原引用消失。Worker 对未开放文章返回 404，页面随后隐藏评论区。管理令牌仅用于管理客户端。

从旧版升级时，先备份数据库，应用全部迁移（包括 0006），升级配套的插件与 CLI，更新公开和管理 Worker，再用新版工具重新构建并发布博客。旧管理客户端可能无法读取带批注的队列。只更新服务不会改变已经发布的表单。无需 GitHub 登录时，将公开 Worker 的 GITHUB_CLIENT_ID 留空即可。

### 正文批注

开放评论后，在文章正文的同一段、小标题或表格单元格中选择连续文字，点击选文旁带加号的气泡。桌面端在选文旁打开编辑框，手机窄屏从底部展开。每次最多选 120 个 Unicode 码点，超长需重新选取。可跨行内链接和加粗文字，不能跨段、图片、公式或硬换行。批注与普通评论或回复分别保留草稿。点关闭、点面板外或按 Esc 可收起批注。在同一页重新选择原位置的相同文字，可继续写这条批注。刷新页面会丢失未提交的草稿。选文在提交时随留言发给评论服务。使用 GitHub 登录时，当前标签页会暂存选文和草稿。

审核通过后刷新页面，点击段末气泡查看本段已加载的批注，点击预览可跳到评论，点击评论中的选文可回到原处。评论区「加载更多」会补充对应段落的标记。浏览器支持 CSS 自定义高亮时还会显示虚线和临时高亮。改稿后如果原位置文字不符，页面只显示失配提示和留言。

管理端会显示读者提交的选文，批准前请核对原文。服务端只验证格式、长度和权限。改稿不会删除已公开的选文，公开接口仍可读取。如需撤回，请隐藏相关批注。详见[批注决策](decisions/0037-article-annotations.md)。

### 启用 GitHub 评论登录

1. 确认已发布站点的 `assets/comment-login.html` 和 `comment-auth.js` 可以访问。在 GitHub 的 Developer settings → OAuth Apps 为这个环境[注册专用 OAuth App](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app)。Homepage URL 填博客首页，Authorization callback URL 填博客首页地址加 `assets/comment-login.html`。例如首页为 `https://example.org/blog/`，就填 `https://example.org/blog/assets/comment-login.html`。保留站点路径前缀，COMMENT_SITE_ORIGIN 仍只填 `https://example.org`。
2. 在公开 Worker 的本地部署配置 vars 中填入 GITHUB_CLIENT_ID。使用 `pnpm dlx wrangler@4.165.0 secret put GITHUB_CLIENT_SECRET --config apps/api/wrangler.public.preview.local.json` 录入客户端密钥。核对预览目标，按上方步骤重新部署公开 Worker。密钥只交给公开 Worker，勿写入站点配置、博客产物或版本库。
3. 在实际博客文章页点击「GitHub 登录」，核对返回原文章、草稿和回复对象仍在。已登录时以 GitHub 用户名投稿，可使用自己的 GitHub 头像，也可改选内置图案或首字。核对未审核时公开列表不可见，批准后显示 GitHub 标记和所选头像。再试「退出登录」和访客留言。
4. 会话有效期为两小时。浏览器需要允许当前标签页使用 sessionStorage。关闭登录入口时清空 GITHUB_CLIENT_ID 并重新部署。若要立即撤销已有登录，在指定环境清空 comment_sessions 表，原评论身份保留。详细数据范围见[决策 0035](decisions/0035-comment-identities-and-replies.md)。

### 云端 D1 恢复演练

复制 apps/api/wrangler.restore-test.example.json 到同目录的 wrangler.restore-test.local.json，填写独立恢复库的信息。在仓库外的私有目录设置两个全新的 SQL 文件路径。执行导入前核对两份配置中的账号、库名和 UUID，目标必须是单独获准的新空库。已用过的恢复库不可直接重跑导入。Wrangler 的远端导出可能短暂影响数据库请求，安排合适的演练时段。

```powershell
pnpm dlx wrangler@4.165.0 d1 export DB --remote --config apps/api/wrangler.public.preview.local.json --output "$sourceSql"
pnpm dlx wrangler@4.165.0 d1 execute RESTORE_DB --remote --config apps/api/wrangler.restore-test.local.json --command "SELECT name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'"
# 确认上一步未返回业务表或迁移后再执行
pnpm dlx wrangler@4.165.0 d1 execute RESTORE_DB --remote --config apps/api/wrangler.restore-test.local.json --file "$sourceSql"
pnpm dlx wrangler@4.165.0 d1 export RESTORE_DB --remote --config apps/api/wrangler.restore-test.local.json --output "$restoredSql"
node tools/verification/d1-restore.mjs "$sourceSql" "$restoredSql"
```

仅将可信 Wrangler 导出的 SQL 传给验证工具，它会在两个独立内存 SQLite 库中执行 SQL。工具逐项对比应用表结构、迁移记录、评论及其私有字段、审核决定与时间、公开视图和评论编号水位。插入新评论和验证审核触发器只在内存副本上执行。成功退出 0 并输出汇总数量，失败退出 1。不要将备份、导入日志或含正文的诊断提交到仓库。 整库 SQL 包含临时会话摘要。恢复核验后，在恢复目标环境清空 comment_sessions 再接入公开 Worker，避免旧会话重新生效。

## CI 与本地回归

工作流在 push、pull_request 和手动触发时运行。平台任务按锁文件安装、核对 Node、类型检查并执行完整回归，限时 20 分钟。Linux 任务还运行以下检查。

- `pnpm run format:check` 用 Prettier 检查 apps、packages、tests、tools 下的 TypeScript、JavaScript 与 CSS。只对需要调整的文件运行 `pnpm exec prettier --write <文件>`。
- `pnpm run verify:docs` 先构建，再检查 Git 已登记文档中的本地 Markdown 链接、图片、标题锚点、pnpm 脚本、CLI 示例和 JSON 代码块。CLI 命令和参数以实际 `--help` 为准，[CLI 契约](cli.md) 的用法须覆盖每个命令和选项。JSON 示例的围栏注明 `json config`、`json publication`、`json site`、`json theme`、`json address` 或 `json envelope`，对应共享契约。完整人工配置和 examples 中的 `.theme.json` 预设也要通过结构校验。安装文档中的 Node、pnpm、Obsidian 最低版本、桌面协议及源码包版本与项目配置核对。构建同时校验 SQL 迁移清单。
- 检查不会执行文档中的命令、访问外链、推断语义或验证私人 Vault 内的双链。测试笔记中的故意坏链交给内容测试。新增文件先纳入 Git 再验证。

`pnpm run verify:sites` 要求先执行 `pnpm run build`，复制仓库人工 Vault 到系统临时目录，通过真实 CLI 构建 selected/pages-only，确认空配置和未授权引用返回退出 3，核对输入文件摘要及站点指针清单。再从不同工作目录对同一批公开材料切换 default 和 folio，检查路由、资源、评论、搜索和 RSS，确认不兼容设置不会覆盖有效站点。临时目录保留供排查，路径打印在结果中，不写真实 Vault。

工作流只有 contents:read 权限，不保留 checkout 凭据，不用 secrets、不部署、不上传产物。PR 代码只在临时托管 runner 上运行，未使用 pull_request_target。固定 Action 来源：[checkout](https://github.com/actions/checkout)、[setup-node](https://github.com/actions/setup-node)、[pnpm/action-setup](https://github.com/pnpm/action-setup)。

### 运行时覆盖范围

运行时测试将人工 Vault 复制到独立临时目录，覆盖严格 JSON/版本结构、参数错误、扫描与只读性、中文路径、跨工作目录、空配置、站点资料、幂等稳定 ID、缺文件停用、保留资料/主题、输出隔离、硬链接/junction 越界、双进程竞争与持有者退出、并发 init、提交后响应丢失重试、版本冲突、取消及遗留临时文件。新增 planning.test.mjs 验证引用授权、资源来源合并、解析器语法边界、伪装图片、主动 SVG、缺失/歧义与路径错误，并检查只读命令前后的输入文件哈希。

bundle.test.mjs 另验证公开正文树、内容摘要与引用闭合、零文章站点、确定性重建、部分撤回、只读输入、校验与转换共享捕获字节、输出锁竞争、失去响应后的重读/幂等重试、暂存后进程退出、提交前取消、硬链接拒绝、父目录持锁行为及输出 junction 被替换后仍绑定原目标。生成内容包不代表网站已通过渲染或 UI 验收。

三平台执行共用写入测试，包括五个写入者同时安装事务目录标记、核对胜出者的配置，以及持锁目录改名。两种 APFS 卷分别在 16 个新目录内运行双进程初始化。POSIX 测试还模拟首次打开锁文件失败，验证真实互斥、载体复用和异常分类。正文、资源的哈希验证与抽象模型检查分别报告。

在仓库根运行 `pnpm run build`，再运行 `node --test tests/runtime/comments.test.mjs`。测试在内存 SQLite 上执行完整迁移清单，通过 D1 风格的语句适配器验证匿名提交、审核状态隔离、文章隔离、可选邮箱和分页。全量 `pnpm test` 包含此用例。同一用例文件通过 Worker fetch 入口发送标准 Request，并核验状态码和 JSON。限流使用测试绑定。恢复测试还会用临时端口启动本地服务并检查两个接口。
