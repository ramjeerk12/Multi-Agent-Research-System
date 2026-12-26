"""Start Relay.   python run.py          (your agents)
                  python run.py --demo   (practice agents, no API keys needed)"""
import os
import socket
import sys
import threading
import webbrowser
from pathlib import Path


def free_port():
    # An older server may still be running on 8000, so take the first free port.
    for port in range(8000, 8020):
        with socket.socket() as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    sys.exit("No free port between 8000 and 8019. Close old terminals and try again.")


def main():
    os.chdir(Path(__file__).resolve().parent)
    sys.path.insert(0, os.getcwd())
    if "--demo" in sys.argv:
        os.environ["RELAY_DEMO"] = "1"
    try:
        import uvicorn
        from server import app
    except ImportError as exc:
        sys.exit(f"Missing package: {exc}\nRun: pip install -r requirements-web.txt")
    port = free_port()
    url = f"http://127.0.0.1:{port}"
    print(f"\nRelay is running at {url}\nKeep this window open. Press Ctrl+C to stop.\n")
    if "--no-browser" not in sys.argv:
        threading.Timer(1.5, webbrowser.open, [url]).start()
    uvicorn.run(app, host="127.0.0.1", port=port)


if __name__ == "__main__":
    main()
