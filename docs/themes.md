# 主题开发与分享

作者可用两种方式参与。修改[示例预设](../examples/site/folio.theme.json)即可分享不同的排版与配色，收件人可以在插件内导入。要改变页面结构或增加模板，请向 Corkoro 仓库提交实现，随工具审查和发行。当前没有外部主题包加载器。

## 主题设计原则

**只在读者需要时给出说明。** 所有主题和共用组件都遵循这条原则。布局、图标或操作本身已经表达清楚的意思，省去重复的标题、引导语和用法介绍。图标按钮保留读屏名称。

例如，批注框直接展示选文。选区超长时再提示字数限制，提交成功后再说明审核状态。涉及隐私或不可撤销的操作，仍要在操作前说清后果。

## 可分享的配置

以下是一个完整的主题对象。导入插件时只粘贴这个对象。手动编辑时把它作为现有 `corkoro.config.json` 中 `theme` 的值，保留所有其他区块。不要把预设文件路径写进配置。

```json theme
{
  "name": "folio",
  "apiVersion": 1,
  "settings": {
    "colorMode": "system",
    "accentColor": "#346789",
    "palette": "slate",
    "articleLayout": "list",
    "contentWidth": 760,
    "homeLabel": "读书笔记"
  }
}
```

上例保留文集的页头和衬线正文，将首页改为列表。单个站点一次保存一套主题。换方案前用「生成主题 JSON」留存旧值，需要时再导入。主题设置会出现在公开内容包中，分享时只提供主题对象。不要填入密钥、私有路径或未公开资料。

## 设置与默认值

`name` 是内置模板标识。可选的 `apiVersion` 为数字 1，省略时按 1 解释。插件导出时会标明接口版本。下表列出 `settings` 字段。模式与强调色必填，表中这两行给出重置时的取值。其它字段可省略，渲染时使用对应模板的默认值。

| 字段 | 范围 | default | folio |
| --- | --- | --- | --- |
| colorMode | system 跟随系统、light 浅色、dark 深色 | system | system |
| accentColor | # 后接六位十六进制数，用于装饰 | #3b82f6 | #b54a2d |
| articleLayout | list 列表、cards 卡片 | list | cards |
| profilePosition | sidebar 侧栏、top 文章上方。窄屏下侧栏排在文章后 | sidebar | top |
| fontFamily | sans 无衬线、serif 衬线，使用本机字体 | sans | serif |
| palette | natural 自然、slate 雾蓝、warm 暖砂，均支持明暗模式 | natural | warm |
| contentWidth | 阅读区最大宽度，560 到 960 的整数，单位 px | 740 | 680 |
| fontSize | 14 到 24 的整数，以浏览器默认 16 px 换算为 rem | 17 | 18 |
| homeLabel | 网站标题上方的单行纯文本，1 到 48 个 UTF-16 码元，无首尾空白或控制字符 | 文字与记录 | 个人文集 |

