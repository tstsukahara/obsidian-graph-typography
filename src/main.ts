import { getLanguage, Notice, Plugin, PluginSettingTab } from "obsidian";
import type { App, ColorComponent, Setting, SettingDefinitionGroup, SettingDefinitionItem, SettingDefinitionList } from "obsidian";
import { findRenderer, GraphTypographySession } from "./graph";
import type { Typography } from "./graph";

const MIN_SIZE = 8;
const MAX_SIZE = 72;
const MAX_FONT_LENGTH = 128;
const FIRST_COLOR = "#808080";

const strings = {
  en: {
    font: "Font families",
    fontDescription: "Set the fonts for graph labels in priority order.",
    selectedFonts: "Selected fonts",
    fontCount: (count: number) => count === 1 ? "1 font" : `${count} fonts`,
    fontMissing: "Not installed on this device",
    installedFonts: "Installed fonts",
    searchFonts: "Search font names…",
    loadingFonts: "Loading installed fonts…",
    noOtherFonts: "No other installed fonts are available.",
    defaultFont: "Obsidian default",
    addFont: "Add a font by name",
    addFontDescription: "Enter a font family available on this device.",
    fontNamePlaceholder: "e.g. Hiragino Mincho ProN",
    add: "Add",
    invalidFontName: "Enter a font name without commas or line breaks.",
    fontListUnavailable: "Installed font names are unavailable. Enter a font name above.",
    fontListFailed: "Could not access installed fonts. Enter a font name above.",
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
    fontDescription: "ノード名に使うフォントを優先順に設定します。",
    selectedFonts: "選択中のフォント",
    fontCount: (count: number) => `${count}個のフォント`,
    fontMissing: "この端末にインストールされていません",
    installedFonts: "インストール済みフォント",
    searchFonts: "フォント名を検索…",
    loadingFonts: "インストール済みフォントを取得中…",
    noOtherFonts: "追加できるフォントがありません。",
    defaultFont: "Obsidianの標準フォント",
    addFont: "フォント名を入力して追加",
    addFontDescription: "この端末で使えるフォント名を入力します。",
    fontNamePlaceholder: "例：Hiragino Mincho ProN",
    add: "追加",
    invalidFontName: "カンマや改行を含まないフォント名を入力してください。",
    fontListUnavailable: "インストール済みフォントを一覧表示できません。上の欄にフォント名を入力してください。",
    fontListFailed: "インストール済みフォントを取得できませんでした。上の欄にフォント名を入力してください。",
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
  const value = data && typeof data === "object"
    ? data as Partial<Typography> & { fontFamily?: unknown } : {};
  const rawFamilies: unknown[] = Array.isArray(value.fontFamilies) ? value.fontFamilies : [value.fontFamily];
  const fontFamilies = uniqueFontFamilies(rawFamilies);
  const size = value.fontSize;
  const fontSize = typeof size === "number" && Number.isInteger(size) && size >= MIN_SIZE && size <= MAX_SIZE
    ? size : null;
  const color = typeof value.color === "string" && /^#[a-f0-9]{6}$/i.test(value.color)
    ? value.color.toLowerCase() : null;
  return { fontFamilies, fontSize, color };
}

function fontKey(name: string): string {
  return name.normalize("NFKC").toLocaleLowerCase();
}

function uniqueFontFamilies(values: unknown[]): string[] {
  const families = new Map<string, string>();
  for (const value of values) {
    if (typeof value !== "string") continue;
    const name = value.trim();
    if (!name || name.length > MAX_FONT_LENGTH || /[,\r\n]/u.test(name)) continue;
    const key = fontKey(name);
    if (!families.has(key)) families.set(key, name);
  }
  return [...families.values()];
}

interface LocalFontWindow extends Window {
  queryLocalFonts?: () => Promise<{ family: string }[]>;
}

class TypographySettings extends PluginSettingTab {
  private installedFonts: string[] | null = null;
  private fontListError: string | null = null;
  private loadingFonts = false;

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
        displayValue: () => this.plugin.settings.fontFamilies.length
          ? labels.fontCount(this.plugin.settings.fontFamilies.length) : labels.defaultFont,
        items: this.fontPageItems(),
      },
      { name: labels.size, desc: labels.sizeDescription, render: setting => this.renderSize(setting) },
      { name: labels.color, desc: labels.colorDescription, render: setting => this.renderColor(setting) },
    ];
  }

  private fontPageItems(): SettingDefinitionItem[] {
    const labels = text();
    const { fontFamilies } = this.plugin.settings;
    const installed = this.installedFonts && new Set(this.installedFonts.map(fontKey));
    const selected = new Set(fontFamilies.map(fontKey));

    return [
      {
        type: "group",
        heading: labels.addFont,
        items: [{
          name: labels.addFont,
          desc: labels.addFontDescription,
          render: setting => {
            let input: HTMLInputElement;
            const addFont = () => {
              const family = input.value.trim();
              const currentFamilies = this.plugin.settings.fontFamilies;
              if (!family || family.length > MAX_FONT_LENGTH || /[,\r\n]/u.test(family)) {
                input.setCustomValidity(labels.invalidFontName);
                input.reportValidity();
                return;
              }
              input.setCustomValidity("");
              if (currentFamilies.some(value => fontKey(value) === fontKey(family))) {
                input.value = "";
                return;
              }
              this.setFontFamilies([...currentFamilies, family]);
            };
            setting.addText(component => {
              input = component.inputEl;
              input.placeholder = labels.fontNamePlaceholder;
              input.setAttribute("aria-label", labels.addFont);
              input.addEventListener("keydown", event => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  addFont();
                }
              });
            }).addButton(button => button.setButtonText(labels.add).onClick(addFont));
          },
        }],
      },
      {
        type: "list",
        heading: labels.selectedFonts,
        emptyState: labels.defaultFont,
        items: fontFamilies.map(family => ({
          name: family,
          desc: installed && !installed.has(fontKey(family)) ? labels.fontMissing : undefined,
          render: setting => { setting.nameEl.style.fontFamily = JSON.stringify(family); },
        })),
        onDelete: index => this.setFontFamilies(fontFamilies.filter((_, i) => i !== index)),
        onReorder: (from, to) => {
          const order = [...fontFamilies];
          const [family] = order.splice(from, 1);
          order.splice(to, 0, family);
          this.setFontFamilies(order);
        },
      },
      this.installedFontGroup(selected),
    ];
  }

  private installedFontGroup(selected: Set<string>): SettingDefinitionGroup | SettingDefinitionList {
    const labels = text();
    if (!this.installedFonts) {
      return {
        type: "group",
        heading: labels.installedFonts,
        items: [{
          name: this.fontListError ?? labels.loadingFonts,
          searchable: false,
          render: setting => {
            if (!this.fontListError) void this.loadInstalledFonts(setting.settingEl.ownerDocument);
          },
        }],
      };
    }

    const choices = this.installedFonts.filter(family => !selected.has(fontKey(family)));
    return {
      type: "list",
      heading: labels.installedFonts,
      emptyState: labels.noOtherFonts,
      cls: "graph-typography-font-options",
      search: {
        placeholder: labels.searchFonts,
        match: (def, query) => fontKey(def.name).includes(fontKey(query.trim())),
      },
      items: choices.map(family => ({
        name: family,
        render: setting => {
          const option = setting.controlEl.createEl("button", {
            cls: "graph-typography-font-option",
            text: family,
            attr: { type: "button" },
          });
          option.style.fontFamily = JSON.stringify(family);
          option.addEventListener("click", () => {
            this.setFontFamilies([...this.plugin.settings.fontFamilies, family]);
          });
        },
      })),
    };
  }

  private setFontFamilies(fontFamilies: string[]): void {
    this.plugin.update({ fontFamilies });
    this.update();
  }

  private async loadInstalledFonts(doc: Document): Promise<void> {
    if (this.loadingFonts) return;
    this.loadingFonts = true;
    const labels = text();
    const owner = doc.defaultView as LocalFontWindow | null;
    const fontWindow = owner?.queryLocalFonts ? owner : window as LocalFontWindow;

    try {
      const fonts = await fontWindow.queryLocalFonts?.();
      if (fonts) {
        this.installedFonts = uniqueFontFamilies(fonts.map(({ family }) => family))
          .sort((a, b) => a.localeCompare(b));
      } else {
        this.fontListError = labels.fontListUnavailable;
      }
    } catch (error) {
      console.error("Graph Typography could not query local fonts.", error);
      this.fontListError = labels.fontListFailed;
    } finally {
      this.loadingFonts = false;
    }
    this.update();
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
    const { fontFamilies, fontSize, color } = this.settings;
    const active = new Set<NonNullable<ReturnType<typeof findRenderer>>>();
    if (fontFamilies.length || fontSize !== null || color) {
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
