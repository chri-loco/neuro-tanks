/**
 * The campaign: the original levels of `levels/campaign/`, in play order.
 *
 * @remarks
 * The JSON files are bundled by Vite and validated by the engine's `parseLevel` when this module
 * loads, so a malformed level fails the build's tests, not a player's session. The order of the
 * imports is the order of play; a test checks it matches the files on disk.
 *
 * @packageDocumentation
 */

import { parseLevel } from '../engine/level.ts';
import type { Level } from '../engine/level.ts';
import level01 from '../../levels/campaign/01-boot-sequence.json' with { type: 'json' };
import level02 from '../../levels/campaign/02-twin-pylons.json' with { type: 'json' };
import level03 from '../../levels/campaign/03-patrol-route.json' with { type: 'json' };
import level04 from '../../levels/campaign/04-ditchwater.json' with { type: 'json' };
import level05 from '../../levels/campaign/05-crate-yard.json' with { type: 'json' };
import level06 from '../../levels/campaign/06-lancer-gate.json' with { type: 'json' };
import level07 from '../../levels/campaign/07-crossfire.json' with { type: 'json' };
import level08 from '../../levels/campaign/08-switchback.json' with { type: 'json' };
import level09 from '../../levels/campaign/09-wardens-den.json' with { type: 'json' };
import level10 from '../../levels/campaign/10-minefield-ring.json' with { type: 'json' };
import level11 from '../../levels/campaign/11-bastion.json' with { type: 'json' };
import level12 from '../../levels/campaign/12-final-array.json' with { type: 'json' };

/** Raw level data, in play order. */
export const CAMPAIGN_DATA: readonly unknown[] = [
  level01,
  level02,
  level03,
  level04,
  level05,
  level06,
  level07,
  level08,
  level09,
  level10,
  level11,
  level12,
];

/** The validated campaign levels, in play order. */
export const CAMPAIGN: readonly Level[] = CAMPAIGN_DATA.map((data) => parseLevel(data));
