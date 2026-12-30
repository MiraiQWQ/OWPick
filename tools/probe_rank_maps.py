"""Small, read-only live probe of OWPick's existing official stats source; no imported third-party data."""
import json
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import update_data as u

def main():
    data=json.loads((Path(u.HERE)/"data.json").read_text(encoding="utf-8"))
    keys={u.norm(h["id"]):h["id"] for h in data["heroes"]}
    rq=u.role_queue_code(u.get(u.BZ_RATES))
    base=u.official_map_rates(rq,"Grandmaster","Americas","all-maps",keys)
    mapped=u.official_map_rates(rq,"Grandmaster","Americas","circuit-royal",keys)
    if len(base)<40 or not mapped:
        raise RuntimeError("Official source returned incomplete rows")
    print("Official role queue:",rq,"baseline heroes:",len(base),"map heroes:",len(mapped),"shared:",len(base.keys()&mapped.keys()))
    if "ashe" in base and "ashe" in mapped:
        print("Ashe raw map delta (one region only):",round(mapped["ashe"][0]-base["ashe"][0],2))

if __name__=="__main__":
    main()
