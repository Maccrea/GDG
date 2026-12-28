import os

from jagarak_ai.agents.profiles import AGENTS
from jagarak_ai.chat.responder import reply

token = os.environ["JAGARAK_TOKEN"]
agent_id = input(f"Pilih agen ({', '.join(AGENTS)}): ").strip().lower()

if agent_id not in AGENTS:
    raise SystemExit("Agen tidak ditemukan.")

while message := input("Kamu: "):
    print(f"{AGENTS[agent_id].name}:", reply(agent_id, message, token)["text"])