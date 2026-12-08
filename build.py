"""Train a play-by-play completion model and export a compact 2025 target ledger."""
import csv
import gzip
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

def load(path):
    kept, regular = [], 0
    with gzip.open(path, "rt") as source:
        for r in csv.DictReader(source):
            if r["season_type"] != "REG" or r["play_type"] != "pass" or r["pass_attempt"] != "1":
                continue
            regular += 1
            if (r["pass_location"] not in {"left", "middle", "right"}
                or any(r[k] in ("", "NA") for k in ("receiver_player_id","passer_player_id","air_yards","yardline_100","down","ydstogo"))
                or any(r[k] == "1" for k in ("penalty","qb_spike","sack","two_point_attempt","play_deleted"))):
                continue
            depth = int(float(r["air_yards"]))
            if not -15 <= depth <= 70:
                continue
            event = 1 if r["complete_pass"] == "1" else -1 if r["interception"] == "1" else 0
            kept.append([r["game_id"],int(r["play_id"]),r["passer_player_id"],r["receiver_player_id"],
                r["passer_player_name"],r["receiver_player_name"],r["posteam"],r["defteam"],int(r["week"]),
                depth, r["pass_location"], int(r["down"]),int(r["ydstogo"]),int(r["yardline_100"]),event,
                int(float(r["yards_gained"] or 0)),r["desc"]])
    assert len({(r[0],r[1]) for r in kept}) == len(kept)
    return kept, regular

def features(r):
    _,_,_,_,_,_,_,_,_,depth,lane,down,to_go,field,*_ = r
    d = depth / 20
    return [1,d,d*d,max(0,-d),int(lane=="middle"),int(lane=="left"),d*int(lane=="middle"),
            int(down==2),int(down>=3),min(to_go,30)/15,field/50,int(field<=20)]

def sigmoid(z):
    return 1/(1+math.exp(-max(-25,min(25,z))))

def fit(rows):
    examples = [(features(r),int(r[14]==1)) for r in rows]
    weights = [0.0]*len(examples[0][0])
    for _ in range(420):
        gradient = [0.0]*len(weights)
        for x,y in examples:
            error = sigmoid(sum(a*b for a,b in zip(x,weights)))-y
            for i,v in enumerate(x):
                gradient[i] += error*v
        weights = [w-0.6*(g/len(examples)+(0.001*w if i else 0)) for i,(w,g) in enumerate(zip(weights,gradient))]
    return weights

def main(train_path,test_path):
    train, scanned_train = load(train_path)
    test, scanned_test = load(test_path)
    assert {r[0] for r in train}.isdisjoint(r[0] for r in test)
    weights = fit(train)
    base = sum(r[14]==1 for r in train)/len(train)
    entities, games = {}, sorted({r[0] for r in test})
    output, calibration, scores = [], defaultdict(lambda:[0,0.,0]), [0.,0.,0.,0.]
    for r in test:
        p = round(sigmoid(sum(a*b for a,b in zip(features(r),weights))),4)
        y = int(r[14]==1)
        scores[0]+=(p-y)**2
        scores[1]+=(base-y)**2
        scores[2]-=math.log(p if y else 1-p)
        scores[3]-=math.log(base if y else 1-base)
        c=calibration[min(9,int(p*10))]
        c[0]+=1
        c[1]+=p
        c[2]+=y
        entities[r[2]]=r[4]
        entities[r[3]]=r[5]
        output.append([games.index(r[0]),r[1],r[2],r[3],r[6],r[7],r[8],r[9],
                      ["left","middle","right"].index(r[10]),r[11],r[12],r[13],r[14],r[15],p])
    result = dict(plays=output, games=games, names=entities,
                  metrics=dict(train=len(train), test=len(test), trainGames=len({r[0] for r in train}),
                               testGames=len(games), scannedTrain=scanned_train,scannedTest=scanned_test,
                               base=base,brier=scores[0]/len(test), baseBrier=scores[1]/len(test),
                               logLoss=scores[2]/len(test),baseLogLoss=scores[3]/len(test),
                               calibration=sorted(calibration.items())),weights=weights)
    Path("targets.json").write_text(json.dumps(result,separators=(",",":"))+"\n")
    print({k:v for k,v in result["metrics"].items() if k!="calibration"})

if __name__ == "__main__":
    main(*sys.argv[1:])
