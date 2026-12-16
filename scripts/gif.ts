/**
 * Record the README animation: the game playing itself, encoded as a GIF.
 *
 * @remarks
 * Usage: `pnpm gif [-- --level 3 --enemies hard --width 480 --every 3 --max-frames 600 --out docs/media/demo.gif]`.
 *
 * {@link GifDeps.open} serves the game with Vite and opens it in headless Chromium (Playwright)
 * at `?demo=<level>&enemies=<mode>&capture` (`src/game/demo.ts`): the Warden rule bot drives the
 * player's tank against the chosen enemies, and nothing moves until the script asks. {@link main}
 * then advances the game `--every` ticks per frame, reads the canvas scaled to `--width`, and
 * stops a little after the level ends (`--tail` frames of the result banner) or at `--max-frames`.
 * `scripts/gif-encoder.ts` turns the frames into a looping GIF whose frame delay matches game time
 * (3 ticks of 1/60 s = 5 hundredths). The simulation is deterministic, so the same options give
 * the same GIF.
 *
 * @packageDocumentation
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { parseArgs } from 'node:util';

import type { ResolvedServerUrls } from 'vite';

import { encodeGif } from './gif-encoder.ts';
import type { RgbaFrame } from './gif-encoder.ts';

/** One recorded step: the session mode and the frame drawn after it. */
export interface Shot {
  /** Session mode after the ticks (`briefing`, `playing`, `cleared`, `defeated`, ...). */
  readonly mode: string;
  /** The canvas, scaled. */
  readonly frame: RgbaFrame;
}

/** A game page opened for capture. */
export interface Capture {
  /**
   * Advance the game and read the canvas.
   *
   * @param ticks - Fixed ticks to run.
   * @param width - Width of the returned frame (height keeps the canvas ratio).
   * @returns The mode and the frame.
   */
  advance(ticks: number, width: number): Promise<Shot>;
  /** Close the page, the browser and the server. */
  close(): Promise<void>;
}

/** What {@link main} needs from the outside world. */
export interface GifDeps {
  /** Repository root (the Vite project). */
  readonly root: string;
  /**
   * Print a line.
   *
   * @param line - The line.
   */
  log(line: string): void;
  /**
   * Serve the game and open it at a query string.
   *
   * @param root - Repository root.
   * @param query - E.g. `?demo=7&enemies=hard&capture`.
   * @returns The capture handle.
   */
  open(root: string, query: string): Promise<Capture>;
  /**
   * Write a file, creating its folder.
   *
   * @param path - Absolute path.
   * @param bytes - Content.
   */
  write(path: string, bytes: Uint8Array): void;
}

/**
 * Script run in the page for one step: advance, then copy the canvas scaled into RGBA base64.
 *
 * @param ticks - Ticks to advance.
 * @param width - Output width.
 * @returns JavaScript source of an expression Playwright evaluates in the page.
 */
export function stepScript(ticks: number, width: number): string {
  return `(() => {
    const mode = window.neuroTanksCapture.advance(${String(ticks)});
    const source = document.querySelector('canvas#game');
    const canvas = document.createElement('canvas');
    canvas.width = ${String(width)};
    canvas.height = Math.round(${String(width)} * source.height / source.width);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let binary = '';
    for (let i = 0; i < data.length; i += 0x8000) {
      binary += String.fromCharCode.apply(null, data.subarray(i, i + 0x8000));
    }
    return { mode, width: canvas.width, height: canvas.height, data: btoa(binary) };
  })()`;
}

/**
 * Serve the repository with Vite and open the game in headless Chromium.
 *
 * @param root - Repository root.
 * @param query - Query string of the page.
 * @returns The capture handle.
 */
export async function openInBrowser(root: string, query: string): Promise<Capture> {
  const { createServer } = await import('vite');
  const { chromium } = await import('playwright');
  const server = await createServer({
    root,
    configFile: join(root, 'vite.config.ts'),
    logLevel: 'silent',
    server: { host: '127.0.0.1', port: 0 },
  });
  await server.listen();
  // `listen` has resolved the URLs; the first local one is the server.
  const base = (server.resolvedUrls as ResolvedServerUrls).local[0] as string;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  // Vite transforms the modules on the first load; under a loaded test run that can pass the
  // default 30 s, so allow more.
  await page.goto(`${base}${query}`, { timeout: PAGE_TIMEOUT_MS });
  await page.waitForFunction('window.neuroTanksCapture !== undefined', undefined, {
    timeout: PAGE_TIMEOUT_MS,
  });
  return {
    advance: async (ticks, width) => {
      const shot = await page.evaluate<{
        mode: string;
        width: number;
        height: number;
        data: string;
      }>(stepScript(ticks, width));
      return {
        mode: shot.mode,
        frame: {
          width: shot.width,
          height: shot.height,
          data: new Uint8Array(Buffer.from(shot.data, 'base64')),
        },
      };
    },
    close: async () => {
      await browser.close();
      await server.close();
    },
  };
}

/** The real browser, file system and console. */
export const DEFAULT_DEPS: GifDeps = {
  root: join(import.meta.dirname, '..'),
  log: (line) => {
    console.log(line);
  },
  open: openInBrowser,
  write: (path, bytes) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, bytes);
  },
};

