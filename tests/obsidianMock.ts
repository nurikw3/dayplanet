/** The few pieces of the Obsidian API the store touches, over an in-memory vault. */
export class TFile {
  stat = { mtime: 0, ctime: Date.now() };
  constructor(public path: string, public content: string) {}
  get basename(): string { return this.path.slice(this.path.lastIndexOf('/') + 1).replace(/\.md$/, ''); }
}
export const normalizePath = (path: string): string => path.replace(/\/+/g, '/');

export function fakeApp(files: Record<string, string>) {
  const nodes = new Map<string, TFile | 'folder'>(Object.entries(files).map(([p, c]) => [p, new TFile(p, c)]));
  const vault = {
    getMarkdownFiles: () => [...nodes.values()].filter((n): n is TFile => n instanceof TFile),
    getAbstractFileByPath: (path: string) => nodes.get(path) ?? null,
    cachedRead: async (file: TFile) => file.content,
    process: async (file: TFile, change: (old: string) => string) => { file.content = change(file.content); },
    createFolder: async (path: string) => { nodes.set(path, 'folder'); },
    create: async (path: string, content: string) => {
      const parent = path.slice(0, path.lastIndexOf('/'));
      if (!nodes.has(parent)) throw new Error(`no folder ${parent}`);
      nodes.set(path, new TFile(path, content));
    },
  };
  const text = (path: string): string | undefined => { const n = nodes.get(path); return n instanceof TFile ? n.content : undefined; };
  return { app: { vault, workspace: {} } as never, text, paths: () => vault.getMarkdownFiles().map((f) => f.path).sort() };
}
