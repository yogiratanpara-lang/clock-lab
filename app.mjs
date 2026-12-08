import { col as c, levels, directions, summary, group, bootstrap, surprise, predict } from "./metrics.mjs";

const $ = id => document.getElementById(id);
const node = (tag,text="",cls="") => Object.assign(document.createElement(tag),{textContent:text,className:cls});
const put = (id,...items) => $(id).replaceChildren(...items);
const pct = rate => (100*rate).toFixed(1)+"%";
const pp = rate => (rate>=0?"+":"−")+Math.abs(100*rate).toFixed(1)+" pp";
const outcome = r => ({1:"Caught",0:"Incomplete","-1":"Intercepted"})[r[c.outcome]];
const pageSize=10;
let data, chosen=null, page=0, context=[], displayed=[], league;
const option = (text,value) => Object.assign(node("option",text),{value});
function nameOptions(field, rows, placeholder, selected="") {
  const ids = [...new Set(rows.map(r=>r[c[field]]))];
  ids.sort((a,b)=>data.names[a].localeCompare(data.names[b])||a.localeCompare(b));
  put(field,option(placeholder,""),...ids.map(id=>option(data.names[id],id)));
  $(field).value=ids.includes(selected)?selected:"";
}
function card(label,value,hint,cls="") {
  const el=node("div","","stat");
  el.append(node("span",label),node("strong",value,cls),node("small",hint));
  return el;
}
function heading() {
  const ids=[$("qb").value,$("receiver").value].filter(Boolean);
  return ids.map(id=>data.names[id]).join(" → ") || "League overview";
}
function metrics() {
  const {n,made,expected}=summary(displayed);
  const rate=n?made/n:0, exp=n?expected/n:0, delta=rate-exp;
  put("stats",card("Charted targets",n.toLocaleString(),chosen?"Selected field zone":"Current player filters"),
    card("Catch rate",n?pct(rate):"—",made+" catches"),
    card("Expected catch rate",n?pct(exp):"—",expected.toFixed(1)+" expected catches"),
    card("Catch rate over expected",n?pp(delta):"—",n?(made-expected).toFixed(1)+" net catches":"No eligible targets",delta>=0?"plus":"minus"));
  const rates=[["League expected",league],["Selected throws · expected",exp],["Selected throws · actual",rate]];
  put("bridge",...rates.map(([label,val])=>{
    const item=node("div","","bridge-item"),bar=node("div","","bar"),fill=node("i");
    fill.style.width=n?pct(val):"0";
    bar.append(fill);
    item.append(node("span",label),node("strong",n?pct(val):"—"),bar);
    return item;
  }));
  const signal=bootstrap(displayed);
  const note=node("div","","note");
  const heading=node("strong",n?"Throw mix "+pp(exp-league)+" · Results "+pp(delta):"No targets in this view");
  note.append(heading,node("p",signal.interval?
    "95% game-bootstrap interval for results above expected: "+pp(signal.interval[0])+" to "+pp(signal.interval[1])+
    " across "+signal.games+" games. This resamples games with model scores held fixed.":
    "An interval requires at least 25 targets and five games. This view has "+signal.games+" games."));
  put("uncertainty",note);
}
function field() {
  const paint=$("paint").value,root=node("div","","field");
  root.append(node("b","AIR YDS"),...directions.map(x=>node("b",x)));
  const cells=levels.map((_,i)=>directions.map((_,j)=>summary(group(context,i,j))));
  const max=Math.max(1,...cells.flat().map(cell=>cell.n));
  cells.forEach((cellsInRow,i)=>{
    root.append(node("b",levels[i].label));
    cellsInRow.forEach(({n,made,expected},j)=>{
      const delta=n?(made-expected)/n:0, value=paint==="delta"?pp(delta):paint==="prob"?pct(expected/n):String(n);
      const b=node("button",n?value:"—");
      b.type="button"; b.disabled=!n;
      b.setAttribute("aria-label",directions[j]+", "+levels[i].label+", "+n+" targets, "+(n?value:"no data"));
      b.setAttribute("aria-pressed",String(chosen?.[0]===i&&chosen?.[1]===j));
      b.style.setProperty("--heat",paint==="delta"&&delta<0?"#a74236":"#43874f");
      const strength=paint==="delta"?Math.abs(delta)*250:paint==="prob"?expected/(n||1)*85:n/max*85;
      b.style.setProperty("--intensity",Math.min(90,strength)+"%");
      b.append(node("small",n+" tgt"));
      b.onclick=()=>{
        chosen=chosen?.[0]===i&&chosen?.[1]===j?null:[i,j];page=0;render();
        $("field").querySelectorAll("button")[i*3+j].focus();
      };
      root.append(b);
    });
  });
  put("field",root);
  $("fieldNote").textContent=chosen?"Showing "+directions[chosen[1]].toLowerCase()+" · "+levels[chosen[0]].label+". Select again to clear.":"All zones included. The atlas groups throws into zones. It does not plot actual player locations.";
}
function inspect(r) {
  const remaining=r[c.field],d=r[c.depth],lane=directions[r[c.lane]].toLowerCase(),game=data.games[r[c.game]];
  const expected=r[c.probability],delta=Number(r[c.outcome]===1)-expected;
  const comparable=data.plays.filter(t=>t!==r&&t[c.lane]===r[c.lane]&&Math.abs(t[c.depth]-d)<=2&&t[c.down]===r[c.down]);
  const cohort=summary(comparable);
  const alternatives=[d-5,d+5].filter(depth=>depth>=-15&&depth<=70&&depth<=r[c.field]+10);
  const depthReplay=alternatives.map(depth=>depth+" yd: "+pct(predict(data.weights,r,depth))).join(" · ");
  const box=$("detail");box.hidden=false;
  box.replaceChildren(node("h3",data.names[r[c.qb]]+" → "+data.names[r[c.receiver]]),
    node("p",game+" · Play "+r[c.play]+" · "+d+" air yards "+lane+" · Down "+r[c.down]+" and "+r[c.toGo]+
         " · "+remaining+" yards to opponent’s end zone"),
    node("p",pct(expected)+" expected · "+outcome(r)+" · "+pp(delta)+" against expectation · "+r[c.yards]+" official play yards"),
    node("p","Depth sensitivity · "+(depthReplay||"Unavailable at this depth")+
      ". The model changes air yards and holds the other recorded inputs fixed."),
    node("p",cohort.n?"Comparable 2025 throws: "+cohort.made+" catches on "+cohort.n+
      " other throws on the same down and direction within two air yards ("+pct(cohort.made/cohort.n)+").":"No other charted throw fits those comparison filters."));
  box.focus();
}
function renderLedger() {
  const sort=$("sort").value;
  const order=sort==="recent"?(a,b)=>b[c.week]-a[c.week]||b[c.play]-a[c.play]:
    sort==="depth"?(a,b)=>b[c.depth]-a[c.depth]:(a,b)=>surprise(b)-surprise(a);
  const rows=displayed.toSorted(order).slice(page*pageSize,(page+1)*pageSize);
  const body=rows.map(r=>{
    const tr=node("tr"),action=node("button",outcome(r));
    action.type="button";action.onclick=()=>inspect(r);
    action.setAttribute("aria-label","Inspect "+outcome(r).toLowerCase()+" target, play "+r[c.play]+", "+data.games[r[c.game]]);
    const cell=node("td");cell.append(action);
    tr.append(node("td",String(r[c.week])),node("td",r[c.team]+"–"+r[c.defense]),
      node("td",r[c.depth]+" yd · "+directions[r[c.lane]]),node("td",pct(r[c.probability])),cell);
    return tr;
  });
  put("plays",...body);
  $("page").textContent=displayed.length?
    (page*pageSize+1)+"–"+Math.min((page+1)*pageSize,displayed.length)+" of "+displayed.length.toLocaleString():"No matching targets";
  $("prev").disabled=page===0;
  $("next").disabled=(page+1)*pageSize>=displayed.length;
  $("detail").hidden=true;
}
function render() {
  const qb=$("qb").value,receiver=$("receiver").value;
  context=data.plays.filter(r=>(!qb||r[c.qb]===qb)&&(!receiver||r[c.receiver]===receiver));
  displayed=chosen?group(context,...chosen):context;
  $("connection").textContent=heading();
  field();
  metrics();
  renderLedger();
  $("csv").disabled=!displayed.length;
}
function audit() {
  const m=data.metrics;
  $("targetCount").textContent=m.test.toLocaleString();
  put("scores",card("Training",m.train.toLocaleString(),m.trainGames+" games · 2024"),
    card("Held-out",m.test.toLocaleString(),m.testGames+" games · 2025"),
    card("Brier loss",m.brier.toFixed(4),"Constant baseline "+m.baseBrier.toFixed(4)),
    card("Log loss",m.logLoss.toFixed(4),"Constant baseline "+m.baseLogLoss.toFixed(4)));
  const regions=node("div","","scroll cal"),table=node("table"),head=node("thead"),headers=node("tr"),body=node("tbody");
  for(const label of ["Forecast band","Mean forecast","Observed","Targets"]){
    const cell=node("th",label);cell.scope="col";headers.append(cell);
  }
  head.append(headers);
  for(const [i,[n,exp,made]] of m.calibration) {
    if(n<20)continue;
    const r=node("tr");
    r.append(...[(i*10)+"–"+(i*10+10)+"%",pct(exp/n),pct(made/n),String(n)].map(x=>node("td",x)));
    body.append(r);
  }
  table.append(head,body);regions.append(table);
  put("calibration",node("p","Calibration by probability band. Bands below 20 targets are omitted here and remain in the overall scores."),regions);
}
function resetSelection() {chosen=null;page=0;render();}
function choosePair(value) {
  const [q="",r=""]=value.split("|");
  $("qb").value=q;
  nameOptions("receiver",q?data.plays.filter(x=>x[c.qb]===q):data.plays,"All receivers",r);
  resetSelection();
}
function exportCsv() {
  const headers=["game_id","play_id","quarterback","receiver","offense","defense","week","air_yards","direction","down","yards_to_go","yards_to_endzone","outcome","official_play_yards","expected_completion"];
  const escape=x=>'"'+String(x).replaceAll('"','""')+'"';
  const records=displayed.map(r=>[data.games[r[c.game]],r[c.play],data.names[r[c.qb]],data.names[r[c.receiver]],r[c.team],r[c.defense],
    r[c.week],r[c.depth],directions[r[c.lane]],r[c.down],r[c.toGo],r[c.field],outcome(r),r[c.yards],r[c.probability]]);
  const url=URL.createObjectURL(new Blob([[headers,...records].map(row=>row.map(escape).join(",")).join("\n")],{type:"text/csv"}));
  const a=document.createElement("a");a.href=url;a.download="catch-window-targets.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
try {
  const result=await fetch("./targets.json");
  if(!result.ok)throw new Error("Could not reach target data");
  data=await result.json();
  const totals=summary(data.plays);league=totals.expected/totals.n;
  nameOptions("qb",data.plays,"All quarterbacks");
  const byPair=new Map();
  for (const r of data.plays) {
    const key=r[c.qb]+"|"+r[c.receiver];
    if(!byPair.has(key))byPair.set(key,[]);
    byPair.get(key).push(r);
  }
  const featured=[...byPair].filter(([,rows])=>rows.length>=80).map(([key,rows])=>[key,summary(rows)]);
  const most=featured.reduce((best,p)=>p[1].n>best[1].n?p:best);
  const above=featured.reduce((best,p)=>(p[1].made-p[1].expected)/p[1].n>(best[1].made-best[1].expected)/best[1].n?p:best);
  const below=featured.reduce((best,p)=>(p[1].made-p[1].expected)/p[1].n<(best[1].made-best[1].expected)/best[1].n?p:best);
  for(const [label,[key]] of [["Most targets",most],["Highest above expected · 80+ targets",above],["Lowest above expected · 80+ targets",below]]) {
    const caption=key.split("|").map(id=>data.names[id]).join(" + ");
    $("preset").append(option(label+" · "+caption,key));
  }
  $("preset").onchange=()=>choosePair($("preset").value);
  $("qb").onchange=()=>{$("preset").value="";choosePair($("qb").value);};
  $("receiver").onchange=()=>{$("preset").value="";resetSelection();};
  $("clear").onclick=()=>{$("preset").value="";choosePair("");};
  $("paint").onchange=field;
  $("sort").onchange=()=>{page=0;renderLedger();};
  $("prev").onclick=()=>{page--;renderLedger();};
  $("next").onclick=()=>{page++;renderLedger();};
  $("csv").onclick=exportCsv;
  audit();
  $("preset").value=most[0];
  choosePair(most[0]);
} catch(error) {
  $("error").hidden=false;
  $("error").textContent="Catch Window could not load its target file. Reload the page to retry.";
  console.error(error);
}
