# Rule bots (M2)

Hand-written drivers for tanks. They are three things at once:

- the **enemies of the game** until evolved networks replace them (M4), one tier per enemy chassis;
- the **stand-ins for the human** during training (M3): a network learns against them;
- the **baselines** of the evaluation (M4): `idle`, `random` and every tier, in the same role as
  the network.

Everything lives in `src/ai/`, imports only `src/engine/`, and runs unchanged in the browser and in
Node.

## The four tiers

One rule engine (`RuleBot` in `src/ai/bots.ts`) and one `BrainProfile` per tier. Each enemy chassis
is driven by its own tier (`brainForKind`); the `player` and `neuro` chassis default to the warden.

| Tier       | Moves                               | Reaction | Aim error | Leads targets | Dodges bullets | Bank shots | Mines |
| ---------- | ----------------------------------- | -------- | --------- | ------------- | -------------- | ---------- | ----- |
| **Sentry** | no (fixed turret, sweeps when idle) | 40 ticks | ±0.12 rad | no            | never          | no         | no    |
| **Rover**  | patrols, closes to 120–260 units    | 24 ticks | ±0.08 rad | no            | never          | no         | no    |
| **Lancer** | strafes at 180–340 units            | 12 ticks | ±0.03 rad | yes           | 55% of bullets | no         | no    |
| **Warden** | strafes at 120–280 units            | 6 ticks  | ±0.02 rad | yes           | 75% of bullets | yes        | yes   |

The chassis add their own differences (`src/engine/specs.ts`): a sentry reloads in 1.5 s, a lancer
fires fast bullets that do not bounce, a warden's bullets bounce twice.

Baselines: `idle` never acts; `random` holds a random action (movement, turret, trigger, a 5%
chance of a mine) for 15–45 ticks, then draws another.

## What a bot knows

Rule bots obey the same honesty rule the networks' sensors will (`src/ai/perception.ts`):

- an opponent is known **only in line of sight** (walls and crates block sight, ditches do not);
- after it disappears, the bot remembers where it was last seen, and its velocity if it was seen on
  consecutive ticks (`TargetMemory`), for a tier-dependent number of ticks (90–300);
- allies are always known: a team shares positions.

A bot that reaches the remembered spot and finds nothing forgets it and goes back to patrolling.

## Decisions, every tick

1. **Perceive**: nearest visible opponent, or the remembered sighting.
2. **Aim** (`src/ai/aim.ts`): toward the visible opponent (ahead of it if the tier leads, using the
   estimated velocity and the bullet speed), plus the tier's aim error, redrawn after every shot.
   With nothing visible but a fresh memory, a warden searches 120 directions every 10 ticks for a
   **bank shot** whose bounced path passes within 20 units of the remembered position
   (`findBankShot`); other tiers just turn toward the memory. The turret command is proportional,
   so it never overshoots.
3. **Fire** only when all hold: the gun is loaded, the reaction time since first sighting has
   passed, the turret is within tolerance of the aim, a **bullet-wide line** to the target is clear
   (`clearShot`: the centre line and two lines offset by the bullet radius, so shots do not clip a
   corner the thin line of sight missed), and the engine's `traceShot`, which follows the would-be
   bullet through its bounces, does **not** meet an ally or the shooter first. Friendly fire is on
   in the engine; this is how the rule enemies avoid it.
4. **Move**, in priority order:
   - **dodge** a bullet on course to hit (`src/ai/danger.ts`: straight path, within 40 ticks, not
     stopped by a wall), sideways and away from its line, if the tier notices it: each bullet is
     judged once, with the tier's dodge chance;
   - **get clear of mines** within 84 units (blast radius + margin), every mine counts, the bot's
     own included; the direction turns by 45° steps until it finds open floor (`escapeDirection`);
   - **engage** a visible opponent: close in along the path if too far or the line of fire is not
     clear, back off if too close and there is room, otherwise hold (rover) or strafe, switching
     sides every 40–100 ticks or at a wall;
   - **chase** the remembered position along the path;
   - **patrol** to random waypoints at least 6 tiles away.
     Paths come from a breadth-first distance field over the tiles a tank can enter
     (`src/ai/navigation.ts`), rebuilt when the goal tile changes or every 60 ticks (crates can be
     blown away). A bot that has barely moved for 30 ticks drops its waypoint and flips its strafe.
