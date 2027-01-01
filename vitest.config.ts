import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
export default defineConfig({
  resolve: { alias: { obsidian: fileURLToPath(new URL('./tests/obsidianMock.ts', import.meta.url)) } },
  test: { setupFiles: ['tests/setup.ts'], include: ['tests/**/*.test.ts'], coverage: { include: ['src/core/**', 'src/llm/**', 'src/vault/**', 'src/reader.ts'], reporter: ['text'] } },
});
