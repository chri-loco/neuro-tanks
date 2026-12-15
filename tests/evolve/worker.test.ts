import { describe, expect, it } from 'vitest';

import { DEFAULT_SHAPE } from '../../src/ai/genome.ts';
import { parameterCount } from '../../src/ai/mlp.ts';
import { evaluateWeights, indexLevels } from '../../src/evolve/harness.ts';
import { handleRequest, serve } from '../../src/evolve/worker.ts';
import type { ReplyPort, WorkerReply, WorkerRequest } from '../../src/evolve/worker.ts';
import { makeLevel, OPEN } from '../engine/fixtures.ts';

const LEVEL = makeLevel(OPEN, ['neuro'], 'arena');

/**
 * A request for a still network on the test arena.
 *
 * @param id - Job id.
 * @param levelId - Level of its single scenario.
 * @returns The request.
 */
function request(id: number, levelId = 'arena'): WorkerRequest {
  return {
    id,
    shape: DEFAULT_SHAPE,
    weights: new Float64Array(parameterCount(DEFAULT_SHAPE)),
    specs: [{ levelId, opponent: 'sentry', seed: 2, maxTicks: 120 }],
    disabled: [],
  };
}

describe('handleRequest', () => {
  it('plays the matches exactly as the main thread would', () => {
    const index = indexLevels([LEVEL]);
    const req = request(7);
    expect(handleRequest(index, req)).toEqual({
      id: 7,
      stats: evaluateWeights(req.shape, req.weights, req.specs, index),
    });
  });

  it('turns an exception into an error reply', () => {
    expect(handleRequest(indexLevels([LEVEL]), request(3, 'missing'))).toEqual({
      id: 3,
      error: 'unknown level "missing"',
    });
  });
});

describe('serve', () => {
  it('answers every message on the port', () => {
    const replies: WorkerReply[] = [];
    let listener: ((req: WorkerRequest) => void) | null = null;
    const port: ReplyPort = {
      on: (_event, handler) => {
        listener = handler;
      },
      postMessage: (reply) => replies.push(reply),
    };
    serve(port, [LEVEL]);
    const deliver = listener as ((req: WorkerRequest) => void) | null;
    expect(deliver).not.toBeNull();
    deliver?.(request(1));
    deliver?.(request(2, 'missing'));
    expect(replies.map((reply) => reply.id)).toEqual([1, 2]);
    expect('stats' in (replies[0] as WorkerReply)).toBe(true);
    expect('error' in (replies[1] as WorkerReply)).toBe(true);
  });
});
