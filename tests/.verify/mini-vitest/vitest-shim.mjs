// 検証用の最小 Vitest 互換（npm install ができない環境で、tests/ の *.test.ts を Node 24 の型除去で流すためのもの）。
// tests/ が使う API（describe / it / expect の一部 / beforeEach / afterEach / vi の偽タイマー）だけを実装している。
// 本物の Vitest の代わりではない。依存を入れられる環境では `npm test` を使うこと。
import { isDeepStrictEqual, inspect } from 'node:util';

const root = { name: '', tests: [], children: [], before: [], after: [], skip: false };
let current = root;
export const __root = root;

export function describe(name, fn) {
  const node = { name, tests: [], children: [], before: [], after: [], skip: false, parent: current };
  current.children.push(node);
  const prev = current;
  current = node;
  try {
    fn();
  } finally {
    current = prev;
  }
}
describe.skipIf = (cond) => (name, fn) => {
  describe(name, fn);
  if (cond) current.children[current.children.length - 1].skip = true;
};
describe.skip = (name, fn) => describe.skipIf(true)(name, fn);

export function it(name, fn) {
  current.tests.push({ name, fn });
}
it.skip = (name) => current.tests.push({ name, fn: null });
export const test = it;
export function beforeEach(fn) {
  current.before.push(fn);
}
export function afterEach(fn) {
  current.after.push(fn);
}

// ---------------------------------------------------------------------------
// expect
// ---------------------------------------------------------------------------

class AssertionError extends Error {}

function fmt(v) {
  return inspect(v, { depth: 6, breakLength: 120 });
}

function objMatch(actual, expected) {
  if (expected === null || typeof expected !== 'object') return isDeepStrictEqual(actual, expected);
  if (Array.isArray(expected)) {
    return Array.isArray(actual) && actual.length === expected.length && expected.every((e, i) => objMatch(actual[i], e));
  }
  if (actual === null || typeof actual !== 'object') return false;
  return Object.keys(expected).every((k) => objMatch(actual[k], expected[k]));
}

// toEqual は undefined のプロパティを無視する（Vitest と同じ）
function stripUndef(v) {
  if (Array.isArray(v)) return v.map(stripUndef);
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
    const o = {};
    for (const [k, x] of Object.entries(v)) if (x !== undefined) o[k] = stripUndef(x);
    return o;
  }
  return v;
}

const matchers = {
  toBe: (a, e) => [Object.is(a, e), `expected ${fmt(a)} to be ${fmt(e)}`],
  toEqual: (a, e) => [isDeepStrictEqual(stripUndef(a), stripUndef(e)), `expected ${fmt(a)} to equal ${fmt(e)}`],
  toStrictEqual: (a, e) => [isDeepStrictEqual(a, e), `expected ${fmt(a)} to strictly equal ${fmt(e)}`],
  toMatchObject: (a, e) => [objMatch(a, e), `expected ${fmt(a)} to match object ${fmt(e)}`],
  toContain: (a, e) => [
    typeof a === 'string' ? a.includes(e) : Array.isArray(a) || a instanceof Set ? [...a].some((x) => Object.is(x, e)) : false,
    `expected ${fmt(a)} to contain ${fmt(e)}`,
  ],
  toContainEqual: (a, e) => [[...a].some((x) => isDeepStrictEqual(x, e)), `expected ${fmt(a)} to contain equal ${fmt(e)}`],
  toHaveLength: (a, n) => [a != null && a.length === n, `expected length ${a?.length} to be ${n}: ${fmt(a)}`],
  toBeNull: (a) => [a === null, `expected ${fmt(a)} to be null`],
  toBeUndefined: (a) => [a === undefined, `expected ${fmt(a)} to be undefined`],
  toBeDefined: (a) => [a !== undefined, `expected value to be defined`],
  toBeTruthy: (a) => [!!a, `expected ${fmt(a)} to be truthy`],
  toBeFalsy: (a) => [!a, `expected ${fmt(a)} to be falsy`],
  toBeGreaterThan: (a, n) => [a > n, `expected ${fmt(a)} > ${n}`],
  toBeGreaterThanOrEqual: (a, n) => [a >= n, `expected ${fmt(a)} >= ${n}`],
  toBeLessThan: (a, n) => [a < n, `expected ${fmt(a)} < ${n}`],
  toBeLessThanOrEqual: (a, n) => [a <= n, `expected ${fmt(a)} <= ${n}`],
  toBeInstanceOf: (a, C) => [a instanceof C, `expected ${fmt(a)} to be instance of ${C?.name}`],
  toMatch: (a, re) => [
    typeof a === 'string' && (re instanceof RegExp ? re.test(a) : a.includes(re)),
    `expected ${fmt(typeof a === 'string' ? a.slice(0, 400) : a)} to match ${re}`,
  ],
  toHaveProperty: (a, k) => [a != null && k in Object(a), `expected ${fmt(a)} to have property ${k}`],
};

