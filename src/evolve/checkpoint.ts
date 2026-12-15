/**
 * The files of a training run in `data/runs/<run>/`: checkpoint, history, progress, champions.
 *
 * @remarks
 * | File                       | Content                                                      |
 * | -------------------------- | ------------------------------------------------------------ |
 * | `checkpoint.json`          | Everything needed to resume: config, generation, stage, RNG state, population, best |
 * | `history.jsonl`            | One {@link GenerationRecord} per line (the fitness curve)    |
 * | `progress.log`             | The human-readable progress lines, as printed               |
 * | `best.json`                | The best network on validation so far (genome file)          |
 * | `champions/gen-XXXX.json`  | The generation's best every few generations (in-game difficulties) |
 *
 * The checkpoint is written to a temporary file and renamed, so a run killed mid-write leaves the
 * previous checkpoint intact. History and progress are appended; on resume the trainer trims the
 * history to the checkpoint's generation, so a generation logged but not checkpointed is not
 * counted twice.
 *
 * @packageDocumentation
 */

import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import type { RngState } from '../engine/rng.ts';
import type { TrainConfig } from './config.ts';

/** Format tag of `checkpoint.json`. */
export const RUN_FORMAT = 'neuro-tanks-run/1';

/** One generation, as logged in `history.jsonl`. */
export interface GenerationRecord {
  /** Generation number, from 1. */
  readonly generation: number;
  /** Curriculum stage played. */
  readonly stage: string;
  /** Best fitness. */
  readonly bestFitness: number;
  /** Mean fitness of the population. */
  readonly meanFitness: number;
  /** Mean win rate of the elites. */
  readonly eliteWinRate: number;
  /** Win rate of the whole population. */
  readonly winRate: number;
  /** Allies destroyed per match, whole population. */
  readonly friendlyKillsPerMatch: number;
  /** Self-destructions per match, whole population. */
  readonly selfKillsPerMatch: number;
  /** Ticks simulated (validation included). */
  readonly ticks: number;
  /** Wall-clock seconds of the generation. */
  readonly seconds: number;
  /** Validation score of the generation's best, or `null` if not validated. */
  readonly validation: number | null;
  /** Its validation win rate, or `null`. */
  readonly validationWinRate: number | null;
  /** Whether it became the run's best. */
  readonly newBest: boolean;
}

/** The best network on validation. */
export interface BestRecord {
  /** Generation it comes from. */
  readonly generation: number;
  /** Validation score. */
  readonly validation: number;
  /** Validation win rate. */
  readonly validationWinRate: number;
  /** Its weights. */
  readonly weights: readonly number[];
}

/** Everything needed to resume a run. */
export interface Checkpoint {
  /** Always {@link RUN_FORMAT}. */
  readonly format: string;
  /** The run configuration. */
  readonly config: TrainConfig;
  /** Generations completed. */
  readonly generation: number;
  /** Index of the current curriculum stage. */
  readonly stage: number;
  /** State of the run's generator. */
  readonly rng: RngState;
  /** Weights of the next generation. */
  readonly population: readonly (readonly number[])[];
  /** Best network on validation so far. */
  readonly best: BestRecord | null;
  /** Wall-clock seconds spent so far. */
  readonly seconds: number;
}

/** Paths of a run's files. */
export interface RunPaths {
  /** The run folder. */
  readonly dir: string;
  /** `checkpoint.json`. */
  readonly checkpoint: string;
  /** `history.jsonl`. */
  readonly history: string;
  /** `progress.log`. */
  readonly progress: string;
  /** `best.json`. */
  readonly best: string;
  /** `champions/`. */
  readonly champions: string;
}

/**
 * The paths of a run.
 *
 * @param dir - The run folder.
 * @returns Its file paths.
 */
export function runPaths(dir: string): RunPaths {
  return {
    dir,
    checkpoint: join(dir, 'checkpoint.json'),
    history: join(dir, 'history.jsonl'),
    progress: join(dir, 'progress.log'),
    best: join(dir, 'best.json'),
    champions: join(dir, 'champions'),
  };
}

/**
 * Path of a champion snapshot.
 *
 * @param paths - The run's paths.
 * @param generation - Its generation.
 * @returns `champions/gen-XXXX.json`.
 */
export function championPath(paths: RunPaths, generation: number): string {
  return join(paths.champions, `gen-${String(generation).padStart(4, '0')}.json`);
}

/**
 * Write JSON atomically (temporary file, then rename), creating the folder.
 *
 * @param path - Destination.
 * @param value - Anything `JSON.stringify` accepts.
 */
export function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(value)}\n`);
  renameSync(tmp, path);
}

/**
 * Save the checkpoint.
 *
 * @param paths - The run's paths.
 * @param checkpoint - The checkpoint.
 */
export function saveCheckpoint(paths: RunPaths, checkpoint: Checkpoint): void {
  writeJson(paths.checkpoint, checkpoint);
}

/**
 * Load the checkpoint, if the run has one.
 *
 * @param paths - The run's paths.
 * @returns The checkpoint, or `null` for a new run.
 * @throws Error if the file exists but is not a checkpoint of this format.
 */
export function loadCheckpoint(paths: RunPaths): Checkpoint | null {
  if (!existsSync(paths.checkpoint)) {
    return null;
  }
  const data = JSON.parse(readFileSync(paths.checkpoint, 'utf8')) as Partial<Checkpoint> | null;
  if (data?.format !== RUN_FORMAT) {
    throw new Error(`${paths.checkpoint}: not a "${RUN_FORMAT}" checkpoint`);
  }
  return data as Checkpoint;
}

/**
 * Append a line to a text file, creating the folder.
 *
 * @param path - The file.
 * @param line - Text without the newline.
 */
function appendLine(path: string, line: string): void {
  mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, `${line}\n`);
}

/**
 * Log a generation in `history.jsonl`.
 *
 * @param paths - The run's paths.
 * @param record - The generation.
 */
export function appendHistory(paths: RunPaths, record: GenerationRecord): void {
  appendLine(paths.history, JSON.stringify(record));
}

/**
 * Append a progress line to `progress.log`.
 *
 * @param paths - The run's paths.
 * @param line - The line, as printed.
 */
export function appendProgress(paths: RunPaths, line: string): void {
  appendLine(paths.progress, line);
}

/**
 * Read the history of a run.
 *
 * @param paths - The run's paths.
 * @returns The records, oldest first (empty if none).
 */
export function readHistory(paths: RunPaths): GenerationRecord[] {
  if (!existsSync(paths.history)) {
    return [];
  }
  return readFileSync(paths.history, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as GenerationRecord);
}

/**
 * Keep only the history up to a generation (used on resume).
 *
 * @param paths - The run's paths.
 * @param generation - Last generation to keep.
 */
export function trimHistory(paths: RunPaths, generation: number): void {
  const kept = readHistory(paths).filter((record) => record.generation <= generation);
  mkdirSync(paths.dir, { recursive: true });
  writeFileSync(paths.history, kept.map((record) => `${JSON.stringify(record)}\n`).join(''));
}
