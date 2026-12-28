"""Слепой ящик с середины главы 1. Кладёт сохранение в папку ящика так, будто стенд упал после первого хода, и blind.mjs open сам продолжает с него.
  python3 tools/qa/seredina.py tools/qa/blind-1-yalyna.json <ящик> 1,3 1      перед елью; blind-1-doroga.json — сразу после отхода поезда; персонажи; режим 1 «спокойно», 2 «страшно»
  дальше тот же blind.mjs open --box <ящик> --build <сборка> --chapter 1 --mode 1 --once, без --pick. Первые снимки 1-снова-0.jpg и 1-снова-1.jpg, первый ход зрителя — второй."""
import json,os,sys
src,box,who,mode=sys.argv[1],sys.argv[2],[int(x) for x in sys.argv[3].split(',')],int(sys.argv[4])
assert not os.path.exists(box+"/wire/next"),"ящик уже есть"
for d in("own","wire","view"): os.makedirs(f"{box}/{d}",exist_ok=True)
g=json.load(open(src)); g["world"]["Mode"]=mode
for p in g["players"]: p["Token"]="";p["Who"]=who[p["Hero"]]
json.dump(g,open(box+"/own/save.json","w"),ensure_ascii=False); open(box+"/wire/next","w").write("2"); open(box+"/own/turns.jsonl","a").close()
print(g["world"]["Chapter"],round(g["train"]["S"]),[(p["Hero"],p["Who"],p["Name"],p.get("Frame"),round(p["HP"])) for p in g["players"]],[q["Id"] for q in g["players"][0]["Quests"]])
