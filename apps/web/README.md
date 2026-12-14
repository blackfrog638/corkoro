# 网站

已实现最小站点构建库。编译入口为 dist/apps/web/src/index.js，buildSite(bundlePath, outputDirectory, signal?) 生成独立 Astro 项目和静态网站；readSite(outputDirectory) 校验并定位当前站点。

src/render.ts 负责正文转义与链接，src/pages.ts 准备导航、标题、摘要、公共功能和页面，src/theme-api.ts 定义主题接口，src/themes/ 下的模板由构建流程自动注册，src/theme-styles.ts 管理响应式与明暗样式，src/index.ts 处理构建和版本切换。支持范围与示例见[运行手册](../../docs/runbook.md)，输出保证见[决策 0011](../../docs/decisions/0011-generated-site-publication.md)。

default 和 folio 共用公开内容包，不读取原始 Vault。用户在网站配置中选择模板并分享 JSON 预设，站点项目完全生成到独立输出。模板随工具发行，不加载外部 CSS、脚本或组件。见[主题开发指南](../../docs/themes.md)。
