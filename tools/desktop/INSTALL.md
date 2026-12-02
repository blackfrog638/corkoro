# 从发行包安装 Corkoro

准备 Node 26.13.0、pnpm 11.25.0 和用于发布的 Git。在 Obsidian 桌面版 1.14.4 或更新版本中创建并打开一个空库，再关闭该库。把桌面 ZIP 解压到库外的固定目录，保持目录内容完整。

在解压目录中打开终端，执行下面两条命令，把引号内的路径换成你的库。首次安装依赖时需要联网。

```sh
pnpm install --prod --frozen-lockfile
node install.mjs "你的 Obsidian 库路径"
```

如果库使用自定义配置目录，请把目录名作为最后一个参数，例如 `node install.mjs "D:\笔记" ".obsidian-work"`。安装程序会检查 CLI 协议，再把插件和本机运行路径写入该库。已经安装 Corkoro 的库会保留原设置并提示退出。

重新打开库，在「设置 → 第三方插件」中启用 Corkoro，打开插件设置，点击「测试连接」。填写库外的站点输出目录后，就可以扫描、选择文章和构建预览。发布时需要已有的 GitHub 仓库和分支。详见[图文使用手册](../../docs/obsidian-plugin-guide.md)。

解压目录是插件运行时使用的位置，请保留它。移动目录后，请到插件设置中更新 CLI 入口路径。

## 从 0.6.1 升级

关闭该 Vault。将新版 ZIP 解压到一个新目录，运行 `pnpm install --prod --frozen-lockfile`。把原运行时目录改名作为备份，然后将新版目录移动到原运行时的完整路径。将新版 `corkoro` 目录里的 `main.js`、`manifest.json` 和 `styles.css` 复制到库内已有的插件目录。保留该目录里的 `data.json`，它保存原有 CLI 路径和插件设置。重新打开库，确认插件版本为 0.6.2，并点「测试连接」。

站点配置了 `site.address` 后，点击「构建并预览」，从预览页脚的「RSS 订阅」复制链接。正式发布后，请使用公开站点的同一入口订阅。
