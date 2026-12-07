import type { KpiTransporteConfig } from '@/api/kpiTransporte';
import type { ReportConfig } from './reportBridge';

export type SaverEvent =
  | { tipo: 'guardando' }
  | { tipo: 'guardado'; result: KpiTransporteConfig }
  | { tipo: 'error'; mensaje: string; reintentable: boolean };

type Save = (config: ReportConfig, revision: number) => Promise<KpiTransporteConfig>;

/**
 * Saves the report's shared configuration. Edits arrive per keystroke and are
 * saved together after a pause, always over the revision this page last saw.
 * A failed save is kept for retry; a reload drops everything queued so an old
 * edit can never be saved over the freshly loaded copy.
 */
export class SharedConfigSaver {
  private revision = 0;
  private pending: ReportConfig | null = null;
  private failed: ReportConfig | null = null;
  private inFlight = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Bumped by reset(); a save started before it no longer applies. */
  private generation = 0;

  constructor(
    private readonly save: Save,
    private readonly report: (event: SaverEvent) => void,
    private readonly delayMs: number,
  ) {}

  /** Starts over from a freshly loaded copy, discarding queued and failed edits. */
  reset(revision: number): void {
    clearTimeout(this.timer);
    this.pending = null;
    this.failed = null;
    this.revision = revision;
    this.generation += 1;
  }

  queue(config: ReportConfig): void {
    this.pending = config;
    this.failed = null;
    this.schedule();
  }

  /** Saves again the configuration whose last save failed. */
  async retry(): Promise<void> {
    if (!this.failed || this.pending) return;
    this.pending = this.failed;
    this.failed = null;
    await this.flush();
  }

  /** Called when the page closes: a pending edit is sent right away. */
  dispose(): void {
    clearTimeout(this.timer);
    void this.flush();
  }

  private schedule(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.delayMs);
  }

  private async flush(): Promise<void> {
    if (this.inFlight || !this.pending) return;
    const config = this.pending;
    const generation = this.generation;
    this.pending = null;
    this.inFlight = true;
    this.report({ tipo: 'guardando' });
    try {
      const result = await this.save(config, this.revision);
      if (generation !== this.generation) return;
      this.revision = result.revision;
      this.report({ tipo: 'guardado', result });
    } catch (e) {
      if (generation !== this.generation) return;
      if (!this.pending) this.failed = config;
      this.report({ tipo: 'error', mensaje: (e as Error).message, reintentable: !this.pending });
    } finally {
      this.inFlight = false;
      if (this.pending && generation === this.generation) this.schedule();
    }
  }
}