未知字段、重复键、非整数尺寸、不兼容版本和未注册的模板均拒绝。预设只接受这些数据，不能附加 CSS、脚本、HTML 模板、字体或目录。题签按文字转义。头像、正文图片和封面仍由站点资料、文章和附件授权规则决定。保存与预览步骤见[运行手册](runbook.md#自定义网站主题)。

### 晨曦 · Dawn

`dawn` 默认采用列表、顶部资料、衬线字体、自然底色、808px 正文宽度、18px 字号和 `#a65d46` 强调色。首页显示题签「在日升月落之间，记下寻常。」此模板的 `system` 按读者本地时间显示天空，`light` 和 `dark` 分别从 12:00 和 22:00 开始。右上角时钟可临时切换时间。滚动阅读时正文背后的天空淡化。

文章页首组合标题、日期和完整封面，简介只在文章列表展示。Dawn 支持在当前页查看和放大封面及正文图片，点击空白处、关闭按钮或按 Esc 退出。作者已设置的图片链接保持原样。外链图片无法加载时，启用 JavaScript 的页面提供原图入口。长代码、宽表格和长公式可在各自区域横向滚动。分类和标签页先列出有对应属性的文章，选择某一项会显示该项下的文章，可通过链接分享筛选结果。

## 贡献内置模板

在 Corkoro 源码的 `apps/web/src/themes/` 中，每个主题占一个目录。先复制 [folio 的入口](../apps/web/src/themes/folio/index.ts)、[清单](../apps/web/src/themes/folio/theme.json)和[样式](../apps/web/src/themes/folio/styles.css)到新目录，例如 `sakura/`。保留原目录，修改副本即可。目录名直接作为配置的 `theme.name`。不要把整个源码目录放进 Vault。

1. 修改 `theme.json`。`label` 是插件显示名，须唯一。`apiVersion` 取 1，`defaults` 填全上表九个字段。目录名以小写英文字母开头，后续可用小写字母、数字和连字符，最长 48 个字符。保留 default 供初始化使用。主题根目录忽略点开头的条目，其余条目都按主题校验。
2. 在 `index.ts` 默认导出符合 [ThemeLayout](../apps/web/src/theme-api.ts) 的对象。可以复用[公共列表和阅读布局](../apps/web/src/theme-parts.ts)。可选的 `styles.css` 会附加到公共样式后面，直接内嵌到页面。文件名区分大小写。扫描时只读取清单和样式，编译后模板拥有普通工具源码的权限，接入前须审查来源。
3. `home` 接收站点标题、已解析设置、排序后的文章和作者区。文章含稳定 ID、标题、已加部署前缀的 URL、摘要、可选日期和封面地址及分类标签。保留全部文章链接和已配置的作者区，无文章时不生成空列表。
4. `document` 同时支持 article 和 page。保留正文、返回首页、分类标签和启用的评论。为支持[正文批注](decisions/0037-article-annotations.md)，用带有文章稳定 ID 的 `article.prose[data-content-id]` 包裹正文，评论区置于正文之外。模板可声明 `listOnlySummary: true`，将公开简介留在文章列表。可选 `friends` 缺省时使用公共友链列表。导航、搜索、分类标签索引、订阅入口、最终路由和公共页面框架由[渲染层](../apps/web/src/pages.ts)生成。
5. 仅以 Html 结尾的视图字段是已生成的 HTML 片段。其余文字、链接和属性用[公共转义函数](../apps/web/src/render.ts)处理，不再拼接 base。模板样式是工具自带的固定代码。禁止读取 Vault、配置原文、环境凭据和未选择材料，或让主题决定公开范围。当前不提供新静态资源加载接口。

运行 `pnpm run typecheck` 生成注册表并检查模板。运行 `pnpm run package:desktop` 重新构建 CLI 与插件，安装同一包的两个组件后，在「网站主题」选择新名称。仅在本机测试时无需 git add，提交时需包含整个新主题目录。自动生成的两个 `*.generated.ts` 文件由工具管理，不要手改或提交。

移除自定义主题前，先在旧版中切换到保留的主题并保存。移出该目录后重新构建。若配置仍引用缺失的主题，校验会拒绝，需恢复原主题或手动更正配置。使用新增主题的配置和内容包需要包含相同主题的工具构建。相同版本号的自制包也可能含有不同主题，请保留对应源码与安装包。

可选的 `header(settings, route)` 在公共导航后插入模板自带的页头内容，如 Dawn 的天空与时钟。`route` 是不含站点基路径的站内路由，模板可据此只在标签页加载词云脚本。仅允许随工具审查的代码，不能将配置或笔记作为脚本执行。

可选的 `categoryMark(index)` 为分类目录中的一级分类返回装饰性标记。参数为从 0 开始的排列序号。标记应设为 `aria-hidden="true"`，分类名、篇数、层级和链接由公共渲染层提供。

## 兼容性检查

在仓库根执行以下检查。建议先用 [pages-only](../tests/fixtures/vault/网站/pages-only.config.json) 验证零文章站点，再用 [selected](../tests/fixtures/vault/网站/selected.config.json) 核对文章和附件。

```powershell
pnpm run typecheck
pnpm run verify:docs
pnpm test
pnpm run verify:obsidian
pnpm run verify:sites
```

[运行时用例](../tests/runtime/theme.test.mjs)校验模板登记、版本、设置和转义。[整站验收](../tools/verification/sites.mjs)用真实 CLI 对比同一人工站点的两个版本，核对中文地址、文档、资源、RSS、搜索页数和评论 ID，验证不兼容输入保留旧站点。新增模板还需使用它实际生成网站，检查桌面和移动宽度的导航、正文、图片、长代码和搜索跳转。发布范围遵循[发布协议](publication.md)，代码接入边界见 [ADR 0031](decisions/0031-theme-api.md)。
