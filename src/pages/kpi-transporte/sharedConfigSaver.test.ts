import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SharedConfigSaver, type SaverEvent } from './sharedConfigSaver';

const saved = (revision: number) => ({ config: {}, revision, updatedAt: '2026-12-07T21:00:00.000Z', updatedByName: 'Luciana' });

describe('SharedConfigSaver', () => {
  let save: ReturnType<typeof vi.fn>;
  let events: SaverEvent[];
  let saver: SharedConfigSaver;

  beforeEach(() => {
    vi.useFakeTimers();
    save = vi.fn().mockImplementation((_c, revision: number) => Promise.resolve(saved(revision + 1)));
    events = [];
    saver = new SharedConfigSaver(save as never, (e) => events.push(e), 800);
    saver.reset(3);
  });

  afterEach(() => vi.useRealTimers());

  it('saves consecutive edits once, with the latest one, over the loaded revision', async () => {
    saver.queue({ v: 1 });
    saver.queue({ v: 2 });
    await vi.advanceTimersByTimeAsync(800);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ v: 2 }, 3);
    expect(events.at(-1)).toMatchObject({ tipo: 'guardado', result: { revision: 4 } });
  });

  it('keeps a configuration whose save failed so it can be retried', async () => {
    save.mockRejectedValueOnce(new Error('Failed to fetch'));
    saver.queue({ v: 1 });
    await vi.advanceTimersByTimeAsync(800);
    expect(events.at(-1)).toEqual({ tipo: 'error', mensaje: 'Failed to fetch', reintentable: true });
    await saver.retry();
    expect(save).toHaveBeenLastCalledWith({ v: 1 }, 3);
    expect(events.at(-1)).toMatchObject({ tipo: 'guardado' });
  });

  it('discards queued edits when the shared copy is reloaded', async () => {
    saver.queue({ v: 1 });
    saver.reset(7);
    await vi.advanceTimersByTimeAsync(800);
    expect(save).not.toHaveBeenCalled();
    await saver.retry();
    expect(save).not.toHaveBeenCalled();
  });

  it('ignores a save that finishes after a reload and does not adopt its revision', async () => {
    let finish!: (v: unknown) => void;
    save.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    saver.queue({ v: 1 });
    await vi.advanceTimersByTimeAsync(800);
    saver.queue({ v: 2 }); // edited while the first save was in flight
    saver.reset(9);
    finish(saved(4));
    await vi.advanceTimersByTimeAsync(2000);
    expect(save).toHaveBeenCalledTimes(1);
    saver.queue({ v: 3 });
    await vi.advanceTimersByTimeAsync(800);
    expect(save).toHaveBeenLastCalledWith({ v: 3 }, 9);
  });

  it('saves an edit made during an in-flight save right after it, over the new revision', async () => {
    let finish!: (v: unknown) => void;
    save.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    saver.queue({ v: 1 });
    await vi.advanceTimersByTimeAsync(800);
    saver.queue({ v: 2 });
    finish(saved(4));
    await vi.advanceTimersByTimeAsync(800);
    expect(save).toHaveBeenLastCalledWith({ v: 2 }, 4);
  });

  it('sends a pending edit immediately when the page closes', async () => {
    saver.queue({ v: 1 });
    saver.dispose();
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledWith({ v: 1 }, 3);
  });
});