/** Recording options. */
export interface GifOptions {
  /** 1-based campaign level. */
  readonly level: number;
  /** Enemies: `easy`, `medium`, `hard` or `rules`. */
  readonly enemies: string;
  /** Frame width in pixels. */
  readonly width: number;
  /** Ticks per frame. */
  readonly every: number;
  /** Most frames to record. */
  readonly maxFrames: number;
  /** Frames kept after the level ends. */
  readonly tail: number;
  /** Output path, relative to the root. */
  readonly out: string;
}

/** Defaults of the command line. */
/** How long to wait for the game page to load and expose its capture handle. */
export const PAGE_TIMEOUT_MS = 90_000;

export const DEFAULT_GIF: GifOptions = {
  level: 3,
  enemies: 'hard',
  width: 480,
  every: 3,
  maxFrames: 600,
  tail: 45,
  out: 'docs/media/demo.gif',
};

/**
 * Parse the command line.
 *
 * @param argv - Arguments.
 * @returns The options.
 * @throws Error on an unknown option or a value that is not a positive integer.
 */
export function parseGifArgs(argv: readonly string[]): GifOptions {
  const { values } = parseArgs({
    args: argv[0] === '--' ? argv.slice(1) : [...argv],
    options: {
      level: { type: 'string' },
      enemies: { type: 'string' },
      width: { type: 'string' },
      every: { type: 'string' },
      'max-frames': { type: 'string' },
      tail: { type: 'string' },
      out: { type: 'string' },
    },
    strict: true,
    allowPositionals: false,
  });
  /**
   * A positive integer option.
   *
   * @param name - Option name.
   * @param raw - Its text, if given.
   * @param fallback - Default.
   * @returns The value.
   * @throws Error if it is not a positive integer.
   */
  const positive = (name: string, raw: string | undefined, fallback: number): number => {
    const value = raw === undefined ? fallback : Number(raw);
    if (!Number.isInteger(value) || value < 1) {
      throw new Error(`--${name} must be a positive integer, got "${String(raw)}"`);
    }
    return value;
  };
  return {
    level: positive('level', values.level, DEFAULT_GIF.level),
    enemies: values.enemies ?? DEFAULT_GIF.enemies,
    width: positive('width', values.width, DEFAULT_GIF.width),
    every: positive('every', values.every, DEFAULT_GIF.every),
    maxFrames: positive('max-frames', values['max-frames'], DEFAULT_GIF.maxFrames),
    tail: positive('tail', values.tail, DEFAULT_GIF.tail),
    out: values.out ?? DEFAULT_GIF.out,
  };
}

/** Modes during which the level is still on. */
const ONGOING = new Set(['briefing', 'playing', 'paused']);

/**
 * Record the frames: from the briefing to `tail` frames after the level ends.
 *
 * @param capture - The open page.
 * @param options - Recording options.
 * @returns The frames and the mode the level ended in (`null` if it did not end).
 */
export async function record(
  capture: Capture,
  options: GifOptions,
): Promise<{ frames: RgbaFrame[]; ending: string | null }> {
  const frames: RgbaFrame[] = [];
  let ending: string | null = null;
  let left = options.tail;
  while (frames.length < options.maxFrames && left > 0) {
    const shot = await capture.advance(frames.length === 0 ? 0 : options.every, options.width);
    frames.push(shot.frame);
    if (ending === null && !ONGOING.has(shot.mode)) {
      ending = shot.mode;
    }
    if (ending !== null) {
      left -= 1;
    }
  }
  return { frames, ending };
}

/**
 * Run the command.
 *
 * @param argv - Command-line arguments.
 * @param deps - Browser, file system and output.
 * @returns 0 on success, 1 if recording failed, 2 on bad arguments.
 */
export async function main(argv: readonly string[], deps: GifDeps = DEFAULT_DEPS): Promise<number> {
  let options: GifOptions;
  try {
    options = parseGifArgs(argv);
  } catch (error) {
    deps.log(
      `error: ${(error as Error).message}\nUsage: pnpm gif -- [--level n] [--enemies mode] [--width px] [--every ticks] [--max-frames n] [--tail n] [--out path]`,
    );
    return 2;
  }
  const query = `?demo=${String(options.level)}&enemies=${options.enemies}&capture`;
  deps.log(`recording level ${String(options.level)} against ${options.enemies} (${query})`);
  let capture: Capture | null = null;
  try {
    capture = await deps.open(deps.root, query);
    const { frames, ending } = await record(capture, options);
    const gif = encodeGif(frames, Math.round((options.every * 100) / 60));
    const path = join(deps.root, options.out);
    deps.write(path, gif);
    deps.log(
      `wrote ${relative(deps.root, path)}: ${String(frames.length)} frames, ` +
        `${(gif.length / 1024).toFixed(0)} KiB, level ${ending ?? 'still running'}`,
    );
    return 0;
  } catch (error) {
    deps.log(`error: ${(error as Error).message}`);
    return 1;
  } finally {
    await capture?.close();
  }
}

/* v8 ignore next */
if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
