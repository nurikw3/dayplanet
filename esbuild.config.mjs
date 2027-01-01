import { build } from 'esbuild';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';

const common = { bundle: true, logLevel: 'info', target: 'es2022', minify: true, loader: { '.woff2': 'dataurl' } };
await mkdir('dist', { recursive: true });
await build({ ...common, entryPoints: ['src/main.ts'], outfile: 'dist/main.js', format: 'cjs', platform: 'node', external: ['obsidian', 'electron'] });
await build({ ...common, entryPoints: ['src/ui/styles/index.css'], outfile: 'dist/styles.css' });
await copyFile('manifest.json', 'dist/manifest.json');

// The demo is one self-contained page: open it without Obsidian to look at the themes.
const demo = await build({ ...common, entryPoints: ['demo/main.ts'], write: false, format: 'iife' });
const css = await readFile('dist/styles.css', 'utf8');
const js = demo.outputFiles[0].text.replaceAll('</script', '<\\/script');
await writeFile('demo/index.html', `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>DayPlanet demo</title><style>html,body{height:100%;margin:0}${css}</style><body><script>${js}</script></body></html>`);
