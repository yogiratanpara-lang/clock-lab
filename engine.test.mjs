import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { evaluate, legal, pool, step } from "./engine.mjs";
const start = { position: 40, seconds: 27, timeouts: 1, running: true, down: 2, toGo: 7 };
test("timeout preserves time and down", () => {
  assert.deepEqual(step(start,"timeout").next,{...start,timeouts:0,running:false});
});
test("spike consumes a down and four seconds", () => {
  assert.deepEqual(step(start,"spike").next,{...start,seconds:23,down:3,running:false});
  assert.equal(legal({...start,down:4},"spike"),false);
  assert.equal(legal({...start,running:false},"spike"),false);
});
test("range requires a way to stop the clock", () => {
  const near={...start,position:60,running:false,timeouts:0};
  assert.equal(step(near,"pass",[8,"boundary"]).next.end,"range");
  assert.equal(step(near,"pass",[8,"inbounds"]).next.end,undefined);
});
test("expiry before snap and scoring on a live down", () => {
  assert.equal(step({...start,seconds:10},"pass",[60,"boundary"],15).next.end,"expired");
  assert.equal(step({...start,running:false,seconds:2},"pass",[60,"boundary"]).next.end,"touchdown");
});
test("fourth-down failure and yardage update", () => {
  assert.equal(step({...start,down:4},"run",[6,"inbounds"]).next.end,"possession");
  assert.equal(step(start,"pass",[-4,"sack"]).next.toGo,11);
  assert.equal(step(start,"pass",[7,"boundary"]).next.down,1);
});
test("seeded comparisons are repeatable and exhaustive", () => {
  const data=JSON.parse(readFileSync(new URL("./data.json",import.meta.url)));
  const result=evaluate(start,data.model,15,100);
  assert.deepEqual(result,evaluate(start,data.model,15,100));
  assert.equal(pool(data.model,"pass",start),data.model.pass);
  for(const tally of Object.values(result))assert.equal(Object.values(tally).reduce((a,b)=>a+b,0),100);
});
