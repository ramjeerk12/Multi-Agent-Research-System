"""Web backend for the multi-agent research system.

Run:  uvicorn server:app --reload
Open: http://127.0.0.1:8000
"""
import json
import mimetypes
import os
import queue
import sqlite3
import sys
import threading
import time
import traceback
from contextlib import closing
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

BASE = Path(__file__).resolve().parent
load_dotenv(BASE / ".env")  # must run before agents.py is imported
mimetypes.add_type("application/javascript", ".js")  # some Windows PCs get this wrong
mimetypes.add_type("text/css", ".css")

DEMO = os.getenv("RELAY_DEMO") == "1"
if DEMO:
    import demo_agents
    sys.modules["agents"] = demo_agents
    sys.modules["tools"] = demo_agents

# Import after .env is loaded. If it fails, keep the site up and show why.
try:
    from web_pipeline import PipelineCancelled, run_research_pipeline
    IMPORT_ERROR = None
except Exception as exc:
    traceback.print_exc()
    IMPORT_ERROR = f"{type(exc).__name__}: {exc}"

DB = BASE / ("history-demo.db" if DEMO else "history.db")
app = FastAPI(title="Multi-Agent Research")


def db():
    conn = sqlite3.connect(DB)
    conn.row_factory = sqlite3.Row
    return conn


with closing(db()) as conn, conn:
    conn.execute(
        """CREATE TABLE IF NOT EXISTS runs (
               id INTEGER PRIMARY KEY AUTOINCREMENT,
               topic TEXT NOT NULL,
               created REAL NOT NULL,
               duration REAL NOT NULL,
               data TEXT NOT NULL
           )"""
    )


class ResearchRequest(BaseModel):
    topic: str = Field(min_length=3, max_length=500)


@app.get("/api/health")
def health():
    return {"ok": IMPORT_ERROR is None, "error": IMPORT_ERROR, "demo": DEMO}


@app.post("/api/research")
def research(req: ResearchRequest):
    """Run the pipeline and stream progress as Server-Sent Events."""
    if IMPORT_ERROR:
        raise HTTPException(500, f"Agents could not be loaded. {IMPORT_ERROR}")
    topic = req.topic.strip()
    if len(topic) < 3:
        raise HTTPException(422, "Topic is too short.")

    events = queue.Queue()
    stop = threading.Event()

    def worker():
        started = time.time()
        try:
            state = run_research_pipeline(topic, on_event=events.put, should_stop=stop.is_set)
            duration = time.time() - started
            with closing(db()) as conn, conn:
                run_id = conn.execute(
                    "INSERT INTO runs (topic, created, duration, data) VALUES (?, ?, ?, ?)",
                    (topic, started, duration, json.dumps(state)),
                ).lastrowid
            events.put({"type": "complete", "id": run_id, "duration": duration})
        except PipelineCancelled:
            print("Run cancelled by user.")
        except Exception as exc:
            traceback.print_exc()
            message = f"{type(exc).__name__}: {exc}"
            if "per day" in message:
                message = "Your Groq daily limit for this model is used up. Change the model in agents.py, or try again later. " + message
            events.put({"type": "error", "message": message})
        finally:
            events.put(None)

    def stream():
        threading.Thread(target=worker, daemon=True).start()
        try:
            while True:
                try:
                    event = events.get(timeout=10)
                except queue.Empty:
                    yield ": keep-alive\n\n"
                    continue
                if event is None:
                    break
                yield f"data: {json.dumps(event)}\n\n"
        finally:
            stop.set()  # browser closed or pressed Stop

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/api/history")
def history():
    with closing(db()) as conn:
        rows = conn.execute(
            "SELECT id, topic, created, duration FROM runs ORDER BY id DESC LIMIT 100"
        ).fetchall()
    return [dict(r) for r in rows]


@app.get("/api/history/{run_id}")
def get_run(run_id: int):
    with closing(db()) as conn:
        row = conn.execute("SELECT * FROM runs WHERE id = ?", (run_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Run not found.")
    return {**dict(row), "data": json.loads(row["data"])}


@app.delete("/api/history/{run_id}")
def delete_run(run_id: int):
    with closing(db()) as conn, conn:
        deleted = conn.execute("DELETE FROM runs WHERE id = ?", (run_id,)).rowcount
    if not deleted:
        raise HTTPException(404, "Run not found.")
    return {"ok": True}


app.mount("/static", StaticFiles(directory=BASE / "static"), name="static")


@app.get("/")
def index():
    return FileResponse(BASE / "static" / "index.html")