export function expect(actual, message) {
  const build = (negate) => {
    const api = {};
    for (const [name, fn] of Object.entries(matchers)) {
      api[name] = (...args) => {
        const [pass, msg] = fn(actual, ...args);
        if (pass === negate) throw new AssertionError(`${message ? message + ': ' : ''}${negate ? 'NOT ' : ''}${msg}`);
      };
    }
    return api;
  };
  const api = build(false);
  api.not = build(true);
  return api;
}

// ---------------------------------------------------------------------------
// vi（偽タイマーは setTimeout / clearTimeout / setInterval / clearInterval だけ）
// ---------------------------------------------------------------------------

const real = {
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
  setInterval: globalThis.setInterval,
  clearInterval: globalThis.clearInterval,
};
let fake = null;

function installFake(toFake) {
  fake = { now: 0, seq: 0, timers: new Map() };
  const add = (fn, ms, args, interval) => {
    const id = ++fake.seq;
    fake.timers.set(id, { at: fake.now + Math.max(0, ms | 0), fn, args, interval: interval ? Math.max(1, ms | 0) : 0 });
    return { id, ref() { return this; }, unref() { return this; }, hasRef: () => true, [Symbol.toPrimitive]: () => id };
  };
  const del = (h) => fake && fake.timers.delete(typeof h === 'object' && h ? h.id : h);
  const all = { setTimeout: (fn, ms, ...a) => add(fn, ms, a, false), clearTimeout: del, setInterval: (fn, ms, ...a) => add(fn, ms, a, true), clearInterval: del };
  for (const k of toFake) if (all[k]) globalThis[k] = all[k];
}

function advance(ms) {
  const end = fake.now + ms;
  for (;;) {
    let next = null;
    for (const [id, t] of fake.timers) if (t.at <= end && (!next || t.at < next[1].at || (t.at === next[1].at && id < next[0]))) next = [id, t];
    if (!next) break;
    const [id, t] = next;
    fake.now = t.at;
    if (t.interval) t.at += t.interval;
    else fake.timers.delete(id);
    t.fn(...t.args);
  }
  fake.now = end;
}

export const vi = {
  useFakeTimers(opts = {}) {
    if (fake) vi.useRealTimers();
    installFake(opts.toFake ?? ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval']);
    return vi;
  },
  useRealTimers() {
    Object.assign(globalThis, real);
    fake = null;
    return vi;
  },
  advanceTimersByTime(ms) {
    if (!fake) throw new Error('fake timers are not installed');
    advance(ms);
    return vi;
  },
  async advanceTimersByTimeAsync(ms) {
    if (!fake) throw new Error('fake timers are not installed');
    const end = fake.now + ms;
    for (;;) {
      await new Promise((r) => setImmediate(r));
      let nextAt = null;
      for (const t of fake.timers.values()) if (t.at <= end && (nextAt === null || t.at < nextAt)) nextAt = t.at;
      if (nextAt === null) break;
      advance(nextAt - fake.now);
    }
    fake.now = end;
    await new Promise((r) => setImmediate(r));
    return vi;
  },
  getTimerCount: () => (fake ? fake.timers.size : 0),
  fn(impl = () => undefined) {
    const f = (...a) => {
      f.mock.calls.push(a);
      return impl(...a);
    };
    f.mock = { calls: [] };
    return f;
  },
};
