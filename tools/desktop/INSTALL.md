# 从发行包安装 Corkoro

0.10.0 支持管理文章评论。安装或升级后，在插件设置 → 评论服务中保存公开服务地址，重新构建网站。选择管理环境，点击「测试并保存连接」。Windows 上已有 Corkoro 预览凭据时可直接导入。博客面板 → 审核评论可以处理待审留言、隐藏和恢复已批准留言，或按文章开放和关闭评论区。

准备 Node 26.13.0、pnpm 11.25.0 和用于发布的 Git。在 Obsidian 桌面版 1.14.4 或更新版本中创建并打开一个空库，再关闭该库。把桌面 ZIP 解压到库外的固定目录，保持目录内容完整。

在解压目录中打开终端，执行下面两条命令，把引号内的路径换成你的库。首次安装依赖时需要联网。

```sh
pnpm install --prod --frozen-lockfile
node install.mjs "你的 Obsidian 库路径"
```

如果库使用自定义配置目录，请把目录名作为最后一个参数，例如 `node install.mjs "D:\笔记" ".obsidian-work"`。安装程序会检查 CLI 协议，再把插件和本机运行路径写入该库。已经安装 Corkoro 的库会保留原设置并提示退出。

重新打开库，在「设置 → 第三方插件」中启用 Corkoro，打开插件设置，点击「测试连接」。填写库外的站点输出目录后，就可以扫描、选择文章和构建预览。发布时需要已有的 GitHub 仓库和分支。详见[图文使用手册](../../docs/obsidian-plugin-guide.md)。

解压目录是插件运行时使用的位置，请保留它。移动目录后，请到插件设置中更新 CLI 入口路径。

## 从旧版桌面包升级

关闭要升级的 Vault，保留旧运行时目录。将带有 `--upgrade` 安装器的新版 ZIP 解压到 Vault 外的新固定目录。在新目录执行：

```sh
pnpm install --prod --frozen-lockfile
node install.mjs --upgrade "你的 Obsidian 库路径"
```

使用自定义配置目录时，把目录名放在最后一个参数。安装器更新插件文件和本机 Node、CLI 路径，保留其他插件设置与选文。可以重复执行。重新打开库，点击「测试连接」并构建预览。已经发布的 0.6.3 ZIP 使用[该版本的手工升级步骤](https://github.com/blackfrog638/corkoro/blob/obsidian-0.6.3/tools/desktop/INSTALL.md#从旧版桌面包升级)。

### 安装意外中断时

普通切换错误会触发回滚。如果进程被强制关闭或回滚遇到文件占用，请保持 Vault 关闭，确认安装器已经退出，再检查 Obsidian 配置目录内的 `.corkoro-install-work`。若 `plugins/corkoro` 缺失且工作目录中有 `previous`，先把 `previous` 移回 `plugins/corkoro`，其中包含完整旧插件和设置。把残留工作目录改名留存，再重试升级。保留旧运行时，直到确认新版可用。

站点配置了 `site.address` 后，点击「构建并预览」，从预览页脚的「RSS 订阅」复制链接。正式发布后，请使用公开站点的同一入口订阅。
