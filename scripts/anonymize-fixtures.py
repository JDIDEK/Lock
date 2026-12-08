"""Construit les extraits de test anonymisés à partir des réponses brutes du spike.

Usage : python3 -I scripts/anonymize-fixtures.py <dossier_brut> <dossier_sortie>

Les identifiants de compte sont remplacés par des identifiants fictifs stables
(1001, 1002, ...), le joueur suivi devient 1001. Les champs lourds inutilisés
(match_paths, pings, etc.) sont retirés pour garder des extraits petits ;
les schémas ignorent de toute façon les champs inconnus.
"""
import json
import sys
from pathlib import Path

TRACKED = 743387086
MATCHES = [148633779, 147028618, 114024449, 107326024, 92682380]
DETAIL = 148633779
DROP_DETAIL = {"pings", "ability_stats", "book_rewards", "hero_data", "stats_type_stat"}
DROP_EVERYWHERE = {"accolades", "power_up_buffs", "hero_xp_rewards", "hero_release_votes"}

src, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
ids = {TRACKED: 1001}


def fake(account_id):
    if account_id in (None, 0):
        return account_id
    if account_id not in ids:
        ids[account_id] = 1001 + len(ids)
    return ids[account_id]


def scrub(node):
    if isinstance(node, dict):
        return {
            k: (fake(v) if k in ("account_id", "enemy_id") and isinstance(v, int) else scrub(v))
            for k, v in node.items()
            if k not in DROP_EVERYWHERE
        }
    if isinstance(node, list):
        return [scrub(v) for v in node]
    return node


def load(name):
    return json.loads((src / name).read_text())


def dump(name, data):
    (out / name).write_text(json.dumps(scrub(data), ensure_ascii=False, separators=(",", ":")) + "\n")


history = [m for m in load("mh.json") if m["match_id"] in MATCHES]
dump("match-history.json", history)

players = [m for m in load("bulk_all.json") if m["match_id"] in MATCHES]
dump("bulk-players.json", players)

own = [m for m in load("bulk.json") if m["match_id"] in MATCHES]
for m in own:
    for p in m["players"]:
        p["items"] = p["items"][:5]
        p.pop("accolades", None)
dump("bulk-self.json", own)

detail = load(f"m_{DETAIL}.json")
info = detail["match_info"]
for key in ("match_paths", "damage_matrix", "custom_user_stats", "match_tracked_stats"):
    info.pop(key, None)
for p in info["players"]:
    for key in DROP_DETAIL:
        p.pop(key, None)
    p["stats"] = p["stats"][-2:]
    if p["account_id"] != TRACKED:
        p["items"] = p["items"][:3]
        p["death_details"] = p["death_details"][:2]
dump("match-detail.json", detail)
print(f"{len(history)} historique, {len(players)} lot joueurs, {len(own)} lot perso, {len(ids)} comptes anonymisés")
