const test = require("node:test"),
  assert = require("node:assert/strict");
const m = require("../src/model");
const near = (a, b, tol = 1e-6) =>
  assert.ok(Math.abs(a - b) < tol, a + " != " + b);
const clean = { ...m.base, jitter: 0, loss: 0 };
const sim = (c, a = "PI") => m.run(c, m.trace(c, 42), a);
test("asymmetric path and offset are not separately identifiable", () => {
  const obs = (phase, f, b) =>
    m.measure(0, f + phase, f + 300 + phase, f + 300 + b);
  assert.deepEqual(obs(0, 220, 180), obs(20, 200, 200));
  near(obs(0, 220, 180).raw, 20);
});
test("PI tracks drift on symmetric path", () =>
  near(sim({ ...clean, delta: 0 }).at(-1).truth, 0));
test("reversing direction flips bias", () => {
  for (const delta of [-60, -40, 0, 10, 80])
    near(sim({ ...clean, delta }).at(-1).truth, -delta / 2);
});
test("stale calibration doubles bias", () =>
  near(
    sim({ ...clean, calibration: 40, reverse: true }, "CalPI").at(-1).truth,
    40,
  ));
test("exact independent calibration cancels static bias", () =>
  near(sim({ ...clean, calibration: 40 }, "CalPI").at(-1).truth, 0));
test("P has static error for frequency offset", () =>
  near(sim({ ...clean, delta: 0 }, "P").at(-1).truth, 12 / 0.45));
test("no observations leaves clock free running", () => {
  const r = sim({ ...clean, loss: 1 });
  near(r.at(-1).truth, 80 + 12 * 239.5);
  assert.equal(m.metrics(clean, r).observed, null);
});
test("holdover keeps last applied trim and accrues drift", () => {
  const r = sim({ ...clean, delta: 0, outage: true });
  for (const x of r.slice(160, 200)) {
    assert.equal(x.trim, r[159].trim);
    assert.equal(x.raw, null);
  }
  near(r[200].truth - r[160].truth, 120, 0.001);
});
test("queue outlier is gated without modifying control state", () => {
  const step = m.controller("GatePI", 0),
    a = step({ raw: 1, rtt: 400 }),
    b = step({ raw: 50, rtt: 500 });
  assert.equal(a.trim, b.trim);
  assert.equal(b.used, false);
});
test("common random path and reproducibility", () => {
  const a = m.trace(m.scenarios.combined, 104);
  assert.deepEqual(a, m.trace(m.scenarios.combined, 104));
  assert.notDeepEqual(a, m.trace(m.scenarios.combined, 105));
  for (const x of m.strategies) m.run(clean, a, x);
  assert.deepEqual(a, m.trace(m.scenarios.combined, 104));
});
test("recovery requires the whole 10 s dwell", () => {
  const r = Array.from({ length: 21 }, (_, i) => ({ t: i * 0.5, truth: 5 }));
  assert.equal(m.recovery(r, 0), 0);
  r[20].truth = 6;
  assert.equal(m.recovery(r, 0), null);
});
test("linear interpolated percentile", () =>
  near(m.quantile([0, 10, 20], 0.95), 19));
test("frequency bounded even at large initial offset", () =>
  assert.ok(
    sim({ ...clean, initial: 5000 }).every((r) => Math.abs(r.trim) <= 100),
  ));
