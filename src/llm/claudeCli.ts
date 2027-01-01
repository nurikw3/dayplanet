import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { t } from '../i18n';

/** A chapter about a long month takes much longer than a day. */
const TIMEOUT_MS = 6 * 60_000;
/** GUI apps on macOS do not inherit the shell PATH, so look in the usual places. */
const BIN_DIRS = ['/opt/homebrew/bin', '/usr/local/bin', join(homedir(), '.local/bin'), join(homedir(), '.claude/local')];

export interface ClaudeRequest {
  readonly system: string;
  readonly prompt: string;
  readonly schema: object;
  readonly model: string;
  /** Empty means auto-detect. */
  readonly binary: string;
}

const PROGRAM = process.platform === 'win32' ? 'claude.exe' : 'claude';

export function findClaude(custom: string, exists: (path: string) => boolean = existsSync): string {
  if (custom) {
    if (!exists(custom)) throw new Error(t(`Не нашёл claude по пути ${custom}`, `There is no claude at ${custom}`));
    return custom;
  }
  const found = BIN_DIRS.map((dir) => join(dir, PROGRAM)).find(exists);
  if (!found) throw new Error(t('Не нашёл команду claude. Установи Claude Code или укажи путь в настройках DayPlanet', 'The claude command was not found. Install Claude Code or set the path in the DayPlanet settings'));
  return found;
}

/** No tools, MCP servers or user config: the diary goes in, JSON comes out. */
export const claudeArgs = (request: Pick<ClaudeRequest, 'system' | 'schema' | 'model'>): string[] => [
  '--print', '--safe-mode', '--strict-mcp-config', '--no-session-persistence',
  '--tools', '',
  '--output-format', 'json',
  '--model', request.model,
  '--system-prompt', request.system,
  '--json-schema', JSON.stringify(request.schema),
];

const SIGNED_OUT_RE = /authenticat|oauth|\/login/i;

export function parseClaudeOutput(stdout: string): unknown {
  let envelope: { is_error?: boolean; result?: string; structured_output?: unknown };
  try { envelope = JSON.parse(stdout); } catch { throw new Error(t('Claude вернул не JSON', 'Claude did not return JSON')); }
  if (envelope.is_error && SIGNED_OUT_RE.test(envelope.result ?? '')) throw new Error(t('вход в Claude устарел. Открой Терминал, выполни claude auth login и попробуй снова', 'you are signed out of Claude. Open a terminal, run claude auth login and try again'));
  if (envelope.is_error) throw new Error(`Claude: ${envelope.result || t('неизвестная ошибка', 'unknown error')}`);
  if (!envelope.structured_output) throw new Error(t('Claude не вернул разбор', 'Claude did not return a review'));
  return envelope.structured_output;
}

export function askClaude(request: ClaudeRequest): Promise<unknown> {
  const binary = findClaude(request.binary);
  return new Promise((resolve, reject) => {
    const child = spawn(binary, claudeArgs(request), {
      cwd: tmpdir(),
      env: { ...process.env, PATH: [...BIN_DIRS, process.env.PATH ?? ''].join(delimiter) },
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, TIMEOUT_MS);
    child.stdout.on('data', (chunk: Buffer) => out.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => err.push(chunk));
    child.stdin.on('error', () => { /* the exit code below says why the pipe closed */ });
    child.on('error', (error) => { clearTimeout(timer); reject(new Error(t(`Не удалось запустить claude: ${error.message}`, `Could not start claude: ${error.message}`))); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (timedOut) return reject(new Error(t('Claude не ответил за 6 минут', 'Claude did not answer in 6 minutes')));
      const stdout = Buffer.concat(out).toString('utf8');
      try {
        if (!stdout.trim()) throw new Error(`${t('Claude завершился с кодом', 'Claude exited with code')} ${code}: ${Buffer.concat(err).toString('utf8').slice(0, 300)}`);
        return resolve(parseClaudeOutput(stdout));
      } catch (error) {
        return reject(error);
      }
    });
    child.stdin.end(request.prompt);
  });
}
