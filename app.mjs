import { actions, draw, evaluate, legal, pool, rng, step } from "./engine.mjs";

const $ = id => document.getElementById(id);
const n = 1500;
const preferred = "2025_18_BAL_PIT-20";
const hints = { pass: "Includes sacks and scrambles", run: "Keep it on the ground", spike: "Spend a down to stop the clock", timeout: "Spend a timeout, keep the down" };
const endings = { range: "Scoring position reached", touchdown: "Touchdown", expired: "Clock expired", possession: "Possession lost" };
let dataset, card, state, ledger = [];
const clock = sec => Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
const pct = ratio => (ratio * 100).toFixed(1) + "%";
const tempo = () => Number($("tempo").value);
const model = () => ({ ...dataset.model, useContext: $("context").checked });
const row = (tag, value) => Object.assign(document.createElement(tag), { textContent: value });
const attach = (target, nodes) => $(target).replaceChildren(...nodes);
const spot = position => position === 50 ? "Midfield" : position === 100 ? "End zone" :
  position > 50 ? card.defense + " " + (100 - position) : card.offense + " " + position;
const success = r => r.touchdown + r.range;

function selectCard() {
  card = dataset.scenarios.find(item => item.id === $("scenario").value) || dataset.scenarios[0];
  $("historical").open = false;
  $("game").textContent = card.offense + " at " + card.defense + " · Week " + card.week + " · " + card.date;
  $("actual").textContent = "Recorded result · " + card.actual;
  attach("history", card.history.map(p => row("li", p.clock + " · " + p.action +
    (["pass", "run"].includes(p.action) ? " · " + p.yards + " yd" : ""))));
  reset();
}
function reset() {
  state = { ...card.start };
  ledger = [];
  render();
}
function act(action) {
  const random = rng(87431 + ledger.length * 9829);
  const play = ["pass", "run"].includes(action) ? draw(pool(model(), action, state), random()) : null;
  const result = step(state, action, play, tempo());
  ledger.push({ previous: state, action, result });
  state = result.next;
  render();
  ($("actions").querySelector("button:not(:disabled)") || $("undo")).focus();
}
function render() {
  const names = [[card.offense + " " + card.score[0], "OFFENSE"], [clock(state.seconds), "4TH QUARTER"],
                 [card.defense + " " + card.score[1], "DEFENSE"]];
  attach("scoreboard", names.map(([label, sub], i) => {
    const cell = row("div", label);
    cell.className = i === 1 ? "time" : "team";
    cell.append(row("small", sub));
    return cell;
  }));
  $("ball").style.setProperty("--spot", state.position + "%");
  $("spot").textContent = "Ball · " + spot(state.position);
  $("stateTitle").textContent = endings[state.end] || ["", "1st", "2nd", "3rd", "4th"][state.down] + " & " + state.toGo;
  $("stateDescription").textContent = state.end ? "Reset or undo to try a different call." :
     "Clock " + (state.running ? "running" : "stopped") + " · " + state.timeouts + (state.timeouts === 1 ? " timeout" : " timeouts") +
     (state.running ? "" : " · Spike and timeout are available when the clock is running.");
  attach("actions", Object.entries(actions).map(([action, label]) => {
    const button = row("button", label);
    button.append(row("small", hints[action]));
    button.disabled = !legal(state, action);
    button.onclick = () => act(action);
    return button;
  }));
  $("undo").disabled = ledger.length === 0;
  attach("ledger", ledger.length ? ledger.map(({ previous, action, result }) => {
    const text = clock(previous.seconds) + " → " + clock(result.next.seconds) + " · " + actions[action] +
      (Number.isFinite(result.yards) && action !== "spike" ? " (" + result.yards + " yd)" : "") +
      ". " + result.detail +
      (result.duration ? " " + (result.setup || 0) + " s to snap, " + result.duration + " s modeled live." : "");
    return row("li", text);
  }) : [row("li", "Make a call to start the clock ledger.")]);
  renderForecast();
}
function renderForecast() {
  $("tempoValue").value = tempo() + " s";
  if (state.end) {
    attach("forecast", [row("p", "This drive is complete.")]);
    $("sensitivity").textContent = "";
    attach("tempoAudit", []);
    return;
  }
  const groups = model();
  const result = evaluate(state, groups, tempo(), n);
  const ranked = Object.entries(result).sort((a, b) => success(b[1]) - success(a[1]));
  attach("forecast", ranked.map(([action, counts]) => {
    const box = row("div", "");
    box.className = "option";
    const rate = success(counts) / n;
    const bar = row("div", "");
    bar.className = "bar";
    bar.ariaHidden = "true";
    const fill = row("i", "");
    fill.style.width = pct(rate);
    bar.append(fill);
    const label = row("span", actions[action]);
    label.title = success(counts) + " of " + n + " simulated drives reached the target or scored";
    box.append(label, row("strong", pct(rate)), bar);
    return box;
  }));
  const tempos = [...new Set([9, tempo(), 23])].sort((a, b) => a - b);
  const evaluated = tempos.map(seconds => [seconds, seconds === tempo() ? result : evaluate(state, groups, seconds, n)]);
  const leaders = new Set(evaluated.map(([, results]) =>
    Object.keys(results).reduce((best, call) => success(results[call]) > success(results[best]) ? call : best)));
  $("sensitivity").textContent = n.toLocaleString() + " simulations per call and pace. " +
    (leaders.size === 1 ? "The same call leads at every pace shown." : "The leading call changes with hurry-up pace.");
  const header = row("tr", "");
  header.append(row("th", "Call"), ...tempos.map(seconds => row("th", seconds + " s")));
  for (const cell of header.cells) cell.scope = "col";
  const head = row("thead", "");
  head.append(header);
  const body = row("tbody", "");
  for (const [action] of ranked) {
    const item = row("tr", "");
    const label = row("th", actions[action]);
    label.scope = "row";
    item.append(label, ...evaluated.map(([, results]) => row("td", pct(success(results[action]) / n))));
    body.append(item);
  }
  attach("tempoAudit", [head, body]);
}
function audit() {
  const b = dataset.benchmark;
  const entries = [["2024 training", b.trainPlays + " plays"], ["2025 holdout", b.testPlays + " plays"],
    ["Action only · Brier", b.brier.action.toFixed(4)], ["With context · Brier", b.brier.context.toFixed(4)]];
  attach("benchmark", entries.map(([key, value]) => {
    const item = row("div", "");
    item.append(row("dt", key), row("dd", value));
    return item;
  }));
  $("verdict").textContent = "The action-only model scored slightly better on this holdout and is the default. Training covers " +
      b.trainGames + " games. The holdout covers " + b.testGames + " games. The context model used a specific group for " +
      b.specific + " of " + b.testPlays + " plays. This benchmark measures one-play probabilities.";
}
try {
  const response = await fetch("./data.json");
  if (!response.ok) throw new Error("NFL data unavailable");
  dataset = await response.json();
  attach("scenario", dataset.scenarios.map(item => {
    const option = row("option", item.offense + " vs " + item.defense + " · Week " + item.week + " · " + clock(item.start.seconds));
    option.value = item.id;
    return option;
  }));
  $("scenario").value = preferred;
  $("scenario").onchange = selectCard;
  $("restart").onclick = reset;
  $("tempo").oninput = renderForecast;
  $("context").onchange = renderForecast;
  $("undo").onclick = () => {
    const previous = ledger.pop().previous;
    state = previous;
    render();
    if ($("undo").disabled) $("actions").querySelector("button:not(:disabled)")?.focus();
  };
  audit();
  selectCard();
} catch (error) {
  $("loadError").hidden = false;
  $("loadError").textContent = "Drive data could not load. Reload to try again.";
  console.error(error);
}
