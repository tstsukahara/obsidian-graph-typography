import type { View } from "obsidian";

export interface Typography {
  fontFamily: string | null;
  fontSize: number | null;
  color: string | null;
}

interface LabelStyle {
  fontFamily: string | string[];
  fontSize: number;
  fill: unknown;
}

interface GraphNode {
  getTextStyle(): LabelStyle;
  fontDirty: boolean;
}

interface GraphRenderer {
  nodes: GraphNode[];
  changed(): void;
  setData(data: unknown): unknown;
}

export function findRenderer(view: View): GraphRenderer | undefined {
  const renderer = (view as View & { renderer?: GraphRenderer }).renderer;
  if (renderer && Array.isArray(renderer.nodes) &&
      typeof renderer.changed === "function" && typeof renderer.setData === "function") {
    return renderer;
  }
}

function replaceMethod<T extends object, K extends keyof T>(
  owner: T, key: K, method: T[K],
): (() => void) | undefined {
  const descriptor = Object.getOwnPropertyDescriptor(owner, key);
  if (!Reflect.set(owner, key, method)) return;
  return () => {
    if (owner[key] !== method) return;
    if (descriptor) Object.defineProperty(owner, key, descriptor);
    else Reflect.deleteProperty(owner, key);
  };
}

function readLabelColor(doc: Document, color: string): string {
  // Obsidian's own color-text probe also colors the graph watermark.
  const probe = doc.createElement("div");
  probe.className = "graph-typography-label-probe";
  probe.hidden = true;
  probe.style.setProperty("--graph-typography-label-color", color);
  doc.body.appendChild(probe);
  try {
    return doc.defaultView?.getComputedStyle(probe)
      .getPropertyValue("--graph-typography-label-fill").trim() || color;
  } finally {
    probe.remove();
  }
}

export class GraphTypographySession {
  private readonly nodes = new Map<GraphNode, () => void>();
  private readonly restoreSetData?: () => void;
  private settings: Typography | null = null;
  private fill: string | null = null;
  private active = true;

  constructor(readonly renderer: GraphRenderer, private readonly doc: Document) {
    const session = this;
    const original = renderer.setData;
    this.restoreSetData = replaceMethod(renderer, "setData", function (this: GraphRenderer, data) {
      const result = original.call(this, data);
      if (session.active) session.syncNodes();
      return result;
    });
  }

  update(settings: Typography): void {
    if (this.settings === settings) return;
    this.fill = settings.color ? readLabelColor(this.doc, settings.color) : null;
    this.settings = settings;
    this.syncNodes();
    void this.renderSettings(settings);
  }

  private async renderSettings(settings: Typography): Promise<void> {
    if (settings.fontFamily) {
      const size = settings.fontSize ?? 16;
      await this.doc.fonts.load(`${size}px ${JSON.stringify(settings.fontFamily)}`);
    }
    if (!this.active || this.settings !== settings) return;
    for (const node of this.nodes.keys()) node.fontDirty = true;
    this.renderer.changed();
  }

  private syncNodes(): void {
    const current = new Set(this.renderer.nodes);
    for (const [node, restore] of this.nodes) {
      if (current.has(node)) continue;
      restore();
      this.nodes.delete(node);
    }

    for (const node of current) {
      if (this.nodes.has(node) || typeof node.getTextStyle !== "function" ||
          typeof node.fontDirty !== "boolean") continue;
      const original = node.getTextStyle;
      const session = this;
      const restore = replaceMethod(node, "getTextStyle", function (this: GraphNode) {
        const style = original.call(this);
        const settings = session.settings;
        if (!settings) return style;

        if (settings.fontFamily) {
          const fallback = Array.isArray(style.fontFamily) ? style.fontFamily : [style.fontFamily];
          style.fontFamily = [settings.fontFamily, ...fallback].join(", ");
        }
        if (settings.fontSize !== null) style.fontSize = settings.fontSize;
        if (session.fill !== null) style.fill = session.fill;
        return style;
      });
      if (!restore) continue;
      this.nodes.set(node, restore);
      node.fontDirty = true;
    }
  }

  dispose(): void {
    this.active = false;
    this.settings = null;
    this.fill = null;
    this.restoreSetData?.();
    for (const [node, restore] of this.nodes) {
      restore();
      node.fontDirty = true;
    }
    this.nodes.clear();
    this.renderer.changed();
  }
}
