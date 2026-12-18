# Corkoro Obsidian 桌面插件使用手册

适用于源码桌面包 0.17.0（桌面协议 3）。更新于 2026 年 12 月 18 日。插件只连接同一发行版本的 CLI。后文旧版实测与截图保留对应版本的操作名称。

Corkoro 可以在 Obsidian 中选择要公开的文章、检查引用、构建并预览静态博客。要发布到 GitHub Pages，由你准备博客仓库，在插件中核对差异并提交本地分支，随后确认推送并查询 Pages 状态。

```mermaid
flowchart LR
    A["Obsidian Vault"] --> B["选择公开文章"]
    B --> C["检查发布计划"]
    C --> D["构建并在本地预览"]
    D --> E["查看分支差异并确认本地提交"]
    E --> F["确认推送并查询 Pages 状态"]
```

## 工作台速览

- **博客**提供本地预览和整站发布。站点地址、个人资料、友链及主题在 Vault 的网站配置中维护。最近记录显示同一选文范围、远端与分支最近五个提交的最后状态。
- **文章**可以搜索和勾选笔记，查看本次对比有变化的文章和已停用文章。标题打开源笔记，更多菜单提供预览和评论入口。笔记文件菜单也能直接进入。文章预览会构建整站，未选文章不会自动加入。
- **评论**打开所选环境的待审队列，切换到已公开或已隐藏即可管理可见性。角标显示已加载的待审数。单篇筛选逐批读取，满 50 条时可加载更多。「评论权限」先查状态，再核对目标并确认修改。连接设置在「设置 → Corkoro → 评论」。
- **检查、发布计划与高级工具**收纳只读 JSON、配置检查、计划、已有预览与分支差异。

### 本地预览中的评论

若预览评论服务只允许固定的本机来源，例如 `http://127.0.0.1:4327`，在「设置 → Corkoro → 评论 → 本地预览端口」填写 `4327`，重新点击「本地预览」。留空时自动分配端口。若指定端口已被占用，请先停止占用它的预览。管理连接和文章页分别使用管理地址和公开地址，还需在「评论权限」确认目标文章已开放。

### 编辑友链

