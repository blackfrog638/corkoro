import { Reminders } from "./reminders.js";
import { editSite } from "./site-editor.js";
import { CommentsModal } from "./comments.js";
import { githubUrl } from "../../../packages/content-contract/src/github.js";
import { lstat, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import {
  FileSystemAdapter,
  MarkdownView,
  TFile,
  Modal,
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
} from "obsidian";
import {
  configSchema,
  selectionProperty,
  parseJson,
} from "../../../packages/content-contract/src/index.js";
import { taxonomySettings } from "../../../packages/content-contract/src/taxonomy.js";
import {
  hash,
  canonical,
  forbidden,
} from "../../../packages/publisher/src/files.js";
import {
  checkDesktopProtocol,
  runGithub,
  describeDiagnostics,
  launchPreview,
  runCli,
  type CliLocation,
  type PreviewResult,
} from "./cli.js";
import { BlogView, BLOG_VIEW } from "./blog-view.js";

interface CorkoroSettings extends CliLocation {
  reminders: string;
  interval: string;
  statusBar: string;
  notify: string;
  commentProfile: string;
  productionAdminOrigin: string;
  previewAdminOrigin: string;
  previewPort: string;
  configPath: string;
  outputDirectory: string;
  blogRepository: string;
  publishBranch: string;
  remote: string;
  pushedCommit: string;
  activity: string;
  columns: string;
  sort: string;
  history: string;
  receipt: string;
  selectionKey: string;
  selectionScope: string;
  builtSelection: string;
  builtArticles: string;
  committedSelection: string;
}

const defaults: CorkoroSettings = {
  reminders: "",
  interval: "15",
  statusBar: "yes",
  notify: "no",
  commentProfile: "environment",
  productionAdminOrigin: "",
  previewAdminOrigin: "",
  previewPort: "",
  nodePath: "",
  cliPath: "",
  configPath: "网站/corkoro.config.json",
  outputDirectory: "",
  blogRepository: "",
  publishBranch: "",
  remote: "",
  pushedCommit: "",
  activity: "",
  columns: "分类,日期",
  sort: "最近修改",
  history: "[]",
  receipt: "",
  selectionKey: "blog_publish",
  selectionScope: "",
  builtSelection: "",
  builtArticles: "",
  committedSelection: "",
};

function relativeInside(directory: string, file: string) {
  const relative = path.relative(directory, file);
  if (
    !relative ||
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  ) {
    throw new Error("文件必须位于指定目录内。");
  }
  return relative.split(path.sep).join("/");
}

export default class CorkoroPlugin extends Plugin {
  reminders = new Reminders(this);
  pendingCount = "";
  displayCount(count: string) {
    this.pendingCount = count;
    this.views.forEach((v) => v.updateCount(count));
  }
  async openInbox() {
    await this.openBlog();
    this.views[0]?.comments();
  }
  commentCounts = new Map<string, number>();
  settings = { ...defaults };
  publishingSettings() {
    const s = this.settings;
    return JSON.stringify([
      s.nodePath,
      s.cliPath,
      s.configPath,
      s.selectionKey,
      s.selectionScope,
      s.blogRepository,
      s.remote,
      s.publishBranch,
      s.outputDirectory,
    ]);
  }
  private get views() {
    return this.app.workspace
      .getLeavesOfType(BLOG_VIEW)
      .map((l) => l.view)
      .filter((v): v is BlogView => v instanceof BlogView);
  }
  private async openBlog(
    file?: TFile,
    action?: "select" | "preview" | "comments",
  ) {
    const ws = this.app.workspace;
    let leaf = ws.getLeavesOfType(BLOG_VIEW)[0];
    if (!leaf) {
      leaf = ws.getLeaf("tab");
      await leaf.setViewState({ type: BLOG_VIEW, active: true });
    }
    await ws.revealLeaf(leaf);
    if (leaf.view instanceof BlogView) leaf.view.navigate(file?.path, action);
  }
  settingsDialog() {
    const modal = new Modal(this.app);
    modal.setTitle("建站与连接");
    const panel = new CorkoroSettingsTab(this);
    panel.display();
    modal.contentEl.append(panel.containerEl);
    modal.onClose = () => panel.hide();
    modal.open();
  }
  connectionChanged() {
    this.commentCounts.clear();
    this.displayCount("");
    this.views.forEach((v) => v.connectionChanged());
  }
  refreshBlog() {
    this.views.forEach((view) => view.notesChanged());
  }
  private previewProcess?: ReturnType<typeof launchPreview>;
  preview?: PreviewResult;
  private unloaded = false;
  private previewGeneration = 0;

  async onload() {
    const saved = (await this.loadData()) as Partial<CorkoroSettings> | null;
    for (const key of Object.keys(defaults) as (keyof CorkoroSettings)[]) {
      if (typeof saved?.[key] === "string") this.settings[key] = saved[key];
    }
    this.reminders.configure();
    this.addSettingTab(new CorkoroSettingsTab(this));
    this.registerView(BLOG_VIEW, (leaf) => new BlogView(leaf, this));
    const open = () => this.openBlog();
    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file) => {
        if (!(file instanceof TFile) || file.extension !== "md") return;
        for (const [title, action, icon] of [
          ["管理这篇笔记的发布", "select", "book-open"],
          ["预览这篇文章", "preview", "eye"],
          ["查看文章评论", "comments", "messages-square"],
        ] as const)
          menu.addItem((item) =>
            item
              .setSection("corkoro")
              .setIcon(icon)
              .setTitle("Corkoro · " + title)
              .onClick(() => this.openBlog(file, action)),
          );
      }),
    );
    this.addCommand({
      id: "current-note",
      name: "管理当前笔记的发布",
      editorCallback: (_, ctx) => {
        if (ctx.file) void this.openBlog(ctx.file, "select");
      },
    });
    this.addCommand({
      id: "open-publishing",
      name: "打开博客面板",
      callback: open,
    });
    this.addRibbonIcon("book-open", "打开 Corkoro 博客面板", open);
    const changed = (file: { path: string }) => {
      if (file.path.endsWith(".md")) this.refreshBlog();
    };
    this.registerEvent(
      this.app.vault.on("modify", (file) => {
        this.views.forEach((v) => v.fileEdited(file.path));
      }),
    );
    if (this.app.metadataCache)
      this.registerEvent(
        this.app.metadataCache.on("changed", (file, _, cache) =>
          this.views.forEach((v) =>
            v.metadataChanged(file.path, cache.frontmatter),
          ),
        ),
      );

    this.registerEvent(this.app.vault.on("create", changed));
    this.registerEvent(this.app.vault.on("delete", changed));
    this.registerEvent(this.app.vault.on("rename", () => this.refreshBlog()));
  }

  onunload() {
    this.unloaded = true;
    this.reminders.stop();
    this.views.forEach((view) => view.shutdown());
    void this.stopPreview();
  }

  get vaultDirectory() {
    const adapter = this.app.vault.adapter;
    if (!(adapter instanceof FileSystemAdapter))
      throw new Error("Corkoro 需要桌面本地 Vault。");
    return adapter.getBasePath();
  }

  async configFile() {
    const requested = path.resolve(
      this.vaultDirectory,
      this.settings.configPath,
    );
    if (forbidden(requested))
      throw new Error("请选择 Vault 中的普通配置目录。");
    try {
      if ((await lstat(requested)).isSymbolicLink()) {
        throw new Error("请在设置中直接选择配置文件，避免使用文件链接。");
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    const filename = path.join(
      await canonical(path.dirname(requested)),
      path.basename(requested),
    );
    relativeInside(await realpath(this.vaultDirectory), filename);
    return filename;
  }

  async articleSource(configFile: string, vaultPath: string) {
    const config = await this.readConfig(configFile);
    const root = await realpath(
      path.resolve(path.dirname(configFile), config.source.root),
    );
    const source = await realpath(path.resolve(this.vaultDirectory, vaultPath));
    relativeInside(await realpath(this.vaultDirectory), source);
    return relativeInside(root, source);
  }

  async selectionContext() {
    const filename = await this.configFile();
    const bytes = await readFile(filename);
    const config = configSchema.parse(parseJson(bytes));
    const vault = await realpath(this.vaultDirectory);
    const root = await realpath(
      path.resolve(path.dirname(filename), config.source.root),
    );
    if (vault !== root) relativeInside(vault, root);
    const key = this.settings.selectionKey;
    if (!selectionProperty.safeParse(key).success)
      throw new Error("请在设置中指定有效的选文属性名。");
    const scope = JSON.stringify([filename, root, key]);
    return {
      filename,
      root,
      vault,
      key,
      scope,
      config,
      address: config.site.address,
      json: bytes.toString("utf8"),
      version: hash(bytes),
    };
  }

  async setSelected(
    source: string,
    publish: boolean,
    scope: string,
    version: string,
    beforeWrite?: () => void,
  ) {
    await checkDesktopProtocol(this.settings);
    await this.assertEditorsSaved();
    const ctx = await this.selectionContext();
    if (
      ctx.scope !== scope ||
      ctx.version !== version ||
      this.settings.selectionScope !== scope
    )
      throw new Error("选文配置已变化，请重新同步。");
    const full = path.resolve(ctx.root, source);
    const vaultPath = relativeInside(ctx.vault, full);
    const file = this.app.vault.getFileByPath(vaultPath);
    if (
      !file ||
      forbidden(full) ||
      (await lstat(full)).nlink !== 1 ||
      (await this.articleSource(ctx.filename, vaultPath)) !== source
    )
      throw new Error("笔记路径已变化，请重新同步。");
    beforeWrite?.();
    await this.app.fileManager.processFrontMatter(file, (properties) => {
      beforeWrite?.();
      if (file.path !== vaultPath) throw new Error("笔记已移动。");
      properties[ctx.key] = publish;
    });
  }

  async configuredOutput() {
    const filename = await this.configFile();
    const config = await this.readConfig(filename);
    return canonical(
      path.resolve(path.dirname(filename), config.output.directory),
    );
  }

  private async readConfig(filename: string) {
    try {
      return configSchema.parse(parseJson(await readFile(filename)));
    } catch {
      throw new Error("无法读取有效的网站配置，请运行「检查配置」。");
    }
  }

  async taxonomySettings() {
    const filename = await this.configFile();
    const bytes = await readFile(filename);
    const config = configSchema.parse(parseJson(bytes));
    const mapping = config.site.taxonomy;
    const names = new Set(["blog_category", "blog_tags", "tags"]);
    for (const f of this.app.vault.getMarkdownFiles()) {
      const props = this.app.metadataCache.getFileCache(f)?.frontmatter;
      if (props) for (const k of Object.keys(props)) names.add(k);
    }
    const modal = new Modal(this.app);
    modal.setTitle("文章公开属性");
    const root = modal.contentEl;
    root.createEl("p", {
      text: "保存后，下次构建会公开已选文章中这些属性的全部值。日期填 YYYY-MM-DD，封面填源目录相对路径。更改网址后缀会让旧链接失效。留空即关闭。",
    });
    const list = root.createEl("datalist", {
      attr: { id: "corkoro-properties" },
    });
    for (const value of [...names].sort()) list.createEl("option", { value });
    const field = (name: string, value: string | undefined) => {
      let input!: HTMLInputElement;
      new Setting(root).setName(name).addText((t) => {
        input = t.inputEl;
        input.setAttribute("list", list.id);
        input.setAttribute("aria-label", name);
        t.setPlaceholder("选择或输入属性名").setValue(value ?? "");
      });
      return input;
    };
    const labels = {
      category: "分类",
      tags: "标签",
      date: "发布时间",
      cover: "封面",
      summary: "简介",
      title: "文章标题",
      slug: "网址后缀",
    } as const;
    const inputs = Object.entries(labels).map(([key, label]) => ({
      key,
      input: field(label, mapping?.[key as keyof typeof labels]),
    }));
    const status = root.createEl("p", { attr: { role: "status" } });
    new Setting(root).addButton((b) =>
      b
        .setButtonText("保存公开属性")
        .setCta()
        .onClick(async () => {
          const values = inputs
            .filter((x) => x.input.value.trim())
            .map((x) => [x.key, x.input.value.trim()]);
          const next = values.length ? Object.fromEntries(values) : null;
          if (!taxonomySettings.nullable().safeParse(next).success) {
            status.setText("请填写有效且不同的属性名。");
            return;
          }
          b.setDisabled(true);
          try {
            if ((await this.configFile()) !== filename)
              throw new Error("配置路径已变化");
            const result = await runCli(this.settings, "content taxonomy", [
              JSON.stringify(next),
              "--config",
              filename,
              "--version",
              hash(bytes),
            ]);
            if (!result.ok) throw new Error(describeDiagnostics(result));
            modal.close();
            this.refreshBlog();
            new Notice("设置已保存。请查看发布计划，再重新构建。");
          } catch (error) {
            status.setText(
              String(error) +
                "。请重新打开设置核对配置，并确认 CLI 与插件配套。",
            );
          }
        }),
    );
    modal.open();
  }

  inspectVault() {
    return runCli(this.settings, "inspect", [
      "--source",
      this.vaultDirectory,
      "--format",
      "obsidian-markdown",
    ]);
  }

  async assertEditorsSaved() {
    const normalize = (value: string) =>
      value.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
    for (const { view } of this.app.workspace.getLeavesOfType("markdown")) {
      if (
        !(view instanceof MarkdownView) ||
        !view.file ||
        view.getMode() !== "source"
      )
        continue;
      const saved = normalize(await this.app.vault.read(view.file));
      if (normalize(view.editor.getValue()) !== saved) {
        throw new Error(`请先保存「${view.file.path}」，然后重试。`);
      }
    }
  }

  async startPreview(
    location: CliLocation,
    outputDirectory: string,
    buildId?: string,
    beforeStart?: () => void,
  ) {
    const port = this.settings.previewPort;
    if (port && (!/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535))
      throw new Error("本地预览端口应为 1 至 65535 的整数，留空自动分配。");
    const generation = ++this.previewGeneration;
    const verified = await checkDesktopProtocol(location);
    if (this.unloaded || generation !== this.previewGeneration) return;
    beforeStart?.();
    await this.previewProcess?.stop();
    if (this.unloaded || generation !== this.previewGeneration) return;
    beforeStart?.();
    const process = launchPreview(verified, outputDirectory, Number(port));
    this.previewProcess = process;
    this.views.forEach((view) => view.render());
    void process.closed.then(() => {
      if (this.previewProcess !== process) return;
      this.previewProcess = undefined;
      this.preview = undefined;
      this.views.forEach((view) => view.render());
    });
    try {
      const result = await process.ready;
      if (
        this.unloaded ||
        generation !== this.previewGeneration ||
        this.previewProcess !== process
      )
        return;
      beforeStart?.();
      if (buildId && result.buildId !== buildId)
        throw new Error("当前网站版本已变化，请重新构建并预览。");
      this.preview = result;
      return result;
    } catch (error) {
      await process.stop();
      throw error;
    }
  }

  async stopPreview() {
    this.previewGeneration++;
    await this.previewProcess?.stop();
  }

  get previewRunning() {
    return this.previewProcess !== undefined;
  }
}

class CorkoroSettingsTab extends PluginSettingTab {
  constructor(private readonly plugin: CorkoroPlugin) {
    super(plugin.app, plugin);
  }

  private previous?: string;
  display() {
    this.previous ??= this.plugin.publishingSettings();
    this.containerEl.empty();
    const heading = (text: string) =>
      new Setting(this.containerEl).setName(text).setHeading();
    heading("网站");
    this.addText(
      "configPath",
      "网站配置文件",
      "在当前 Vault 内选择一个 JSON 配置文件。可以使用 Vault 相对路径。",
    );
    this.addText(
      "outputDirectory",
      "初次建站的输出目录",
      "填写 Vault 外的绝对路径。已有站点使用配置内的输出目录。",
    );
    new Setting(this.containerEl)
      .setName("网站资料和外观")
      .addButton((b) =>
        b.setButtonText("编辑网站资料").onClick(() => editSite(this.plugin)),
      );
    heading("文章");
    this.addText(
      "selectionKey",
      "是否发布 · 笔记属性名",
      "使用复选框属性，例如 blog_publish。首次在博客面板启用后，仅布尔值 true 纳入发布。",
    );
    new Setting(this.containerEl)
      .setName("文章公开属性")
      .setDesc("选择已选文章中要公开的属性。")
      .addButton((b) =>
        b.setButtonText("设置公开属性").onClick(async () => {
          try {
            await this.plugin.taxonomySettings();
          } catch (error) {
            new Notice(String(error));
          }
        }),
      );
    heading("发布到 GitHub");
    this.addText(
      "blogRepository",
      "博客仓库本地目录",
      "填写博客产物仓库的绝对路径。",
    );
    this.addText(
      "publishBranch",
      "发布分支",
      "填写要比较的现有本地分支，例如 gh-pages。",
    );
    this.githubSettings();
    heading("评论");
    this.addText(
      "previewPort",
      "本地预览端口",
      "留空自动分配。若评论服务限定了本机来源，填写对应端口后重新启动预览。",
    );
    new Setting(this.containerEl)
      .setName("评论服务")
      .addButton((b) =>
        b
          .setButtonText("设置与测试连接")
          .onClick(() => new CommentsModal(this.plugin, true).open()),
      );
    this.plugin.reminders.settings(this.containerEl);
    heading("高级 · 运行环境");
    this.addText("nodePath", "Node 可执行文件", "填写本机 Node 的绝对路径。");
    this.addText(
      "cliPath",
      "Corkoro CLI 入口",
      "完整桌面包首次安装时自动填写。手动配置请选择配套运行目录中的 dist/tools/cli/src/main.js。",
    );
    const connection = new Setting(this.containerEl).setName("CLI 连接");
    connection.addButton((button) =>
      button.setButtonText("测试连接").onClick(async () => {
        button.setDisabled(true);
        connection.setDesc("正在检查 CLI 兼容性…");
        try {
          const result = await this.plugin.inspectVault();
          connection.setDesc(
            result.ok
              ? "插件与 CLI 版本一致，已扫描当前 Vault。"
              : describeDiagnostics(result),
          );
        } catch (error) {
          connection.setDesc(
            error instanceof Error ? error.message : String(error),
          );
        } finally {
          button.setDisabled(false);
        }
      }),
    );
  }

  hide() {
    if (this.previous !== this.plugin.publishingSettings())
      this.plugin.refreshBlog();
    this.previous = undefined;
  }
  private githubSettings() {
    const settings = this.plugin.settings;
    const target = new Setting(this.containerEl).setName(
      "GitHub 仓库 HTTPS 地址",
    );
    target
      .setDesc("粘贴仓库地址或从本地仓库读取，仅保存有效的 GitHub 地址。")
      .addText((input) =>
        input.setValue(settings.remote).onChange(async (raw) => {
          const cleaned = raw.trim().replace(/\/$/, "");
          const parsed = githubUrl.safeParse(
            cleaned.endsWith(".git") ? cleaned : cleaned + ".git",
          );
          settings.remote = parsed.success ? parsed.data : "";
          await this.plugin.saveData(settings);
        }),
      );
    const actions = new Setting(this.containerEl).setName("连接 GitHub 仓库");
    let busy = false;
    const act = async (fn: () => Promise<string>) => {
      if (busy) return;
      busy = true;
      actions.setDesc("正在运行 Git…");
      try {
        actions.setDesc(await fn());
      } catch (err) {
        actions.setDesc(err instanceof Error ? err.message : String(err));
      } finally {
        busy = false;
      }
    };
    actions.addButton((b) =>
      b.setButtonText("读取远端").onClick(() =>
        act(async () => {
          const repo = settings.blogRepository;
          const { remotes } = await runGithub(settings, "remotes", [repo]);
          if (!remotes.length) return "未找到 GitHub HTTPS 远端，请填写地址。";
          const choice = new Setting(this.containerEl).setName("选择推送地址");
          for (const { name, url } of remotes)
            choice.addButton((b) =>
              b.setButtonText(name + " · " + url).onClick(async () => {
                if (settings.blogRepository !== repo) {
                  this.display();
                  return;
                }
                settings.remote = url;
                await this.plugin.saveData(settings);
                this.display();
              }),
            );
          return "请选择要使用的远端。";
        }),
      ),
    );
    actions.addButton((b) =>
      b.setButtonText("克隆到本机").onClick(() =>
        act(async () => {
          const repo = settings.blogRepository;
          const { remote, publishBranch } = settings;
          if (!path.isAbsolute(repo))
            throw new Error("请填写博客仓库本地目录的绝对路径。");
          const destination = await canonical(repo);
          const vault = await realpath(this.plugin.vaultDirectory);
          const relative = path.relative(vault, destination);
          if (
            !relative ||
            (!relative.startsWith(".." + path.sep) &&
              relative !== ".." &&
              !path.isAbsolute(relative))
          )
            throw new Error("请选择 Vault 外的新目录。");
          const { commit } = await runGithub(settings, "clone", [
            repo,
            remote,
            publishBranch,
          ]);
          return "已克隆发布分支到 " + repo + "，提交 " + commit;
        }),
      ),
    );
    actions.addButton((b) =>
      b.setButtonText("测试 GitHub 连接").onClick(() =>
        act(async () => {
          const { commit } = await runGithub(settings, "test", [
            settings.blogRepository,
            settings.remote,
            settings.publishBranch,
          ]);
          return "远端分支可读取，当前提交 " + commit;
        }),
      ),
    );
  }

  private addText(
    key: keyof CorkoroSettings,
    name: string,
    description: string,
  ) {
    new Setting(this.containerEl)
      .setName(name)
      .setDesc(description)
      .addText((input) => {
        input.setValue(this.plugin.settings[key]).onChange(async (value) => {
          this.plugin.settings[key] = value.trim();
          await this.plugin.saveData(this.plugin.settings);
        });
      });
  }
}
