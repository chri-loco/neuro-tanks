/** A recording stand-in for CanvasRenderingContext2D (jsdom has no canvas). Not a test file. */

/** One recorded method call or property assignment. */
export interface Call {
  /** Method name, or `set:<property>` for assignments. */
  readonly name: string;
  /** Arguments (the assigned value for assignments). */
  readonly args: readonly unknown[];
}

/** The fake context and what was done to it. */
export interface Recording {
  /** The context to hand to drawing code. */
  readonly ctx: CanvasRenderingContext2D;
  /** Every call and assignment, in order. */
  readonly calls: Call[];
  /** Strings drawn with `fillText`. */
  texts(): string[];
  /** Number of calls of a method. */
  count(name: string): number;
  /** Values assigned to a property, in order. */
  values(property: string): unknown[];
}

/**
 * A fresh recording context: any method can be called, any property assigned.
 *
 * @returns The recording.
 */
export function fakeContext(): Recording {
  const calls: Call[] = [];
  const state: Record<string | symbol, unknown> = {};
  const ctx = new Proxy(state, {
    get(target, property) {
      if (property in target) {
        return target[property];
      }
      if (typeof property !== 'string') {
        return undefined;
      }
      return (...args: unknown[]) => {
        calls.push({ name: property, args });
      };
    },
    set(target, property, value: unknown) {
      target[property] = value;
      calls.push({ name: `set:${String(property)}`, args: [value] });
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return {
    ctx,
    calls,
    texts: () => calls.filter((c) => c.name === 'fillText').map((c) => String(c.args[0])),
    count: (name) => calls.filter((c) => c.name === name).length,
    values: (property) => calls.filter((c) => c.name === `set:${property}`).map((c) => c.args[0]),
  };
}
