import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import type { RgbaFrame } from '../../scripts/gif-encoder.ts';
import {
  DEFAULT_DEPS,
  DEFAULT_GIF,
  main,
  openInBrowser,
  parseGifArgs,
  record,
  stepScript,
} from '../../scripts/gif.ts';
import type { Capture, GifDeps } from '../../scripts/gif.ts';

const temps: string[] = [];

afterAll(() => {
  for (const dir of temps) {
    rmSync(dir, { recursive: true, force: true });
  }
});

/**
 * A 2 × 1 frame of one grey level.
 *
 * @param level - Grey level.
 * @returns The frame.
 */
function grey(level: number): RgbaFrame {
  return {
    width: 2,
    height: 1,
    data: Uint8Array.of(level, level, level, 255, level, level, level, 255),
  };
}

/**
 * A fake page that plays a scripted list of modes.
 *
 * @param modes - Mode after each advance; the last repeats.
 * @returns The capture, the ticks asked for, and whether it was closed.
 */
function fakeCapture(modes: readonly string[]): {
  capture: Capture;
  ticks: number[];
  closed: () => boolean;
} {
  const ticks: number[] = [];
  let closed = false;
  return {
    capture: {
      advance: (count) => {
        ticks.push(count);
        const mode = modes[Math.min(ticks.length - 1, modes.length - 1)] ?? 'playing';
        return Promise.resolve({ mode, frame: grey(ticks.length * 10) });
      },
      close: () => {
        closed = true;
        return Promise.resolve();
      },
    },
    ticks,
    closed: () => closed,
  };
}

describe('parseGifArgs', () => {
  it('has defaults and reads every option', () => {
    expect(parseGifArgs([])).toEqual(DEFAULT_GIF);
    expect(
      parseGifArgs([
        '--',
        '--level=9',
        '--enemies=easy',
        '--width=240',
        '--every=2',
        '--max-frames=10',
        '--tail=3',
        '--out=x.gif',
      ]),
    ).toEqual({
      level: 9,
      enemies: 'easy',
      width: 240,
      every: 2,
      maxFrames: 10,
      tail: 3,
      out: 'x.gif',
    });
  });

  it('refuses unknown options and values that are not positive integers', () => {
    expect(() => parseGifArgs(['--speed=2'])).toThrow();
    expect(() => parseGifArgs(['--width=0'])).toThrow(
      '--width must be a positive integer, got "0"',
    );
    expect(() => parseGifArgs(['--every=1.5'])).toThrow('--every');
  });
});

describe('stepScript', () => {
  it('advances the page and reads the canvas at the asked width', () => {
    const script = stepScript(3, 240);
    expect(script).toContain('window.neuroTanksCapture.advance(3)');
    expect(script).toContain('canvas.width = 240');
    expect(script).toContain('btoa(binary)');
  });
});

describe('record', () => {
  it('records from the first frame to a few frames after the level ends', async () => {
    const { capture, ticks } = fakeCapture(['briefing', 'playing', 'playing', 'defeated']);
    const { frames, ending } = await record(capture, { ...DEFAULT_GIF, every: 3, tail: 2 });
    expect(ticks).toEqual([0, 3, 3, 3, 3]);
    expect(frames).toHaveLength(5);
    expect(ending).toBe('defeated');
  });

  it('stops at the frame limit when the level does not end', async () => {
    const { capture } = fakeCapture(['playing']);
    const { frames, ending } = await record(capture, { ...DEFAULT_GIF, maxFrames: 4 });
    expect(frames).toHaveLength(4);
    expect(ending).toBeNull();
  });
});

describe('main', () => {
  /**
   * Fake dependencies around a capture.
   *
   * @param capture - What `open` returns, or an error it throws.
   * @returns The deps, the log, the written files and the opened query.
   */
  function setup(capture: Capture | Error): {
    deps: GifDeps;
    lines: string[];
    written: Map<string, Uint8Array>;
    queries: string[];
  } {
    const lines: string[] = [];
    const written = new Map<string, Uint8Array>();
    const queries: string[] = [];
    const deps: GifDeps = {
      root: join('/', 'repo'),
      log: (line) => lines.push(line),
      open: (_root, query) => {
        queries.push(query);
        return capture instanceof Error ? Promise.reject(capture) : Promise.resolve(capture);
      },
      write: (path, bytes) => written.set(path, bytes),
    };
    return { deps, lines, written, queries };
  }

  it('records, encodes and writes the GIF, then closes the page', async () => {
    const fake = fakeCapture(['briefing', 'cleared']);
    const { deps, lines, written, queries } = setup(fake.capture);
    expect(await main(['--level=5', '--tail=1', '--out=out/demo.gif'], deps)).toBe(0);
    expect(queries).toEqual(['?demo=5&enemies=hard&capture']);
    const gif = written.get(join('/', 'repo', 'out', 'demo.gif'));
    expect(new TextDecoder().decode(gif?.subarray(0, 6))).toBe('GIF89a');
    expect(lines.at(-1)).toMatch(/^wrote out[\\/]demo\.gif: 2 frames, \d+ KiB, level cleared$/);
    expect(fake.closed()).toBe(true);
  });

  it('says when the level was still running at the frame limit', async () => {
    const { deps, lines } = setup(fakeCapture(['playing']).capture);
    expect(await main(['--max-frames=2'], deps)).toBe(0);
    expect(lines.at(-1)).toMatch(/level still running$/);
  });

  it('fails cleanly when the page cannot open or the recording breaks', async () => {
    const closed = setup(new Error('no browser'));
    expect(await main([], closed.deps)).toBe(1);
    expect(closed.lines.at(-1)).toBe('error: no browser');

    const broken = fakeCapture(['playing']);
    broken.capture.advance = () => Promise.reject(new Error('page crashed'));
    const failing = setup(broken.capture);
    expect(await main([], failing.deps)).toBe(1);
    expect(failing.lines.at(-1)).toBe('error: page crashed');
    expect(broken.closed()).toBe(true);
  });

  it('refuses bad arguments with the usage', async () => {
    const { deps, lines } = setup(new Error('unused'));
    expect(await main(['--width=-3'], deps)).toBe(2);
    expect(lines[0]).toMatch(/^error: --width must be a positive integer.*\nUsage: pnpm gif/);
  });
});

describe('DEFAULT_DEPS', () => {
  it('writes files in new folders and prints to the console', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gif-'));
    temps.push(dir);
    const path = join(dir, 'a', 'b.gif');
    DEFAULT_DEPS.write(path, Uint8Array.of(1, 2, 3));
    expect([...readFileSync(path)]).toEqual([1, 2, 3]);
    const original = console.log;
    const printed: unknown[] = [];
    console.log = (line: unknown) => printed.push(line);
    try {
      DEFAULT_DEPS.log('hello');
    } finally {
      console.log = original;
    }
    expect(printed).toEqual(['hello']);
    expect(DEFAULT_DEPS.open).toBe(openInBrowser);
  });

  it('opens the real game in headless Chromium and captures frames', async () => {
    const capture = await openInBrowser(DEFAULT_DEPS.root, '?demo=3&enemies=hard&capture');
    try {
      const first = await capture.advance(0, 48);
      expect(first.mode).toBe('briefing');
      expect([first.frame.width, first.frame.height]).toEqual([48, 32]);
      expect(first.frame.data).toHaveLength(48 * 32 * 4);
      const later = await capture.advance(160, 48);
      expect(later.mode).toBe('playing');
    } finally {
      await capture.close();
    }
  }, 180_000);
});
