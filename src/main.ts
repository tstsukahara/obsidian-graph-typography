import { ExtraButtonComponent, getLanguage, Notice, Plugin, PluginSettingTab, Setting, SettingGroup, SettingPage } from "obsidian";
import type { App, ColorComponent, SettingDefinitionItem } from "obsidian";
import { findRenderer, GraphTypographySession } from "./graph";
import type { Typography } from "./graph";

const MIN_SIZE = 8;
const MAX_SIZE = 72;
const MAX_FONT_LENGTH = 128;
const FIRST_COLOR = "#808080";

const strings = {
  en: {
    font: "Font family",
    fontDescription: "Search and choose a font installed on this computer.",
    selectedFont: "Selected font",
    installedFonts: "Installed fonts",
    searchFonts: "Search font names…",
    loadingFonts: "Loading installed fonts…",
    noMatchingFonts: "No other installed fonts match your search.",
    resetFont: "Restore the default font",
    defaultFont: "Obsidian default",
    fontListUnavailable: "This version of Obsidian cannot list installed fonts.",
    fontListFailed: "Could not access installed fonts.",
    size: "Font size",
    sizeDescription: "Enter a size from 8 to 72 px. Clear the field to use the default size.",
    color: "Text color",
    colorDescription: "Turn on custom color to set the label color.",
    customColor: "Use custom text color",
    sizeError: "Enter a whole number from 8 to 72.",
    saveError: "Graph Typography could not save settings.",
  },
  ja: {
    font: "フォント",
    fontDescription: "この端末にインストール済みのフォントを検索して選びます。",
    selectedFont: "選択中のフォント",
    installedFonts: "インストール済みフォント",
    searchFonts: "フォント名を検索…",
    loadingFonts: "インストール済みフォントを取得中…",
    noMatchingFonts: "検索に一致するほかのフォントはありません。",
    resetFont: "標準フォントに戻す",
    defaultFont: "Obsidianの標準フォント",
    fontListUnavailable: "このバージョンのObsidianではインストール済みフォントを一覧表示できません。",
    fontListFailed: "インストール済みフォントを取得できませんでした。",
    size: "文字サイズ",
    sizeDescription: "8〜72 pxで指定します。空欄にすると標準のサイズに戻ります。",
    color: "文字色",
    colorDescription: "独自の文字色を使う場合は、トグルをオンにして色を選びます。",
    customColor: "独自の文字色を使う",
    sizeError: "8〜72の整数を入力してください。",
    saveError: "Graph Typographyの設定を保存できませんでした。",
  },
};

function text() {
  return getLanguage().startsWith("ja") ? strings.ja : strings.en;
}

function normalize(data: unknown): Typography {
  const value = data && typeof data === "object" ? data as Partial<Typography> : {};
  const fontFamily = typeof value.fontFamily === "string" ? normalizeFamily(value.fontFamily) : null;
  const size = value.fontSize;
  const fontSize = typeof size === "number" && Number.isInteger(size) && size >= MIN_SIZE && size <= MAX_SIZE
    ? size : null;
  const color = typeof value.color === "string" && /^#[a-f0-9]{6}$/i.test(value.color)
    ? value.color.toLowerCase() : null;
  return { fontFamily, fontSize, color };
}

function normalizeFamily(family: string): string | null {
  const name = family.trim();
  return name.length <= MAX_FONT_LENGTH && !/[,\r\n]/u.test(name) ? name || null : null;
}

interface LocalFontWindow extends Window {
  queryLocalFonts?: () => Promise<{ family: string }[]>;
}

class FontSettingsPage extends SettingPage {
  private visible = false;

  constructor(private readonly plugin: GraphTypography) {
    super();
  }

