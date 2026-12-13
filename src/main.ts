import { getLanguage, Notice, Plugin, PluginSettingTab, Setting } from "obsidian";
import type { App, ColorComponent } from "obsidian";
import { findRenderer, GraphTypographySession } from "./graph";
import type { Typography } from "./graph";

const MIN_SIZE = 8;
const MAX_SIZE = 72;
const MAX_FONT_LENGTH = 128;
const FIRST_COLOR = "#808080";

const strings = {
  en: {
    font: "Font family",
    fontDescription: "Enter an installed font name. Clear the field to use the default font.",
    size: "Font size",
    sizeDescription: "Enter a size from 8 to 72 px. Clear the field to use the default size.",
    color: "Text color",
    colorDescription: "Turn on custom color to set the label color.",
    customColor: "Use custom text color",
    sizeError: "Enter a whole number from 8 to 72.",
    fontError: "Enter one font name.",
    saveError: "Graph Typography could not save settings.",
  },
  ja: {
    font: "フォント",
    fontDescription: "端末にあるフォント名を入力します。空欄にすると標準のフォントに戻ります。",
    size: "文字サイズ",
    sizeDescription: "8〜72 pxで指定します。空欄にすると標準のサイズに戻ります。",
    color: "文字色",
    colorDescription: "独自の文字色を使う場合は、トグルをオンにして色を選びます。",
    customColor: "独自の文字色を使う",
    sizeError: "8〜72の整数を入力してください。",
    fontError: "フォント名を1つ入力してください。",
    saveError: "Graph Typographyの設定を保存できませんでした。",
  },
};

function text() {
  return getLanguage().startsWith("ja") ? strings.ja : strings.en;
}

function normalize(data: unknown): Typography {
  const value = data && typeof data === "object" ? data as Partial<Typography> : {};
  const family = typeof value.fontFamily === "string" ? value.fontFamily.trim() : "";
  const fontFamily = family.length <= MAX_FONT_LENGTH && !/[,\r\n]/u.test(family) ? family || null : null;
  const size = value.fontSize;
  const fontSize = typeof size === "number" && Number.isInteger(size) && size >= MIN_SIZE && size <= MAX_SIZE
    ? size : null;
  const color = typeof value.color === "string" && /^#[a-f0-9]{6}$/i.test(value.color)
    ? value.color.toLowerCase() : null;
  return { fontFamily, fontSize, color };
}

class TypographySettings extends PluginSettingTab {
  constructor(app: App, private readonly plugin: GraphTypography) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl, plugin } = this;
    const labels = text();
    containerEl.empty();

    new Setting(containerEl).setName(labels.font).setDesc(labels.fontDescription).addText(component => {
      const input = component.inputEl;
      component.setValue(plugin.settings.fontFamily ?? "");
      input.setAttribute("aria-label", labels.font);
      input.maxLength = MAX_FONT_LENGTH;
      input.addEventListener("change", () => {
        const value = input.value.trim();
        if (value.includes(",")) {
          input.setCustomValidity(labels.fontError);
          input.reportValidity();
          return;
        }
        input.setCustomValidity("");
        plugin.update({ fontFamily: value || null });
      });
    });

    new Setting(containerEl).setName(labels.size).setDesc(labels.sizeDescription).addText(component => {
      const input = component.inputEl;
      input.type = "number";
      input.min = String(MIN_SIZE);
      input.max = String(MAX_SIZE);
      input.step = "1";
      input.setAttribute("aria-label", labels.size);
      component.setValue(plugin.settings.fontSize?.toString() ?? "");
      input.addEventListener("change", () => {
        input.setCustomValidity("");
        if (!input.validity.valid) {
          input.setCustomValidity(labels.sizeError);
          input.reportValidity();
          return;
        }
        plugin.update({ fontSize: input.value === "" ? null : input.valueAsNumber });
      });
    });

    let picker: ColorComponent;
    const colorSetting = new Setting(containerEl).setName(labels.color).setDesc(labels.colorDescription)
      .addToggle(toggle => toggle.setTooltip(labels.customColor).setValue(plugin.settings.color !== null)
        .onChange(enabled => {
          picker.setDisabled(!enabled);
          plugin.update({ color: enabled ? picker.getValue() : null });
        }))
      .addColorPicker(component => {
        picker = component;
        component.setValue(plugin.settings.color ?? FIRST_COLOR)
          .setDisabled(plugin.settings.color === null)
          .onChange(color => plugin.update({ color }));
      });
    colorSetting.controlEl.querySelector('input[type="color"]')?.setAttribute("aria-label", labels.color);
  }
}

export default class GraphTypography extends Plugin {
  settings: Typography = normalize(null);
  private readonly sessions = new Map<NonNullable<ReturnType<typeof findRenderer>>, GraphTypographySession>();
  private pendingSave = Promise.resolve();
  private stopped = false;

  async onload(): Promise<void> {
    this.settings = normalize(await this.loadData());
    this.addSettingTab(new TypographySettings(this.app, this));
    this.app.workspace.onLayoutReady(() => this.syncGraphs());
    this.registerEvent(this.app.workspace.on("layout-change", () => this.syncGraphs()));
    this.registerEvent(this.app.workspace.on("active-leaf-change", () => this.syncGraphs()));
  }

  onunload(): void {
    this.stopped = true;
    for (const session of this.sessions.values()) session.dispose();
    this.sessions.clear();
  }

  update(patch: Partial<Typography>): void {
    const settings = this.settings = normalize({ ...this.settings, ...patch });
    this.syncGraphs();
    this.pendingSave = this.pendingSave.then(() => this.saveData(settings)).catch((error: unknown) => {
      console.error("Graph Typography could not save settings.", error);
      new Notice(text().saveError);
    });
  }

  private syncGraphs(): void {
    if (this.stopped) return;
    const { fontFamily, fontSize, color } = this.settings;
    const active = new Set<NonNullable<ReturnType<typeof findRenderer>>>();
    if (fontFamily || fontSize !== null || color) {
      for (const type of ["graph", "localgraph"]) {
        for (const { view } of this.app.workspace.getLeavesOfType(type)) {
          const renderer = findRenderer(view);
          if (!renderer) continue;
          active.add(renderer);
          let session = this.sessions.get(renderer);
          if (!session) {
            session = new GraphTypographySession(renderer, view.containerEl.ownerDocument);
            this.sessions.set(renderer, session);
          }
          session.update(this.settings);
        }
      }
    }

    for (const [renderer, session] of this.sessions) {
      if (active.has(renderer)) continue;
      session.dispose();
      this.sessions.delete(renderer);
    }
  }
}
