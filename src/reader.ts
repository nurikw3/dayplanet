import { unreadDays } from './core/reading';
import { TITLE_JOB, type LifeState, type ReaderStatus } from './core/types';

interface ReaderSource {
  load(): Promise<Omit<LifeState, 'reader'>>;
  reviewDay(date: string): Promise<unknown>;
  writeChapter(id: string): Promise<unknown>;
  nameGoal(id: string): Promise<unknown>;
}

/** Sends unread days, one chapter or a reached goal to Claude: one thing at a time. Only ever runs because the user asked. */
export class DiaryReader {
  status: ReaderStatus = { busy: null, error: null };
  private isRunning = false;
  private isStopped = false;

  constructor(private readonly source: ReaderSource, private readonly onChange: () => void) {}

  /** Lets the current day finish and skips the rest. */
  stop(): void { this.isStopped = true; }

  update(): Promise<void> {
    return this.run(async () => {
      for (const { date } of unreadDays(await this.source.load())) {
        if (this.isStopped) break;
        this.set({ busy: date, error: null });
        await this.source.reviewDay(date);
      }
    });
  }

  writeChapter(id: string): Promise<void> {
    return this.run(async () => {
      this.set({ busy: id, error: null });
      await this.source.writeChapter(id);
    }, { errorChapter: id });
  }

  nameGoal(id: string): Promise<void> {
    return this.run(async () => {
      this.set({ busy: `${TITLE_JOB}${id}`, error: null });
      await this.source.nameGoal(id);
    });
  }

  private async run(work: () => Promise<void>, about: Pick<ReaderStatus, 'errorChapter'> = {}): Promise<void> {
    if (this.isRunning) return;
    this.isRunning = true;
    this.isStopped = false;
    try {
      await work();
      this.set({ busy: null, error: null });
    } catch (error) {
      this.set({ busy: null, error: error instanceof Error ? error.message : String(error), ...about });
    } finally { this.isRunning = false; }
  }

  private set(status: ReaderStatus): void {
    this.status = status;
    this.onChange();
  }
}
