/**
 * Evaluators: play many networks' matches, in this thread or on every core.
 *
 * @remarks
 * The trainer hands an {@link Evaluator} a batch of jobs (one network and its scenarios each) and
 * gets the statistics back in job order. {@link localEvaluator} plays them in the calling thread:
 * simple, used by tests and for one-off checks. {@link workerEvaluator} starts one
 * `worker_threads` worker per core, sends each idle worker the next job and collects the replies;
 * since the matches are deterministic the result is identical to the local one, only faster.
 *
 * Failure modes: a job that throws in a worker, or a worker that crashes, rejects the whole batch
 * with the message; `close()` terminates the workers (a run must call it, or Node stays alive).
 *
 * @packageDocumentation
 */

import { Worker } from 'node:worker_threads';
import type { MlpShape } from '../ai/mlp.ts';
import type { SensorGroup } from '../ai/sensors.ts';
import type { Level } from '../engine/level.ts';
import { evaluateWeights, indexLevels } from './harness.ts';
import type { MatchStats, ScenarioSpec } from './harness.ts';
import type { WorkerReply, WorkerRequest } from './worker.ts';

/** One network to evaluate. */
export interface EvalJob {
  /** Network weights. */
  readonly weights: Float64Array;
  /** Scenarios to play. */
  readonly specs: readonly ScenarioSpec[];
}

/** Something that plays batches of jobs. */
export interface Evaluator {
  /** Threads doing the work. */
  readonly threads: number;
  /**
   * Play every job.
   *
   * @param shape - Shape shared by every network.
   * @param jobs - The jobs.
   * @param disabled - Sensor groups forced to zero.
   * @returns The statistics of each job, in job order.
   */
  evaluate(
    shape: MlpShape,
    jobs: readonly EvalJob[],
    disabled: readonly SensorGroup[],
  ): Promise<MatchStats[][]>;
  /**
   * Release the threads.
   *
   * @returns When they are gone.
   */
  close(): Promise<void>;
}

/**
 * An evaluator that plays in the calling thread.
 *
 * @param levels - Levels the jobs may refer to.
 * @returns The evaluator.
 */
export function localEvaluator(levels: readonly Level[]): Evaluator {
  const index = indexLevels(levels);
  return {
    threads: 1,
    evaluate: (shape, jobs, disabled) =>
      Promise.resolve(
        jobs.map((job) => evaluateWeights(shape, job.weights, job.specs, index, disabled)),
      ),
    close: () => Promise.resolve(),
  };
}

/** Where the worker module lives. */
export const WORKER_URL = new URL('./worker.ts', import.meta.url);

/**
 * An evaluator that spreads jobs over worker threads.
 *
 * @param levels - Levels the jobs may refer to (copied to each worker).
 * @param threads - Workers to start (at least 1).
 * @param url - Worker module (tests may point elsewhere).
 * @returns The evaluator.
 * @throws RangeError if `threads` is not a positive integer.
 */
export function workerEvaluator(
  levels: readonly Level[],
  threads: number,
  url: URL = WORKER_URL,
): Evaluator {
  if (!Number.isInteger(threads) || threads < 1) {
    throw new RangeError(`threads must be a positive integer, got ${threads}`);
  }
  const workers = Array.from({ length: threads }, () => new Worker(url, { workerData: levels }));
  let issued = 0;
  return {
    threads,
    evaluate: (shape, jobs, disabled) => {
      const base = issued;
      issued += jobs.length;
      return runBatch(workers, shape, jobs, disabled, base);
    },
    close: async () => {
      await Promise.all(workers.map((worker) => worker.terminate()));
    },
  };
}

/**
 * Play a batch on a set of workers, each taking the next job when it finishes one.
 *
 * @param workers - Idle workers.
 * @param shape - Network shape.
 * @param jobs - The jobs.
 * @param disabled - Sensor groups forced to zero.
 * @param base - Id of the batch's first job. Ids never repeat across batches, so a reply still in
 * flight from a failed batch is recognised and ignored.
 * @returns The statistics in job order.
 */
function runBatch(
  workers: readonly Worker[],
  shape: MlpShape,
  jobs: readonly EvalJob[],
  disabled: readonly SensorGroup[],
  base: number,
): Promise<MatchStats[][]> {
  return new Promise((resolve, reject) => {
    const results: MatchStats[][] = new Array<MatchStats[]>(jobs.length);
    let next = 0;
    let done = 0;
    const cleanups: (() => void)[] = [];

    /** Detach every listener of this batch. */
    const finish = (): void => {
      for (const cleanup of cleanups) {
        cleanup();
      }
    };

    /**
     * Send the next job to a worker, if any is left.
     *
     * @param worker - An idle worker.
     */
    const feed = (worker: Worker): void => {
      if (next < jobs.length) {
        const job = jobs[next] as EvalJob;
        const request: WorkerRequest = {
          id: base + next++,
          shape,
          weights: job.weights,
          specs: job.specs,
          disabled,
        };
        worker.postMessage(request);
      }
    };

    /**
     * Stop the batch with an error.
     *
     * @param error - What went wrong.
     */
    const fail = (error: Error): void => {
      // Detaching every listener means no later reply or crash of this batch gets here again.
      finish();
      reject(error);
    };

    if (jobs.length === 0) {
      resolve([]);
      return;
    }
    for (const worker of workers) {
      /**
       * Store a reply and keep the worker busy.
       *
       * @param reply - The worker's reply.
       */
      const onMessage = (reply: WorkerReply): void => {
        const index = reply.id - base;
        if (index < 0 || index >= jobs.length) {
          return;
        }
        if ('error' in reply) {
          fail(new Error(`job ${index}: ${reply.error}`));
          return;
        }
        results[index] = reply.stats;
        done++;
        if (done === jobs.length) {
          finish();
          resolve(results);
        } else {
          feed(worker);
        }
      };
      worker.on('message', onMessage);
      worker.on('error', fail);
      cleanups.push(() => {
        worker.off('message', onMessage);
        worker.off('error', fail);
      });
      feed(worker);
    }
  });
}
