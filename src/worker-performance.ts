import { msg } from './i18n';
import type { DisplayTrack } from './opening-playback';
import type { PoseInspection } from './types';

export interface PoseQuery { id: number; times: number[]; inspect: boolean }
export interface ExactFrame { pose: Float32Array; inspection?: PoseInspection }
export interface PoseReply { id: number; frames?: ExactFrame[]; error?: string }

/** Exclusive ownership of one verified Rust evaluator in its worker.
 * Display sampling is synchronous. Review and export query Rust at the
 * requested times, independently of the display rate and of prior seeks. */
export class WorkerPerformance {
  private serial = 0;
  private closed = false;
  private readonly pending = new Map<number,{
    resolve: (frames: ExactFrame[]) => void; reject: (error: Error) => void;
  }>();

  constructor(private readonly worker: Worker, private readonly track: DisplayTrack,
              private readonly planJson: string) {
    worker.onmessage = ({data}: MessageEvent<PoseReply>) => {
      const job = this.pending.get(data.id);
      if (!job) return;
      this.pending.delete(data.id);
      if (data.frames) job.resolve(data.frames);
      else job.reject(new Error(data.error));
    };
    worker.onerror = worker.onmessageerror = () => this.close(this.unavailable());
  }

  plan_json() { return this.planJson; }
  evaluate_rig_at(time: number) { return this.track.sample(time)!.slice(); }

  exact(times: number[], inspect: boolean): Promise<ExactFrame[]> {
    if (this.closed) return Promise.reject(this.unavailable());
    const id = ++this.serial;
    return new Promise((resolve,reject) => {
      this.pending.set(id,{resolve,reject});
      try { this.worker.postMessage({id,times,inspect} satisfies PoseQuery); }
      catch (error) { this.pending.delete(id); reject(error); }
    });
  }

  free() { this.close(new DOMException('Evaluation canceled', 'AbortError')); }

  private unavailable() {
    return new Error(msg("The analysis engine could not run. Try again.", "분석 엔진을 실행하지 못했습니다. 다시 시도해 주세요."));
  }
  private close(reason: Error) {
    if (this.closed) return;
    this.closed = true;
    this.worker.terminate();
    for (const job of this.pending.values()) job.reject(reason);
    this.pending.clear();
  }
}
