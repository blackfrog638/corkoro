import { lstat, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import {
  FileSystemAdapter,
  MarkdownView,
  Plugin,
  PluginSettingTab,
  Setting,
} from "obsidian";
import {
  configSchema,
  parseJson,
} from "../../../packages/content-contract/src/index.js";
import { canonical, forbidden } from "../../../packages/publisher/src/files.js";
import {
  describeDiagnostics,
  launchPreview,
  runCli,
  type CliLocation,
  type PreviewResult,
} from "./cli.js";
import { PublishModal } from "./publish-modal.js";

interface CorkoroSettings extends CliLocation {
  configPath: string;
  outputDirectory: string;
  blogRepository: string;
  publishBranch: string;
}

const defaults: CorkoroSettings = {
  nodePath: "",
  cliPath: "",
  configPath: "网站/corkoro.config.json",
  outputDirectory: "",
  blogRepository: "",
  publishBranch: "",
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
  settings = { ...defaults };
  private modal?: PublishModal;
  private previewProcess?: ReturnType<typeof launchPreview>;
  preview?: PreviewResult;
  private unloaded = false;

  async onload() {
    const saved = (await this.loadData()) as Partial<CorkoroSettings> | null;
    for (const key of Object.keys(defaults) as (keyof CorkoroSettings)[]) {
      if (typeof saved?.[key] === "string") this.settings[key] = saved[key];
    }
    this.addSettingTab(new CorkoroSettingsTab(this));
    this.addCommand({
      id: "open-publishing",
      name: "打开博客面板",
      callback: () => {
        if (this.modal?.visible) return;
        this.modal ??= new PublishModal(this);
        this.modal.open();
      },
    });
  }

  onunload() {
    this.unloaded = true;
    this.modal?.close();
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
  ) {
    await this.stopPreview();
    if (this.unloaded) return;
    const process = launchPreview(location, outputDirectory);
    this.previewProcess = process;
    this.modal?.render();
    void process.closed.then(() => {
      if (this.previewProcess !== process) return;
      this.previewProcess = undefined;
      this.preview = undefined;
      this.modal?.render();
    });
    try {
      const result = await process.ready;
      if (buildId && result.buildId !== buildId)
        throw new Error("当前网站版本已变化，请重新构建并预览。");
      if (this.previewProcess === process) this.preview = result;
      return this.preview;
    } catch (error) {
      await process.stop();
      throw error;
    }
  }

  async stopPreview() {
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

  display() {
    this.containerEl.empty();
    this.addText("nodePath", "Node 可执行文件", "填写本机 Node 的绝对路径。");
    this.addText(
      "cliPath",
      "Corkoro CLI 入口",
      "填写配套构建中 dist/tools/cli/src/main.js 的绝对路径。",
    );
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
    const connection = new Setting(this.containerEl).setName("CLI 连接");
    connection.addButton((button) =>
      button.setButtonText("测试连接").onClick(async () => {
        button.setDisabled(true);
        connection.setDesc("正在扫描当前 Vault…");
        try {
          const result = await this.plugin.inspectVault();
          connection.setDesc(
            result.ok
              ? "连接正常，CLI 已扫描当前 Vault。"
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