  display(): void {
    this.visible = true;
    const { containerEl, plugin } = this;
    const labels = text();
    containerEl.empty();

    const selected = new SettingGroup(containerEl).setHeading(labels.selectedFont);
    const current = new Setting(selected.listEl);
    const refreshSelected = () => {
      const family = plugin.settings.fontFamily;
      current.setName(family ?? labels.defaultFont);
      current.nameEl.style.fontFamily = family ? JSON.stringify(family) : "";
      reset.setDisabled(family === null);
    };
    const changeFont = (family: string | null) => {
      plugin.update({ fontFamily: family });
      refreshSelected();
      renderResults();
      searchEl.focus({ preventScroll: true });
    };
    const reset = new ExtraButtonComponent(current.controlEl)
      .setIcon("lucide-x")
      .setTooltip(labels.resetFont)
      .onClick(() => changeFont(null));

    const installed = new SettingGroup(containerEl).setHeading(labels.installedFonts);
    let searchEl!: HTMLInputElement;
    installed.addSearch(search => {
      searchEl = search.inputEl;
      search.setPlaceholder(labels.searchFonts).onChange(() => renderResults());
      searchEl.setAttribute("aria-label", labels.installedFonts);
    });
    const status = installed.listEl.createDiv({
      cls: "graph-typography-font-status",
      text: labels.loadingFonts,
      attr: { role: "status" },
    });
    const results = installed.listEl.createDiv({ cls: "graph-typography-font-results" });
    let families: string[] | undefined;

    const renderResults = () => {
      if (!families) return;
      const query = searchEl.value.trim().normalize("NFKC").toLocaleLowerCase();
      results.empty();
      for (const family of families) {
        if (family === plugin.settings.fontFamily ||
            !family.normalize("NFKC").toLocaleLowerCase().includes(query)) continue;
        const option = results.createEl("button", {
          cls: "graph-typography-font-option",
          text: family,
          attr: { type: "button" },
        });
        option.style.fontFamily = JSON.stringify(family);
        option.addEventListener("click", () => changeFont(family));
      }
      status.textContent = results.childElementCount ? "" : labels.noMatchingFonts;
    };

    searchEl.addEventListener("keydown", event => {
      if (event.isComposing || event.key !== "ArrowDown") return;
      const first = results.querySelector("button");
      if (!first) return;
      event.preventDefault();
      first.focus();
    });
    refreshSelected();

    const owner = containerEl.ownerDocument.defaultView as LocalFontWindow | null;
    const fontWindow = owner?.queryLocalFonts ? owner : window as LocalFontWindow;
    if (!fontWindow.queryLocalFonts) {
      status.textContent = labels.fontListUnavailable;
      return;
    }

    void fontWindow.queryLocalFonts().then(fonts => {
      if (!this.visible || !containerEl.contains(results)) return;
      families = [...new Set(fonts.flatMap(({ family }) => normalizeFamily(family) ?? []))]
        .sort((a, b) => a.localeCompare(b));
      renderResults();
    }).catch(error => {
      console.error("Graph Typography could not query local fonts.", error);
      if (this.visible) status.textContent = labels.fontListFailed;
    });
  }

  hide(): void {
    this.visible = false;
  }
}

class TypographySettings extends PluginSettingTab {
  constructor(app: App, private readonly plugin: GraphTypography) {
    super(app, plugin);
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    const labels = text();
    return [
      {
        type: "page",
        name: labels.font,
        desc: labels.fontDescription,
        displayValue: () => this.plugin.settings.fontFamily ?? labels.defaultFont,
        page: () => new FontSettingsPage(this.plugin),
      },
      { name: labels.size, desc: labels.sizeDescription, render: setting => this.renderSize(setting) },
      { name: labels.color, desc: labels.colorDescription, render: setting => this.renderColor(setting) },
    ];
  }

  private renderSize(setting: Setting): void {
    const labels = text();
    const { plugin } = this;
    setting.addText(component => {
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
  }

  private renderColor(setting: Setting): void {
    const labels = text();
    const { plugin } = this;
    let picker: ColorComponent;
    setting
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
    setting.controlEl.querySelector('input[type="color"]')?.setAttribute("aria-label", labels.color);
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