如果配置中的 `site.friends` 引用 Markdown 文件，在「编辑网站资料」点击「打开友链笔记」，或直接在 Vault 中打开该文件。先保存表单的其他更改。按行增删友链，头像列可留空。保存笔记并重新预览。原有内联数组仍通过表单维护。[表格示例](runbook.md#独立友链表)

### 自定义网站主题

1. 从「建站与连接 → 编辑网站资料」打开「网站资料与外观」。「网站主题」列出当前工具包中的模板。默认主题使用文章列表和侧栏，文集使用卡片和顶部作者资料。带「晨曦 · Dawn」的工具包支持随时间变化的天空。选中 Dawn 后可点「恢复本主题默认值」，保存后再点「本地预览」。
2. 调整模式和强调色。展开「自定义布局与排版」设置文章排列、作者资料位置、底色、字体、阅读宽度、正文字号和首页题签。选择「跟随主题」或清空数字与题签，即可跟随所选模板。切换模板保留已填设置，「恢复本主题默认值」会重置表单中的主题选项。
3. 如需留存当前方案，在切换前展开「分享与导入主题」，点「生成主题 JSON」并复制到自己的文件。导入时粘贴单个主题对象，点「应用到表单」。只会导入主题设置。请核对题签等公开文字，不要粘贴整份网站配置。
4. 点「保存网站资料」，回到「博客」重新点「本地预览」。保存前关闭弹窗可放弃修改。遇到版本冲突，重新打开资料编辑器核对最新值。换主题不改变网址和评论归属，线上外观在另行发布后才会改变。

### 0.12.0 作者工作台

1. 展开「完善博客」进入对应步骤。在右上角「建站与连接 → 编辑网站资料」设置名称、网址、子路径和配色。展开「作者与社交链接」填写作者、简介、头像相对路径和平台链接。保存后用本地预览检查，确认资料适合公开。
2. 首页展示最近修改和最近加入。首次使用时加入顺序以清单顺序补足。修改时间和本地选文用于估算待核对数量。发布前仍需对比完整构建，尤其注意换址和移出。展开搜索索引分组可核对 Pagefind 文件。
3. 文章搜索仅匹配当前范围。点「添加文章」查找未选笔记。选择分类、排序和「显示字段」调整列表。分类、日期和标签来自设置的属性映射。分类列表从父到子组成路径，选择父分类时也会显示子分类文章。评论数来自当前会话中最近一次批量查询。
4. 在「评论 → 评论权限」查询全部权限。勾选后最多同时修改 50 篇，按提示复核环境、地址、文章和 ID。旧管理服务只支持单篇操作。自动检查默认关闭，在设置中可选择 5、15、30、60 分钟间隔、状态栏和通知。关闭工作台后仍可提醒，重新保存管理连接后需要重新开启。

2026-12-13 在 Windows 的独立 Obsidian 库验收，222 篇人工笔记中选入 36 篇。修改普通正文未触发选文同步，改选文属性后清单变为 37 篇，复原后为 36 篇。通过本地预览核对了网站标题和作者。使用本地评论服务检查了批量查询、取消、确认和待审计数。以下截图来自桌面版。

![未连接 GitHub 时的博客首页](assets/obsidian-plugin/dashboard12.png)

![按分类筛选的文章列表](assets/obsidian-plugin/articles12.png)

![桌面版窄面板布局](assets/obsidian-plugin/narrow12.png)

![编辑网站资料和主题](assets/obsidian-plugin/edit12.png)

![在窄面板选择文章并核对评论权限](assets/obsidian-plugin/access12.png)

### 0.11.0 Windows 实机验收

2026-12-12 使用独立 Obsidian 配置和人工库完成空清单初始化、选文、中文路径预览、停止预览、本地分支提交及重开工作台。取消选文后看到了原网址及移除清单，重新选入后核对了 ID 和网址。引用未选草稿时构建被阻止。工作台宽 366 像素和评论区宽 356 像素时均无横向溢出。窄宽度测试在桌面版进行。

![工作台核对整站变化](assets/obsidian-plugin/workspace.png)

上图的本地差异来自真实构建和本地 Git 仓库。推送和 Pages 使用本地模拟响应，测试了部署中转为已上线，没有上传文章。站点缓存和真实部署仍需在目标环境验证。

![文章的变化筛选](assets/obsidian-plugin/workspace-articles.png)

![评论管理](assets/obsidian-plugin/workspace-comments.png)

本地 SQLite 服务验证了权限开放和留言审核。测试程序代答本地确认框，依次批准、隐藏、恢复，公开列表数量从 0 变为 1、0、1。

## 1. 安装与连接 CLI

使用 Obsidian 桌面版 1.14.4 或更新版本。第一次验收建议新建独立的测试 Vault，在 Obsidian 中打开一次，再关闭该库。

在源码根目录执行 `pnpm run package:desktop`，将 `dist/corkoro-desktop-0.17.0.zip` 解压到 Vault 外的固定目录。准备 Node 26.13.0 和 pnpm 11.25.0，在解压目录运行以下命令。安装后重新打开库，启用 Corkoro 并点击「测试连接」。

```sh
pnpm install --prod --frozen-lockfile
node install.mjs "你的 Obsidian 库路径"
```

升级时先关闭测试库，按[安装说明](../tools/desktop/INSTALL.md)同时更新插件和配套 CLI。

已有配套 CLI、使用插件小包时，按下面的步骤手工配置。

1. 把安装包中的 `corkoro` 目录放入测试 Vault 的 `.obsidian/plugins/`，确认目录下有 `manifest.json`、`main.js` 和 `styles.css`。使用自定义 Obsidian 配置目录时，从「第三方插件」页面打开实际插件目录。
2. 在「设置 → 第三方插件 → 已安装插件」启用 Corkoro，再打开插件设置。
3. 填写下表中的路径，点击「测试连接」。成功时会看到“插件与 CLI 版本一致，已扫描当前 Vault”。

| 设置项 | 填写示例 | 说明 |
| --- | --- | --- |
| Node 可执行文件 | `C:/Program Files/nodejs/node.exe` | 填本机 Node 的绝对路径。Windows 可用 `(Get-Command node.exe).Source` 查询。 |
| Corkoro CLI 入口 | `E:/dev/corkoro/dist/tools/cli/src/main.js` | 填配套构建中 CLI 入口的绝对路径。 |
| 网站配置文件 | `网站/corkoro.config.json` | Vault 内的配置路径，默认值可直接使用。 |
| 初次建站的输出目录 | `E:/generated/corkoro-demo` | 填 Vault 外的绝对路径。已有站点使用配置里的 `output.directory`。 |

如果手边只有源码，在 Corkoro 仓库根目录使用 [指定的 Node 版本](../.node-version)运行以下命令。建好后安装 `apps/obsidian-plugin/dist/corkoro` 目录。保留工具仓库及其依赖，供插件调用 CLI。

```powershell
pnpm install --frozen-lockfile
pnpm run build
pnpm run build:obsidian
```

## 2. 选择文章并检查公开范围

1. 点击左侧书本图标，或在命令面板执行 Corkoro「打开博客面板」。首次建站点击「初始化空清单」，插件先扫描 Vault。
2. 核对选文目录和属性名。默认使用 `blog_publish`，可在设置的「是否发布 · 笔记属性名」修改。点击一次「启用属性选文」。该目录内只有指定属性为布尔值 true 的文章会纳入清单，false 或缺少属性会停用。
3. 在笔记或 Bases 中把该属性设为复选框并勾选，或直接在「文章 → 添加文章」搜索名称或路径后勾选。默认只列已选文章。首次选入默认以文件名作为网址，名称冲突或不合法时用文章 ID。请核对网址是否适合公开。
4. 在「博客」展开高级工具，点击「查看发布计划」，确认文章、页面、站点资料和附件符合预期。

| 场景 | 预期行为 |
| --- | --- |
| 刚初始化，清单与站点资料均为空 | 启用选文前保持空清单。启用后仍无公开内容时，计划显示暂不可构建。 |
| 已选文章链接到未选笔记 | 计划报告 `UNPUBLISHED_TARGET` 等阻断信息。按诊断修正链接，或显式选入确实要公开的目标。 |
| 文章引用本地图片 | 在配置的 `source.assetRoots` 填写允许查找的目录。计划会列出被引用的支持资源及来源。 |
| 需要关于页、头像或友链 | 在同一份配置的 `site` 区块中填写。关于页通过 `site.pages` 显式启用。 |

第一次试用可以在测试 Vault 里新建一篇没有链接和附件的 Markdown，单独选中它。如果使用[仓库样例](../examples/site/README.md)，「起步.md」链接到「相关阅读.md」，成功构建时需要同时选中两篇，并按样例配置附件目录。

## 3. 构建、预览和停用

1. 保存正在编辑的笔记。在「博客」点击「本地预览」，成功后点击「打开本地预览」。
2. 检查首页、文章链接、图片和搜索。站点配置了项目子路径时，也检查导航和搜索是否仍然可用。
3. 取消勾选会写回 false。删除该属性也会移出文章。重新勾选保留 ID 和网址。变化摘要对比上次本地构建，线上变化要等部署成功。
4. 配置了 `site.address` 时，页脚提供「RSS 订阅」。阅读器通过此链接获取已选文章。撤回文章后，重新构建即可检查订阅源是否同步更新。
5. 验收完点击「停止预览」。

![Corkoro 实际生成的博客首页，文章列表只显示第二篇](assets/obsidian-plugin/preview.png)

*实际浏览器截图。这个人工验收站点停用「起步」并重新构建后，首页只列出「第二篇」。*

### 常见故障

| 现象 | 怎么处理 |
| --- | --- |
| 测试连接失败 | 检查 Node 和 CLI 入口的绝对路径。使用完整桌面包时，确认解压目录仍在原位，并在该目录执行 `pnpm install --prod --frozen-lockfile`。从源码安装时，在工具仓库安装依赖并运行 `pnpm run build`。 |
| 提示先保存笔记 | 保存提示中的 Markdown，再重试。构建使用磁盘上的内容。 |
| 构建中断，结果未知 | 点「预览已有构建」核对当前输出版本，再决定是否重试。 |
| 选文操作中断或格式错误 | 核对提示中的笔记和配置，修正后点「重试同步」。选文变化后先重新构建再提交或推送。 |

## 4. 发布到 GitHub Pages

### 首次准备

**新库首次发布到已有博客时，先展开「核对并发布 → 本次移除」。** Corkoro 会按新库这一次的构建更新整个站点。旧站由 Corkoro 发布过的文章，即使从未出现在新库中，也可能随本次部署下线；只被旧文章引用的图片也可能一起移除。如果列表中有需要保留的页面或图片，请先回到维护原博客的库，把新文章加入那里的发布清单，重新构建并核对差异。

准备独立的 GitHub 博客产物仓库，在本机配置 Git 提交者和 Git HTTPS 凭据。发布分支应在本地和远端都已有提交。使用分支发布时，可在该分支根目录预先放置空的 `.nojekyll`，让 Pages 直接提供静态产物。到 GitHub 仓库的 **Settings → Pages** 选择 **Deploy from a branch**、发布分支和 `/(root)`。[GitHub Pages 官方说明](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

对于 `https://OWNER.github.io/BLOG/` 形式的项目站，将网站配置中的 `site.address.origin` 设为 `https://OWNER.github.io`，将 `site.address.base` 设为 `/BLOG/`，然后重新构建。根路径站点用 `/`。

### 在插件设置连接仓库

- **已经克隆到本机**：填写「博客仓库本地目录」的绝对路径和「发布分支」，点「读取远端」，选择要推送的 GitHub HTTPS 地址。若已有仓库使用 SSH，可直接填同一仓库的 HTTPS 地址，并配置本机 HTTPS 凭据。
- **只有 GitHub 链接**：粘贴仓库 HTTPS 地址并填写已有发布分支。在「博客仓库本地目录」填写 Vault 外一个尚不存在的目录，确保父目录已存在，然后点「克隆到本机」。插件为该分支建立专用裸仓库，文件不会出现在 Obsidian 笔记列表中。如果克隆失败留下目录，可检查错误后选择另一个新目录重试。
- 点「测试 GitHub 连接」。看到远端提交号表示该分支可读。推送使用系统 Git 凭据管理器；插件设置只需填写仓库地址。私有仓库查询 Pages 状态还需要为启动 Obsidian 的环境配置具备 Deployments 读取权限的 `GH_TOKEN`。

![Obsidian 显示远端分支可读和 CLI 桌面协议兼容](assets/obsidian-plugin/github-connection.png)

### 每次发布

在插件设置填写「博客仓库本地目录」和「发布分支」，在「博客」点「核对并发布」，插件将重新构建整站并比较。报告显示指定本地分支的基准提交，以及新增、更新、保留、未变化和冲突文件。停用文章后，查看「本次移除」中的旧页面、独占资源及过期索引文件。有新增、更新或移除且没有冲突时，点「确认并提交到本地分支」。目标分支须未被任何工作区检出。若提示快照或分支变化，重新查看差异再确认。如果提交前已配置 GitHub 地址，面板会保存本次提交信息。核对推送按钮上的仓库、分支和提交号，点击「确认推送」。远端确认后会自动查询 Pages。若部署中或记录暂时未知，每隔 15 秒重查，最多追加 8 次。关闭工作台后可以手动「查询 Pages 状态」。遇到断网或推送响应丢失，重开面板，点「核对推送状态」查看目标提交是否已到达远端。先推送这次提交，再准备下一次本地提交。若远端分支已变化，先核对分支历史，重新基于远端准备发布。

若是在配置 GitHub 地址前完成了本地提交，可用下方第一段命令设置变量并生成快照文件，执行到 `WriteAllText` 为止。然后将面板上的三个完整值按顺序填入以下命令。推送前请核对 `$remote`。

```powershell
pnpm --silent upload:site $snapshot $repo $branch $remote "基准提交" "本地提交" "快照标识"
```

![在博客面板核对仓库、分支和提交号](assets/obsidian-plugin/confirm-github-push.png)

2026 年 11 月 27 日在 Obsidian 1.15.1 实测，人工文章从桌面插件推送到私有仓库的 main 分支。GitHub 报告提交 a3327757 部署成功，浏览器可以打开文章。私有仓库的部署 API 在缺少读取凭据时返回 404，此时可以在已登录的浏览器核对对应提交的 Actions 记录。[本次部署](https://github.com/blackfrog638/corkoro-obsidian-acceptance/actions/runs/45957049252)

![浏览器打开已上线的人工文章](assets/obsidian-plugin/pages-article.png)

### 全程使用终端发布

从 Corkoro 工具仓库根目录运行以下 PowerShell 命令。先替换输出目录、博客仓库本地路径、分支和远端 URL。执行 `deploy` 时，发布分支须处于未被任何工作区检出的状态。

先捕获静态网站并查看差异。核对 `add`、`update`、`preserve` 和 `conflict` 列表。

```powershell
$out = "E:/generated/corkoro-demo"
$repo = "E:/sites/my-blog"
$branch = "gh-pages"
$remote = "https://github.com/OWNER/BLOG.git"
$snapshot = Join-Path ([IO.Path]::GetTempPath()) "corkoro-$([guid]::NewGuid()).json"

$payload = pnpm --silent package:site $out
if ($LASTEXITCODE -ne 0) { throw "快照生成失败" }
[IO.File]::WriteAllText($snapshot, $payload, [Text.UTF8Encoding]::new($false))
$diff = pnpm --silent compare:site $snapshot $repo $branch
if ($LASTEXITCODE -ne 0) { throw "请核对比较错误或冲突" }
$review = $diff | ConvertFrom-Json
$review | Format-List
```

确认差异后，在同一终端提交并推送同一份快照。将最后一条命令中的 `OWNER/BLOG` 替换为仓库名。

```powershell
$deployArgs = @(
  "--snapshot", $snapshot, "--repo", $repo, "--branch", $branch,
  "--expected", $review.commit, "--deployment-id", $review.deploymentId, "--json"
)
$reply = pnpm --silent corkoro deploy @deployArgs
if ($LASTEXITCODE -ne 0) { throw "本地提交失败，请先核对分支" }
$local = $reply | ConvertFrom-Json
pnpm --silent upload:site $snapshot $repo $branch $remote $review.commit $local.data.commit $review.deploymentId
if ($LASTEXITCODE -ne 0) { throw "请先核对远端提交状态" }
pnpm --silent corkoro status --repo OWNER/BLOG --branch $branch --expected $local.data.commit --json
```

推送成功表示远端分支已更新。查询同一提交时，`state: live` 表示 Pages 部署记录已成功。遇到 `pending` 时可稍后重查。

**停用并重新发布。** 照常构建、核对差异、提交并推送。部署完成后打开旧网址验证 404。仍被当前站点引用的图片会保留。首次从旧版升级时，若历史提交无法还原完整快照，请核对「保留」列表；这些路径仍可能在线。

### 0.6.0 停用文章的线上验收记录

2026-11-28，在 GitHub Pages 验收站点发布两篇共用一张图片的人工文章。第一轮通过 CLI 发布（`65a47a3`）并下线（`2292c17`）。第二轮重新发布同一篇 `Retireprobe`（`c7eaecac`），随后在 Windows 的 Obsidian 1.15.0 中打开 Corkoro 0.6.0 博客面板，完成以下操作。

1. 点击「读取清单」，找到路径为 `retireprobe` 的「停用验收.md」，点击该行的「停用」。该行显示「已停用」，按钮变为「恢复」。
2. 点击「构建并预览」，等待面板显示「网站已构建，预览可以打开」，再点击「查看发布差异」。
3. 展开「本次移除」。本次有四项，包括旧文章 `retireprobe/index.html` 和三个旧搜索索引文件。两篇文章共用的图片仍由「验收样例」引用。
4. 点击「确认并提交到本地分支」，再核对提交号、仓库和分支并点击「确认推送」。本次面板确认远端 `main` 已收到 `85ad148e`。等 Pages 更新后，用下表逐项检查公开站点。

![真实 Obsidian 面板中展开的「本次移除」列表，列出文章页面和三个旧搜索索引文件](assets/obsidian-plugin/withdrawal-review.jpg)

| 访客操作 | 停用前 | 下线部署完成后 |
| --- | --- | --- |
| 打开原文章地址 `/retireprobe/` | HTTP 200 | HTTP 404 |
| 在首页找文章链接 | 有 | 无 |
| 在站内搜索 `Retireprobe` | 找到该文章 | 零条结果 |
| 在站内搜索「插件」并打开保留文章 | 找到，HTTP 200 | 找到，HTTP 200 |
| 打开保留文章引用的共用图片 | HTTP 200 | 同一图片地址返回 HTTP 200 |

### 0.6.1 从正式安装包发布第一篇文章

在 Windows 的 Obsidian 1.15.1 中，用 GitHub Release 的完整安装包安装到新库。「测试连接」直接通过；扫描得到两篇人工笔记，在面板中只选择「首装公开样例」。本地预览首页链接到 `first-install/`，打开后可读到样例正文。

从面板把该构建推送到已有 Pages 验收站（`a229b75a`）后，公开首页和新文章都返回 HTTP 200，原文章 `acceptance/` 返回 404，与提交前的移除列表一致。

验收后另建恢复提交 `183bce92`，其文件树与验收前的 `39ac27d1` 完全一致。2026-12-02 从公开站点复查：首页重新链接到原文章，正文和原图片均返回 HTTP 200；临时文章返回 404。站内搜索「插件」能找到原文章，搜索临时正文中的 `Lantern` 返回零条结果。

### 0.6.2 从旧版升级并验证 RSS

在 Windows 的独立测试库里，用 0.6.1 建立两篇文章的清单，按升级步骤安装 0.6.2 后，插件设置和站点配置的 SHA-256 摘要与升级前一致。在 Obsidian 1.15.0 的博客面板点击「构建并预览」，从页脚打开「RSS 订阅」，可见两篇文章的网址都包含配置的 `/blog/` 子路径。停用第一篇并重建后，浏览器和 .NET 订阅阅读组件均只读到第二篇，其 GUID 与原文链接保持一致。

### 0.6.3 无一级标题的笔记

在 Windows 测试库中，用 0.6.2 选择只有正文的 `花园观察手记.md`，构建时显示文章 ID。升级到 0.6.3 后，插件设置、站点配置和笔记的文件摘要与升级前一致。在 Obsidian 1.15.1 的博客面板点击「构建并预览」，首页、文章页和 RSS 均显示「花园观察手记」。文章仍使用原路径 `/blog/garden/`，评论关联和 RSS GUID 仍为 `garden-acceptance`。

更多细节见[发布范围协议](publication.md)和[运行手册](runbook.md)。

### 0.7.0 属性选文与面板

2026-12-06 在 Windows、Obsidian 1.15.1 的独立人工库，从侧边栏打开面板，初始化并启用属性选文。在 Bases 勾选两篇，面板取消后核对表格、正文和其他属性，搜索重新勾选并核对 ID。验证构建预览、本地 Git 差异和提交、删除属性后移出摘要、旧构建拦截、模拟写入失败及重试。在 650 px 与 390 px 的桌面弹窗中检查清单无横向溢出。未向线上推送或部署。

## 0.8.0 文章公开属性

打开「设置 → Corkoro → 文章公开属性 → 设置公开属性」。填写笔记属性名，留空关闭。例如发布时间填 blog_date，简介填 blog_summary，封面填 blog_cover，文章标题填 blog_title，网址后缀填 blog_slug。保存后在已选笔记填写对应值。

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

## 0.9.0 核对文章更新和旧链接

构建后点「查看发布差异」对比本地分支，或核对面板显示的 HTTPS 地址后点「对比线上文章」。后者无需配置 Git，读取 site.address 下的公开内容包。按稳定 ID 列出新增、移出、更新、换址及旧网址被复用的情况。线上读取失败时检查站点地址、文件是否公开以及 32 MiB 大小限制。线上比较仅反映读取时取得的内容包，可能受站点缓存影响。完整文件差异和 Pages 状态仍需分别核对。

Windows 人工库验证了本地分支和模拟线上响应，650 px 和 390 px 弹窗分别并排和上下显示换址。未对真实博客发起请求。
