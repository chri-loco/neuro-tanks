/**
 * The evaluation worker: plays the matches of one network at a time, in its own thread.
 *
 * @remarks
 * The pool starts one worker per core with the levels in `workerData`. Each request carries a
 * network (shape and weights), the scenarios to play and the disabled sensor groups; the reply
 * carries the match statistics, or the error message if something threw (the pool then rejects
 * the whole batch). The matches are deterministic, so a worker gives exactly what the main thread
 * would.
 *
 * @packageDocumentation
 */

import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import type { MlpShape } from '../ai/mlp.ts';
import type { SensorGroup } from '../ai/sensors.ts';
import type { Level } from '../engine/level.ts';
import { evaluateWeights, indexLevels } from './harness.ts';
import type { LevelIndex, MatchStats, ScenarioSpec } from './harness.ts';

/** Work for one network. */
export interface WorkerRequest {
  /** Job id, echoed in the reply. */
  readonly id: number;
  /** Network shape. */
  readonly shape: MlpShape;
  /** Network weights. */
  readonly weights: Float64Array;
  /** Scenarios to play. */
  readonly specs: readonly ScenarioSpec[];
  /** Sensor groups forced to zero. */
  readonly disabled: readonly SensorGroup[];
}

/** The answer to a {@link WorkerRequest}. */
export type WorkerReply =
  | { readonly id: number; readonly stats: MatchStats[] }
  | { readonly id: number; readonly error: string };

/** The part of a message port the worker uses. */
export interface ReplyPort {
  /**
   * Listen for requests.
   *
   * @param event - Always `message`.
   * @param listener - Called with each request.
   */
  on(event: 'message', listener: (request: WorkerRequest) => void): void;
  /**
   * Send a reply.
   *
   * @param reply - The reply.
   */
  postMessage(reply: WorkerReply): void;
}

/**
 * Play the matches of one request.
 *
 * @param levels - Levels known to this worker.
 * @param request - The request.
 * @returns The statistics, or the error message.
 */
export function handleRequest(levels: LevelIndex, request: WorkerRequest): WorkerReply {
  try {
    const stats = evaluateWeights(
      request.shape,
      request.weights,
      request.specs,
      levels,
      request.disabled,
    );
    return { id: request.id, stats };
  } catch (error) {
    return { id: request.id, error: (error as Error).message };
  }
}

/**
 * Answer every request arriving on a port.
 *
 * @param port - The worker's port to the pool.
 * @param levels - Levels sent by the pool.
 */
export function serve(port: ReplyPort, levels: readonly Level[]): void {
  const index = indexLevels(levels);
  port.on('message', (request) => {
    port.postMessage(handleRequest(index, request));
  });
}

/* v8 ignore next */
if (!isMainThread && parentPort !== null) serve(parentPort, workerData as Level[]);
