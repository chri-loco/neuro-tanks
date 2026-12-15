/**
 * Who drives the enemies: the rule bots of each chassis, or an evolved network at three difficulties.
 *
 * @remarks
 * The three networks are the files `genomes/{easy,medium,hard}.json` written by
 * `pnpm difficulties`: champions of the main training runs picked on the validation levels.
 * They are bundled like the levels and validated by `parseGenome` when this module loads. In a
 * neural mode every enemy spawn gets the `neuro` chassis (the one the networks were trained on)
 * and its own copy of the network, so allies on the same side are copies of one network, as in
 * training.
 *
 * @packageDocumentation
 */

import { brainForKind, createBot } from '../ai/bots.ts';
import { parseGenome } from '../ai/genome.ts';
import type { Genome } from '../ai/genome.ts';
import { neuralController } from '../ai/policy.ts';
import type { Controller } from '../engine/match.ts';
import type { Tank } from '../engine/types.ts';
import easyData from '../../genomes/easy.json' with { type: 'json' };
import hardData from '../../genomes/hard.json' with { type: 'json' };
import mediumData from '../../genomes/medium.json' with { type: 'json' };

/** Enemy modes, in menu order. */
export const OPPONENT_MODES = ['rules', 'easy', 'medium', 'hard'] as const;

/** One of {@link OPPONENT_MODES}. */
export type OpponentMode = (typeof OPPONENT_MODES)[number];

/** Menu and briefing labels. */
export const OPPONENT_LABELS: Readonly<Record<OpponentMode, string>> = {
  rules: 'Rule bots',
  easy: 'Neural · Easy',
  medium: 'Neural · Medium',
  hard: 'Neural · Hard',
};

/** The bundled networks. */
export const NETWORKS: Readonly<Record<Exclude<OpponentMode, 'rules'>, Genome>> = {
  easy: parseGenome(easyData),
  medium: parseGenome(mediumData),
  hard: parseGenome(hardData),
};

/**
 * Whether a mode puts networks on the enemy side.
 *
 * @param mode - The mode.
 * @returns `true` for the three neural difficulties.
 */
export function isNeural(mode: OpponentMode): mode is Exclude<OpponentMode, 'rules'> {
  return mode !== 'rules';
}

/**
 * The controller of one enemy tank.
 *
 * @param mode - Enemy mode.
 * @param tank - The enemy tank.
 * @param seed - Seed for a rule bot's randomness (networks have none).
 * @returns The controller.
 */
export function enemyController(mode: OpponentMode, tank: Tank, seed: number): Controller {
  return isNeural(mode)
    ? neuralController(NETWORKS[mode])
    : createBot(brainForKind(tank.kind), seed);
}
