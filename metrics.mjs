export const col = Object.freeze({ game:0, play:1, qb:2, receiver:3, team:4, defense:5, week:6, depth:7, lane:8,
  down:9, toGo:10, field:11, outcome:12, yards:13, probability:14 });
export const levels = [
  { label:"20+ yd", min:20, max:Infinity }, { label:"10–19 yd", min:10, max:20 },
  { label:"0–9 yd", min:0, max:10 }, { label:"Behind LOS", min:-Infinity, max:0 }
];
export const directions = ["Left", "Middle", "Right"];
export function summary(rows) {
  const totals = { n:rows.length, made:0, expected:0 };
  for (const r of rows) {
    totals.made += Number(r[col.outcome] === 1);
    totals.expected += r[col.probability];
  }
  return totals;
}
export function group(rows, levelsIndex, lane) {
  const { min, max } = levels[levelsIndex];
  return rows.filter(r => r[col.lane] === lane && r[col.depth] >= min && r[col.depth] < max);
}
export function bootstrap(rows) {
  const byGame = new Map();
  for (const r of rows) {
    const id = r[col.game];
    const values = byGame.get(id) || { n:0, delta:0 };
    values.n++;
    values.delta += Number(r[col.outcome] === 1) - r[col.probability];
    byGame.set(id,values);
  }
  const games = [...byGame.values()];
  if (games.length < 5 || rows.length < 25) return { games:games.length, interval:null };
  let seed = 1298831;
  const results = [];
  for (let i=0; i<1000; i++) {
    let n=0, delta=0;
    for (let j=0; j<games.length; j++) {
      seed = (Math.imul(1664525,seed)+1013904223) >>> 0;
      const sample = games[Math.floor(seed/4294967296*games.length)];
      n += sample.n;
      delta += sample.delta;
    }
    results.push(delta/n);
  }
  results.sort((a,b)=>a-b);
  return { games:games.length, interval:[results[25],results[974]] };
}
export function surprise(r) {
  return Math.abs(Number(r[col.outcome] === 1)-r[col.probability]);
}

export function predict(weights,r,depth=r[col.depth]) {
  const d=depth/20,lane=r[col.lane],down=r[col.down],field=r[col.field];
  const inputs=[1,d,d*d,Math.max(0,-d),Number(lane===1),Number(lane===0),d*Number(lane===1),
    Number(down===2),Number(down>=3),Math.min(r[col.toGo],30)/15,field/50,Number(field<=20)];
  const z=inputs.reduce((sum,value,i)=>sum+value*weights[i],0);
  return 1/(1+Math.exp(-Math.max(-25,Math.min(25,z))));
}