5. **Mine** (warden only): an opponent visible within 150 units, a mine in hand, no other mine
   within 60, no ally within the blast radius + 24, and open floor behind (away from the opponent)
   to escape.

Each bot draws from its **own** seeded `Rng`, never the world's, so bots do not perturb the
simulation's random stream, and a match between bots is reproducible from the world seed and the
bot seeds. The ESLint determinism bans of `src/engine` also apply to `src/ai`: no `Math.random`,
no clock, no `Math.sin/cos/atan2`, no `**`.

## Modules

| Module                 | Logic                                                                                                                                                                                                                                                                            |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/ai/perception.ts` | `canSee` (thin line of sight), `clearShot` (bullet-wide line: centre ± radius + 1), `nearestVisibleEnemy`, `alliesOf`, and `TargetMemory` (last sighting with a velocity estimate from consecutive ticks, forgotten after its duration or on `forget()`).                        |
| `src/ai/navigation.ts` | `flowField`: BFS steps to a goal tile through floor tiles (4-neighbour, fixed neighbour order so ties break the same way); `steer`: unit direction to the centre of the next tile, `null` when unreachable or on the goal centre; `randomWaypoint` for patrols.                  |
| `src/ai/aim.ts`        | `turretCommand` (proportional, clamped to [-1, 1]), `angleTo`, `leadPoint` (three fixed-point iterations of the meeting point), `isSafeShot` (first tank on the trace is not an ally or the shooter), `pathPassesNear`, `findBankShot` (sampled directions, smallest turn wins). |
| `src/ai/danger.ts`     | `incomingThreat` (closest approach of each bullet's straight path within a horizon, walls in between excluded, soonest wins), `dodgeDirection`, `isOpen`, `escapeDirection`, `mineAvoidance` (push growing toward the mine; a mine right underneath pushes along X).             |
| `src/ai/bots.ts`       | `RULE_BRAINS`, `BRAINS`, `PROFILES`, the `RuleBot` decision loop above, the `random` baseline, `createBot(brain, seed)` (one stateful controller per tank and per match) and `brainForKind`.                                                                                     |

## Tests that prove the tiers make sense

`tests/ai/bots.test.ts` plays real matches on a point-symmetric arena (16 × 10 tiles, each side the
mirror image of the other through the centre), 3,600-tick limit:

- **stronger beats weaker**, playing both sides, 8 seeds each: rover over sentry, lancer over rover
  and warden over sentry in at least 75% of the matches; warden over lancer in more than half;
- **a tank that does nothing never wins** against any tier (6 seeds each);
- **no side has an edge**: warden vs warden and lancer vs lancer, 16 seeds, the share of decisive
  matches won by either side stays within 1/3–2/3;
- **reproducible**: the same seeds give the same final state hash.

Focused tests check each rule: reaction time, holding fire while reloading, **holding fire when an
ally is first on the trace**, no shot through a clipped corner, leading a moving target, the bank
shot at a remembered position, chasing and forgetting, strafing, dodging, mine escape, and each
condition of the mine rule.

## Limits

- Bots dodge only straight paths; a bullet coming back off a wall surprises them.
- Paths ignore other tanks; two bots can block each other in a one-tile corridor until the stuck
  check gives up the waypoint.
- Bank shots are searched with 120 sampled directions: a narrow opening can be missed.
- The tiers were tuned by hand on a few arenas, not optimised; the evaluation (M4) measures them.
