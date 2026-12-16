// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

import { DT } from '../../src/engine/specs.ts';
import { Input, KEY_COMMANDS } from '../../src/game/input.ts';
import { IDENTITY_VIEW } from '../../src/game/view.ts';
import { makeWorld, place } from '../engine/fixtures.ts';

/**
 * The human's tank on an open arena, turret facing right.
 *
 * @returns The tank.
 */
function playerTank(): ReturnType<typeof place> {
  return place(makeWorld(), 0, 100, 100, 0);
}

describe('commands', () => {
  it('queues one command per key press, ignoring auto-repeat and unbound keys', () => {
    const input = new Input();
    input.keyDown('ArrowUp', false);
    input.keyDown('ArrowUp', true);
    input.keyDown('KeyX', false);
    input.keyDown('Enter', false);
    input.keyDown('KeyP', false);
    expect(input.takeCommands()).toEqual(['up', 'confirm', 'pause']);
    expect(input.takeCommands()).toEqual([]);
  });

  it('maps WASD and the arrows alike, and keeps Space for mines', () => {
    expect(KEY_COMMANDS['KeyW']).toBe(KEY_COMMANDS['ArrowUp']);
    expect(KEY_COMMANDS['KeyD']).toBe('right');
    expect(KEY_COMMANDS['Space']).toBeUndefined();
    expect(KEY_COMMANDS['KeyM']).toBe('mute');
  });

  it('turns a click into a confirm, once per press', () => {
    const input = new Input();
    input.mouseButton(true);
    input.mouseButton(true);
    input.mouseButton(false);
    expect(input.takeCommands()).toEqual(['confirm']);
  });
});

describe('playerAction', () => {
  it('drives in world directions from held keys', () => {
    const input = new Input();
    const tank = playerTank();
    expect(input.playerAction(tank, IDENTITY_VIEW)).toEqual({
      moveX: 0,
      moveY: 0,
      turret: 0,
      fire: false,
      mine: false,
    });
    input.keyDown('KeyD', false);
    input.keyDown('ArrowUp', false);
    expect(input.playerAction(tank, IDENTITY_VIEW)).toMatchObject({ moveX: 1, moveY: -1 });
    input.keyUp('KeyD');
    input.keyDown('KeyA', false);
    input.keyDown('ArrowDown', false);
    expect(input.playerAction(tank, IDENTITY_VIEW)).toMatchObject({ moveX: -1, moveY: 0 });
  });

  it('turns the turret toward the mouse without overshooting', () => {
    const input = new Input();
    const tank = playerTank();
    input.mouseMove(100, 300);
    expect(input.playerAction(tank, IDENTITY_VIEW).turret).toBe(1);
    // Almost straight ahead: a fraction of a full-speed turn.
    const small = tank.spec.turretSpeed * DT * 0.5;
    input.mouseMove(100 + 1000, 100 + 1000 * small);
    const turret = input.playerAction(tank, IDENTITY_VIEW).turret;
    expect(turret).toBeGreaterThan(0.45);
    expect(turret).toBeLessThan(0.55);
  });

  it('fires while the button is held and drops one mine per Space press', () => {
    const input = new Input();
    const tank = playerTank();
    input.mouseButton(true);
    input.keyDown('Space', false);
    input.keyDown('Space', true);
    expect(input.playerAction(tank, IDENTITY_VIEW)).toMatchObject({ fire: true, mine: true });
    expect(input.playerAction(tank, IDENTITY_VIEW)).toMatchObject({ fire: true, mine: false });
    input.keyDown('Space', false);
    input.clearPending();
    expect(input.playerAction(tank, IDENTITY_VIEW).mine).toBe(false);
  });

  it('lets go of everything when the page loses focus', () => {
    const input = new Input();
    const tank = playerTank();
    input.keyDown('KeyD', false);
    input.keyDown('Space', false);
    input.mouseButton(true);
    input.release();
    expect(input.playerAction(tank, IDENTITY_VIEW)).toMatchObject({
      moveX: 0,
      fire: false,
      mine: false,
    });
  });
});

describe('attach', () => {
  /**
   * A canvas whose CSS box is half its pixel size, placed at (10, 20).
   *
   * @returns The canvas.
   */
  function scaledCanvas(): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 640;
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 10,
      top: 20,
      width: 480,
      height: 320,
    } as DOMRect);
    return canvas;
  }

  it('listens to keys, focus and the mouse, and stops when detached', () => {
    const input = new Input();
    const canvas = scaledCanvas();
    const detach = input.attach(window, canvas);
    const tank = playerTank();

    const arrow = new KeyboardEvent('keydown', { code: 'ArrowRight', cancelable: true });
    window.dispatchEvent(arrow);
    expect(arrow.defaultPrevented).toBe(true);
    const letter = new KeyboardEvent('keydown', { code: 'KeyP', cancelable: true });
    window.dispatchEvent(letter);
    expect(letter.defaultPrevented).toBe(false);
    expect(input.takeCommands()).toEqual(['right', 'pause']);
    expect(input.playerAction(tank, IDENTITY_VIEW).moveX).toBe(1);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowRight' }));
    expect(input.playerAction(tank, IDENTITY_VIEW).moveX).toBe(0);

    // CSS (60, 20) on a half-size canvas at (10, 20) is canvas pixel (100, 0): straight up.
    canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: 60, clientY: 20 }));
    expect(input.playerAction(tank, IDENTITY_VIEW).turret).toBe(-1);

    canvas.dispatchEvent(new MouseEvent('mousedown', { button: 2 }));
    expect(input.playerAction(tank, IDENTITY_VIEW).fire).toBe(false);
    canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
    expect(input.playerAction(tank, IDENTITY_VIEW).fire).toBe(true);
    window.dispatchEvent(new MouseEvent('mouseup', { button: 2 }));
    expect(input.playerAction(tank, IDENTITY_VIEW).fire).toBe(true);
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0 }));
    expect(input.playerAction(tank, IDENTITY_VIEW).fire).toBe(false);

    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyS' }));
    window.dispatchEvent(new Event('blur'));
    expect(input.playerAction(tank, IDENTITY_VIEW).moveY).toBe(0);

    const menu = new MouseEvent('contextmenu', { cancelable: true });
    canvas.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);

    detach();
    input.takeCommands();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter' }));
    expect(input.takeCommands()).toEqual([]);
  });

  it('copes with a canvas that has no layout box yet', () => {
    const input = new Input();
    const canvas = document.createElement('canvas');
    input.attach(window, canvas);
    canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: 100, clientY: 400 }));
    expect(input.playerAction(playerTank(), IDENTITY_VIEW).turret).toBe(1);
  });
});
