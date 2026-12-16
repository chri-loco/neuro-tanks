import { describe, expect, it } from 'vitest';

import { envelope, noiseSamples, SILENCE, Synth } from '../../src/game/synth.ts';
import { FakeAudio, FakeFilter, FakeGain, FakeNode, FakeParam } from './fake-audio.ts';

describe('envelope', () => {
  it('rises from silence to the peak, then decays to silence at the end', () => {
    const param = new FakeParam();
    envelope(param, 1, 0.5, 0.3, 0.01);
    expect(param.calls).toEqual([
      ['set', SILENCE, 1],
      ['linear', 0.3, 1.01],
      ['exp', SILENCE, 1.5],
    ]);
  });

  it('keeps the attack within half the note and the peak above zero', () => {
    const param = new FakeParam();
    envelope(param, 0, 0.1, 0, 1);
    expect(param.calls[1]).toEqual(['linear', SILENCE, 0.05]);
  });
});

describe('noiseSamples', () => {
  it('is the same sequence every time, within [-1, 1)', () => {
    const a = noiseSamples(1000);
    expect([...a]).toEqual([...noiseSamples(1000)]);
    expect(Math.min(...a)).toBeGreaterThanOrEqual(-1);
    expect(Math.max(...a)).toBeLessThan(1);
    expect(new Set(a).size).toBeGreaterThan(990);
  });
});

describe('Synth', () => {
  it('plays a square tone straight into its volume, by default', () => {
    const ctx = new FakeAudio();
    ctx.currentTime = 3;
    const synth = new Synth(ctx);
    const out = new FakeNode('bus');
    expect(synth.now).toBe(3);
    synth.tone({ at: 2, freq: 440, duration: 0.5, gain: 0.2 }, out);
    const [osc, volume] = ctx.nodes;
    expect(osc?.kind).toBe('oscillator');
    const oscillator = ctx.oscillators()[0];
    expect(oscillator?.type).toBe('square');
    expect(oscillator?.frequency.calls).toEqual([['set', 440, 2]]);
    expect([oscillator?.started, oscillator?.stopped]).toEqual([2, 2.52]);
    expect(osc?.outputs).toEqual([volume]);
    expect(volume?.outputs).toEqual([out]);
    expect((volume as FakeGain).gain.calls[1]).toEqual(['linear', 0.2, 2.005]);
  });

  it('glides, changes waveform and goes through a low-pass filter when asked', () => {
    const ctx = new FakeAudio();
    const synth = new Synth(ctx);
    const out = new FakeNode('bus');
    synth.tone(
      { at: 0, freq: 400, to: 100, duration: 1, gain: 0.5, wave: 'sine', attack: 0.1, cutoff: 900 },
      out,
    );
    const [osc, volume, filter] = ctx.nodes;
    const oscillator = ctx.oscillators()[0];
    expect(oscillator?.type).toBe('sine');
    expect(oscillator?.frequency.calls).toEqual([
      ['set', 400, 0],
      ['exp', 100, 1],
    ]);
    expect(filter).toBeInstanceOf(FakeFilter);
    expect((filter as FakeFilter).frequency.calls).toEqual([['set', 900, 0]]);
    expect(osc?.outputs).toEqual([filter]);
    expect(filter?.outputs).toEqual([volume]);
  });

  it('plays filtered noise from one shared buffer', () => {
    const ctx = new FakeAudio();
    const synth = new Synth(ctx);
    const out = new FakeNode('bus');
    synth.noise({ at: 1, duration: 0.2, gain: 0.4, freq: 2000 }, out);
    synth.noise(
      { at: 2, duration: 0.3, gain: 0.4, filter: 'highpass', freq: 3000, to: 200, attack: 0.05 },
      out,
    );
    expect(ctx.buffers).toHaveLength(1);
    expect(ctx.buffers[0]?.data).toEqual(noiseSamples(ctx.sampleRate));
    const [first, second] = ctx.sources();
    expect(first?.buffer).toBe(ctx.buffers[0]);
    expect(second?.buffer).toBe(ctx.buffers[0]);
    expect([first?.started, first?.stopped]).toEqual([1, 1.22]);
    const filters = ctx.nodes.filter((n): n is FakeFilter => n instanceof FakeFilter);
    expect(filters.map((f) => f.type)).toEqual(['lowpass', 'highpass']);
    expect(filters[1]?.frequency.calls).toEqual([
      ['set', 3000, 2],
      ['exp', 200, 2.3],
    ]);
    const volume = first?.outputs[0]?.constructor === FakeFilter ? filters[0]?.outputs[0] : null;
    expect(volume).toBeInstanceOf(FakeGain);
    expect((volume as FakeGain).outputs).toEqual([out]);
  });
});
