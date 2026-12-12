// All phase and delay values in us, time in s, rate in ppm = us/s.
const OffsetLab = (() => {
  const DT = 0.5,
    N = 480,
    APPLY = 0.01;
  const strategies = ["P", "PI", "GatePI", "CalPI"];
  const base = {
    drift: 12,
    delta: 40,
    loss: 0.02,
    jitter: 1,
    queue: 0,
    outage: false,
    reverse: false,
    calibration: 0,
    initial: 80,
  };
  const scenarios = {
    symmetric: { ...base, delta: 0 },
    asymmetric: { ...base },
    calibrated: { ...base, calibration: 40 },
    holdover: { ...base, delta: 0, loss: 0.1, outage: true },
    congestion: { ...base, delta: 0, queue: 0.14, loss: 0.05 },
    combined: {
      ...base,
      queue: 0.14,
      loss: 0.1,
      outage: true,
      calibration: 40,
    },
    reroute: { ...base, calibration: 40, reverse: true },
  };
  function random(seed) {
    let z = seed >>> 0;
    return () => {
      z = (z + 0x6d2b79f5) >>> 0;
      let t = Math.imul(z ^ (z >>> 15), 1 | z);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function trace(c, seed) {
    const rand = random(seed);
    return Array.from({ length: N }, (_, i) => {
      const t = i * DT,
        change = c.reverse && t >= 100;
      const d = (change ? -1 : 1) * c.delta;
      const f = 200 + d / 2 + c.jitter * (2 * rand() - 1);
      const b = 200 - d / 2 + c.jitter * (2 * rand() - 1);
      const extra = rand() < c.queue,
        size = 40 + rand() * 140;
      // One-step Sync, Delay_Req and Delay_Resp must all arrive.
      const mask = [1, 2, 4].reduce(
        (v, bit) => v + (rand() < c.loss ? bit : 0),
        0,
      );
      return {
        t,
        f: f + (extra ? size : 0),
        b,
        mask: c.outage && t >= 80 && t < 100 ? 7 : mask,
        drift: c.drift + (c.outage && t >= 80 ? 6 : 0),
      };
    });
  }
  function measure(t1, t2, t3, t4) {
    const a = t2 - t1,
      b = t4 - t3;
    return { raw: (a - b) / 2, rtt: a + b };
  }
  function controller(method, calibration) {
    // No simulation truth, path delays, oscillator values or loss schedule.
    const gated = method === "GatePI" || method === "CalPI";
    let integral = 0,
      trim = 0,
      history = [];
    return (obs) => {
      if (!obs) return { trim, used: false, error: null };
      const error = obs.raw - (method === "CalPI" ? calibration / 2 : 0);
      const floor = Math.min(...history, obs.rtt);
      history.push(obs.rtt);
      if (history.length > 32) history.shift();
      if (gated && obs.rtt > floor + 20) return { trim, used: false, error };
      const next = method === "P" ? 0 : integral + 0.055 * DT * error;
      const u = 0.45 * error + next;
      if (Math.abs(u) <= 100 || u * error < 0) integral = next;
      trim = -Math.max(-100, Math.min(100, 0.45 * error + integral));
      return { trim, used: true, error };
    };
  }
  function run(c, path, method) {
    const servo = controller(method, c.calibration);
    let phase = c.initial,
      trim = 0;
    return path.map(({ t, f, b, mask, drift }) => {
      const oldRate = drift + trim;
      const t1 = t * 1e6,
        rx = t1 + f,
        tx = rx + 300;
      const t2 = rx + phase + (oldRate * f) / 1e6;
      const t3 = tx + phase + (oldRate * (f + 300)) / 1e6;
      const t4 = tx + b;
      if (t4 - t1 >= APPLY * 1e6 || Math.min(f, b) <= 0)
        throw Error("invalid delay");
      const obs = mask ? null : measure(t1, t2, t3, t4);
      const decision = servo(obs);
      const row = {
        t,
        truth: phase,
        raw: obs?.raw ?? null,
        error: decision.error,
        rtt: obs?.rtt ?? null,
        used: +decision.used,
        trim: decision.trim,
        drift,
        f,
        b,
        mask,
        t1: mask ? null : t1,
        t2: mask ? null : t2,
        t3: mask ? null : t3,
        t4: mask ? null : t4,
      };
      trim = decision.trim;
      phase += oldRate * APPLY + (drift + trim) * (DT - APPLY);
      return row;
    });
  }
  function quantile(a, q) {
    if (!a.length) return null;
    const x = a.slice().sort((a, b) => a - b),
      i = (x.length - 1) * q,
      k = Math.floor(i);
    return x[k] + (i - k) * (x[Math.min(k + 1, x.length - 1)] - x[k]);
  }
  const mean = (a) =>
    a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  function recovery(rows, start) {
    let count = 0;
    for (const r of rows) {
      if (r.t < start) continue;
      count = Math.abs(r.truth) <= 5 ? count + 1 : 0;
      if (count === 21) return r.t - 10 - start;
    }
    return null;
  }
  function metrics(c, rows) {
    const last = rows.filter((r) => r.t >= 180);
    const truth = last.map((r) => r.truth);
    const good = last.filter((r) => r.used);
    return {
      bias: mean(truth),
      p95: quantile(truth.map(Math.abs), 0.95),
      observed: mean(good.map((r) => r.error)),
      raw: mean(good.map((r) => r.raw)),
      recovery: recovery(rows, c.outage || c.reverse ? 100 : 0),
      lost: rows.filter((r) => r.mask).length,
      rejected: rows.filter((r) => !r.mask && !r.used).length,
    };
  }
  return {
    DT,
    N,
    strategies,
    base,
    scenarios,
    trace,
    measure,
    controller,
    run,
    metrics,
    quantile,
    mean,
    recovery,
  };
})();
if (typeof module !== "undefined") module.exports = OffsetLab;
