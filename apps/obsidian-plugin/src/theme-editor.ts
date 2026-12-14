import { parseJson } from "../../../packages/content-contract/src/index.js";
import {
  initialTheme,
  themeApiVersion,
  themeDefaults,
  themeLimits,
  themeSchema,
  type Theme,
  type ThemeName,
  type ThemeSettings,
} from "../../../packages/content-contract/src/theme.js";

const names: Record<ThemeName, string> = {
  default: "默认 · Default",
  folio: "文集 · Folio",
};

export function themeEditor(host: HTMLElement, original: Theme) {
  const root = host.createDiv({ cls: "corkoro-theme-editor" });
  const label = (parent: HTMLElement, text: string) => {
    const row = parent.createEl("label");
    row.createEl("span", { text });
    return row;
  };
  function select(
    parent: HTMLElement,
    text: string,
    options: Record<string, string>,
  ) {
    const control = label(parent, text).createEl("select", { cls: "dropdown" });
    for (const [value, title] of Object.entries(options))
      control.createEl("option", { text: title }).value = value;
    return control;
  }
  const name = select(root, "网站主题", names);
  const mode = select(root, "主题模式", {
    system: "跟随系统",
    light: "浅色",
    dark: "深色",
  });
  const accent = label(root, "主题强调色").createEl("input", { type: "color" });
  const tweaks = root.createEl("details");
  tweaks.createEl("summary", { text: "自定义布局与排版" });
  const follow = "跟随主题";
  const fields = {
    articleLayout: select(tweaks, "文章排列", {
      "": follow,
      list: "列表",
      cards: "卡片",
    }),
    profilePosition: select(tweaks, "作者资料", {
      "": follow,
      sidebar: "侧栏",
      top: "文章上方",
    }),
    palette: select(tweaks, "底色", {
      "": follow,
      natural: "自然",
      slate: "雾蓝",
      warm: "暖砂",
    }),
    fontFamily: select(tweaks, "正文字体", {
      "": follow,
      sans: "无衬线",
      serif: "衬线",
    }),
  };
  const size = (key: "fontSize" | "contentWidth", title: string) => {
    const { min, max } = themeLimits[key];
    const input = label(tweaks, `${title}（${min}–${max} px）`).createEl(
      "input",
      { type: "number" },
    );
    input.min = String(min);
    input.max = String(max);
    return input;
  };
  const width = size("contentWidth", "阅读宽度");
  const font = size("fontSize", "正文字号");
  const home = label(tweaks, "首页题签").createEl("input", { type: "text" });
  home.maxLength = themeLimits.homeLabel;
  tweaks.createEl("p", {
    cls: "corkoro-hint",
    text: "留空使用主题默认值。切换主题保留手动设置，重置只影响当前表单。",
  });
  const reset = tweaks.createEl("button", {
    text: "恢复本主题默认值",
    type: "button",
  });
  const share = root.createEl("details");
  share.createEl("summary", { text: "分享与导入主题" });
  share.createEl("p", {
    cls: "corkoro-hint",
    text: "只交换公开的 theme 对象。导入后请核对上方选项，保存网站资料才会写入配置。",
  });
  const json = share.createEl("textarea", {
    attr: { "aria-label": "主题 JSON", rows: "7", spellcheck: "false" },
  });
  const output = share.createEl("button", {
    text: "生成主题 JSON",
    type: "button",
  });
  const apply = share.createEl("button", {
    text: "应用到表单",
    type: "button",
  });
  const status = root.createEl("p", { attr: { role: "status" } });
  let current = original;
  const defaults = () => {
    const preset: ThemeSettings = themeDefaults[name.value as ThemeName];
    width.placeholder = String(preset.contentWidth);
    font.placeholder = String(preset.fontSize);
    home.placeholder = preset.homeLabel;
    for (const [key, control] of Object.entries(fields)) {
      const value = preset[key as keyof typeof fields];
      const option = Array.from(control.options).find(
        (o) => o.value === value,
      )!;
      control.options[0]!.text = follow + " · " + option.text;
    }
  };
  function load(theme: Theme) {
    current = theme;
    name.value = theme.name;
    const s = theme.settings;
    mode.value = s.colorMode;
    accent.value = s.accentColor;
    for (const [key, control] of Object.entries(fields))
      control.value = s[key as keyof typeof fields] ?? "";
    width.value = s.contentWidth?.toString() ?? "";
    font.value = s.fontSize?.toString() ?? "";
    home.value = s.homeLabel ?? "";
    defaults();
  }
  function read() {
    const optional = Object.fromEntries(
      Object.entries(fields)
        .filter(([, control]) => control.value)
        .map(([key, control]) => [key, control.value]),
    );
    const result = themeSchema.safeParse({
      name: name.value,
      ...(current.apiVersion ? { apiVersion: current.apiVersion } : {}),
      settings: {
        colorMode: mode.value,
        accentColor:
          accent.value === current.settings.accentColor.toLowerCase()
            ? current.settings.accentColor
            : accent.value,
        ...optional,
        ...(width.value || width.validity.badInput
          ? { contentWidth: width.valueAsNumber }
          : {}),
        ...(font.value || font.validity.badInput
          ? { fontSize: font.valueAsNumber }
          : {}),
        ...(home.value.trim() ? { homeLabel: home.value.trim() } : {}),
      },
    });
    if (!result.success) {
      tweaks.open = true;
      status.setText(
        "请核对主题设置，宽度和字号须为范围内的整数，题签仅支持单行文本。",
      );
      return;
    }
    status.setText("");
    return result.data;
  }
  name.onchange = defaults;
  reset.onclick = () => {
    load(initialTheme(name.value as ThemeName));
    status.setText("已恢复本主题默认值，尚未保存。");
  };
  output.onclick = () => {
    const theme = read();
    if (!theme) return;
    json.value = JSON.stringify(
      { ...theme, apiVersion: themeApiVersion },
      null,
      2,
    );
    json.select();
    status.setText("已选中主题 JSON，可复制分享。");
  };
  apply.onclick = () => {
    let raw: unknown;
    try {
      raw = parseJson(new TextEncoder().encode(json.value));
    } catch {
      status.setText("无法导入。请检查 JSON 格式和重复字段。当前表单未变。");
      return;
    }
    const theme = themeSchema.safeParse(raw);
    if (!theme.success) {
      const field = theme.error.issues[0]?.path.join(".") || "theme";
      status.setText(
        `无法导入。请检查 ${field} 是否符合主题接口 v${themeApiVersion}。当前表单未变。`,
      );
      return;
    }
    load(theme.data);
    tweaks.open = true;
    status.setText("已应用到表单，尚未保存。");
  };
  load(original);
  return read;
}
