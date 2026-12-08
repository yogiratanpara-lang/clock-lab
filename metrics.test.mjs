import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { summary, group, levels, bootstrap, predict } from "./metrics.mjs";
const data=JSON.parse(readFileSync(new URL("targets.json",import.meta.url)));
test("every held-out play has a distinct source ID and valid probability",()=>{
  assert.equal(new Set(data.plays.map(r=>r[0]+":"+r[1])).size,data.metrics.test);
  for(const r of data.plays) {
    assert.ok(r[14]>0&&r[14]<1);
    assert.ok(Math.abs(r[14]-predict(data.weights,r))<=.000051);
  }
});
test("the twelve cells partition the target sample",()=>{
  assert.equal(levels.reduce((n,_,i)=>n+[0,1,2].reduce((a,j)=>a+group(data.plays,i,j).length,0),0),data.plays.length);
});
test("catch counts and totals match the hand-calculated fixture",()=>{
  const rows=[[...data.plays[0]],[...data.plays[1]]];
  rows[0][12]=1;rows[0][14]=.25;
  rows[1][12]=-1;rows[1][14]=.5;
  assert.deepEqual(summary(rows),{n:2,made:1,expected:.75});
});
test("bootstrap abstains on sparse data and repeats on a fixed sample",()=>{
  assert.equal(bootstrap(data.plays.slice(0,3)).interval,null);
  const sample=data.plays.filter(r=>r[0]<10);
  const result=bootstrap(sample);
  assert.equal(result.games,10);
  assert.ok(result.interval[0]<=result.interval[1]);
  assert.deepEqual(result,bootstrap(sample));
});
