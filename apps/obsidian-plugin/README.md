# Corkoro Obsidian 桌面插件

新版产品方向、交互流程和界面草案统一在 [DESIGN.md](DESIGN.md) 编辑。下文介绍当前实现。

在 Obsidian 里扫描笔记、管理公开清单、检查发布范围并预览本地博客。需要上线时，在面板核对已有 GitHub 博客分支的差异，提交到本地分支，再确认推送。适配层调用同一套 Corkoro CLI。站点资料、附件目录和主题设置沿用 Vault 内的 JSON 配置。[设计决策](../../docs/decisions/0018-obsidian-desktop-local-preview.md)

从安装到发布的完整操作见[图文使用手册](../../docs/obsidian-plugin-guide.md)。

插件与 CLI 必须使用同一发行版本，版本号来自[桌面契约](../../packages/content-contract/src/desktop.ts)。构建时由 manifest.template.json 生成完整插件 manifest，安装方法见[安装步骤](../../tools/desktop/INSTALL.md)。

测试文章列表时，在「已选」搜索一篇未选草稿，切到「添加文章」才能找到。修改草稿正文应保留当前筛选和焦点。修改选文属性后核对清单。切换评论管理连接应清空计数并停止提醒。

## 从源码构建与安装

使用 Obsidian 桌面版 1.14.4 或更新版本。在仓库根目录运行以下命令。使用 `.node-version` 指定的 Node，并保留配套仓库和已安装依赖，供插件调用 CLI。

```powershell
pnpm install --frozen-lockfile
pnpm run build
pnpm run build:obsidian
```

1. 在 Obsidian 新建一个本地测试 Vault，或将 `tests/fixtures/vault` 复制到独立目录后打开。将 `apps/obsidian-plugin/dist/corkoro` 整个目录复制到测试 Vault 的 `.obsidian/plugins/` 下。若自定义了配置目录，使用「设置 → 第三方插件」中的文件夹按钮定位插件目录。
2. 在「设置 → 第三方插件 → 已安装插件」启用 Corkoro，然后打开 Corkoro 设置。填写本机 Node 可执行文件和本仓库 `dist/tools/cli/src/main.js` 的绝对路径，点击「测试连接」。Windows 上可运行 `(Get-Command node.exe).Source` 查到 Node 路径。
3. 在命令面板搜索 `Corkoro`，打开「打开博客面板」。默认配置是当前 Vault 内的 `网站/corkoro.config.json`。已有配置可在插件设置中指定。首次初始化前，在设置填写 Vault 外的输出目录绝对路径。若使用仓库样例配置，将其 `output.directory` 改到测试 Vault 外的独立目录。

## 桌面验收

运行 `pnpm run verify:obsidian`，使用临时人工 Vault 验证选文授权、检查、计划、预览、本地分支提交及停用。测试直接加载打包后的插件并模拟 Obsidian 宿主，另用延迟响应覆盖关闭重开、切换目标及发布确认失效。以下步骤在 Obsidian 桌面端复核真实交互。

1. 在人工 Vault 新建两篇简单笔记，从侧边栏打开博客面板，点击「初始化空清单」。核对目录和属性名，启用属性选文。
2. 在 Bases 批量勾选 blog_publish，打开面板核对两篇文章，取消一篇后确认笔记属性变为 false。在「添加文章」中搜索名称重新勾选，核对 ID 和网址不变。查看计划并构建预览。
3. 给已选笔记添加指向未选笔记的双链，保存后再次检查。面板应显示阻断诊断，上一版预览仍可打开。移除引用后，选入另一篇文章，停用第一篇并重新构建。新站点应只显示仍启用的文章，原始笔记仍可在 Vault 中打开。
4. 点击「停止预览」或禁用插件，再访问原预览链接，确认本地服务已退出。遇到构建响应丢失时，用「预览已有构建」核对输出版本。

插件还支持比较当前构建与本地博客分支。填写博客仓库绝对路径及分支后，点击「核对并发布」自动构建和比较，也可在高级工具中点「查看发布差异」复核已有构建。核对差异后点击「确认并提交到本地分支」。在提交前设置 GitHub HTTPS 地址后，面板可确认推送并查询 Pages 状态。设置页也可以读取多个远端，或将已有发布分支克隆到专用目录。移动端和社区插件目录分发属于后续工作。
