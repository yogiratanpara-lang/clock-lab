export const offsets = [-4, 0, 4];
export const actions = { pass: "Call a pass", run: "Call a run", spike: "Spike the ball", timeout: "Take timeout" };
export const goal = 65;

export function legal(state, action) {
  if (state.end) return false;
  if (action === "timeout") return state.running && state.timeouts > 0;
  if (action === "spike") return state.running && state.down < 4 && state.seconds > 3;
  return action === "pass" || action === "run";
}

export function step(state, action, outcome, tempo = 15) {
  if (!legal(state, action)) throw new Error("Action unavailable in this game state");
  const next = { ...state };
  if (action === "timeout") {
    next.timeouts--;
    next.running = false;
    return { next, elapsed: 0, detail: "Timeout stops the clock. Down and field position stay the same." };
  }
  const setup = state.running ? action === "spike" ? 3 : tempo : 0;
  if (setup >= state.seconds) {
    next.seconds = 0;
    next.end = "expired";
    return { next, elapsed: state.seconds, detail: "Clock expired before the snap." };
  }
  const [yards, type] = action === "spike" ? [0, "incomplete"] : outcome;
  const duration = action === "spike" ? 1 : type === "incomplete" ? 4 : type === "sack" ? 7 : 6;
  next.seconds = Math.max(0, state.seconds - setup - duration);
  next.position = Math.min(100, Math.max(0, state.position + yards));
  next.running = !["incomplete", "boundary"].includes(type);
  if (type === "turnover" || next.position === 0) next.end = "possession";
  else if (next.position === 100) next.end = "touchdown";
  else if (next.seconds === 0) next.end = "expired";
  else if (yards >= state.toGo) {
    next.down = 1;
    next.toGo = Math.min(10, 100 - next.position);
  } else if (state.down === 4) next.end = "possession";
  else {
    next.down++;
    next.toGo = Math.min(100 - next.position, state.toGo - yards);
  }
  if (!next.end && next.position >= goal && (!next.running || next.timeouts > 0)) next.end = "range";
  const detail = action === "spike" ? "Legal spike. Stops the clock and costs a down." :
    type === "boundary" ? "Out of bounds. Clock stops." :
    type === "incomplete" ? "Incomplete. Clock stops." :
    type === "turnover" ? "Turnover. Drive ends." :
    type === "sack" ? "Sack. Clock keeps running." : "Down in bounds. Clock keeps running.";
  return { next, elapsed: state.seconds - next.seconds, detail, setup, duration, yards };
}

export function bucket(action, state) {
  return [action, state.down >= 3 ? "late" : "early", state.toGo <= 4 ? "short" : state.toGo <= 9 ? "mid" : "long"].join("/");
}
export function pool(model, action, state) {
  const key = bucket(action, state);
  const group = model.useContext ? model[key] : null;
  return group?.n >= 25 ? group : model[action];
}
export function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
}
export function draw(group, unit) {
  const at = Math.min(group.n - 1, Math.floor(unit * group.n));
  let cumulative = 0;
  for (const [yards, kind, n] of group.rows) {
    cumulative += n;
    if (at < cumulative) return [yards, kind];
  }
  throw new Error("Outcome distribution totals do not match");
}
export function policy(state, tempo) {
  if (state.running && state.timeouts && (state.position >= goal || state.seconds <= tempo + 8)) return "timeout";
  if (state.running && state.seconds <= tempo + 7 && legal(state, "spike")) return "spike";
  return "pass";
}
export function simulate(state, first, model, tempo, randoms) {
  let current = { ...state };
  for (let i = 0; i < randoms.length && !current.end; i++) {
    const action = i === 0 ? first : policy(current, tempo);
    const outcome = ["run", "pass"].includes(action) ? draw(pool(model, action, current), randoms[i]) : null;
    current = step(current, action, outcome, tempo).next;
  }
  return current.end || "expired";
}
export function evaluate(state, model, tempo, n = 1500, seed = 91521) {
  const available = Object.keys(actions).filter(action => legal(state, action));
  const results = Object.fromEntries(available.map(action => [action, { range: 0, touchdown: 0, expired: 0, possession: 0 }]));
  const random = rng(seed);
  for (let i = 0; i < n; i++) {
    const sequence = Array.from({ length: 32 }, random);
    for (const action of available) results[action][simulate(state, action, model, tempo, sequence)]++;
  }
  return results;
}
