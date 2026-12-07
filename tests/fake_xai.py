"""Fake xAI server: same shapes as the real API, so live-mode code paths run."""
import json, re
from fastapi import FastAPI, Request
app = FastAPI(); LOG = []
def text_of(msgs):
    out, imgs = [], 0
    for m in msgs:
        c = m["content"]
        if isinstance(c, str): out.append(c)
        else:
            for p in c:
                if p["type"] == "text": out.append(p["text"])
                else: imgs += 1
    return "\n".join(out), imgs
@app.post("/v1/chat/completions")
async def chat(r: Request):
    b = await r.json(); t, imgs = text_of(b["messages"]); LOG.append({"model": b["model"], "imgs": imgs, "chars": len(t)})
    if "brand profile as JSON" in t:
        ans = '```json\n{"summary":"LIVE profile","caption_style":{"font_feel":"playful","size":"large","position":"bottom","casing":"upper","color":"#FFFFFF","highlight_color":"#00E0FF"},"avg_shot_seconds":2.2,"hook_pattern":"x","music_mood":"upbeat","tone_of_voice":"x","language_mix":{"english":0.4,"tagalog":0.6},"signature_moves":["a"],"never_do":["b"]}\n```'
    elif "Trends found" in t:
        ans = 'Here you go! {"trends":[{"name":"T1","why_its_working":"w","lifespan":"days","remix_title":"LIVE remix","remix_hook":"h","how_to_make_it_yours":"m","difference_score":7,"relevance_score":8}]}'
    elif "Sponsor brief" in t:
        ans = '{"brand":"LIVE brand","deliverables":["d"],"must_say":["m"],"red_flags":["r"],"fit_score":6,"fit_reason":"f","integration_ideas":[{"idea":"i","where_in_video":"w","feels_like_ad":2}],"questions_to_ask_brand":["q"],"reply_to_brand":"hi","disclosure_line":"#ad"}'
    elif "editing a vertical reel" in t:
        names = re.findall(r"--- (\S+\.(?:mp4|mov|m4v|webm)) \(", t)
        segs = [{"clip": n, "start": 0.5, "end": 2.5, "purpose": "hook" if i == 0 else "story", "caption": f"live caption number {i}"} for i, n in enumerate(names)]
        segs.append({"clip": "ghost.mp4", "start": 0, "end": 1, "purpose": "x", "caption": "should be dropped"})
        ans = json.dumps({"segments": segs})
    else:  # interview
        users = sum(1 for m in b["messages"] if m["role"] == "user")
        ans = f"Tanong #{users+1}: ano vibe?" if users < 2 else '```json\n{"done": true, "title":"LIVE plan","length_seconds":15,"hook":"live hook","shot_list":[{"shot":"s","seconds":2,"tip":"t"}],"script":"s","sponsor_moment":null,"caption_lines":["a"]}\n```'
    return {"choices": [{"message": {"content": ans}}], "usage": {"prompt_tokens": 1000, "completion_tokens": 100}}
@app.post("/v1/responses")
async def resp(r: Request):
    b = await r.json(); LOG.append({"responses_tools": [x["type"] for x in b.get("tools", [])]})
    return {"output": [{"type": "message", "content": [{"type": "output_text", "text": "Trend: ₱100 challenge"}]}], "citations": ["https://x.com/example/status/1"], "usage": {"input_tokens": 500, "output_tokens": 50}}
@app.get("/log")
def log(): return LOG
