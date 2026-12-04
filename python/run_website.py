"""
run_website.py — starts our website on your own computer.

How to use:
    1. Open a terminal in the main project folder (the one with index.html)
    2. Type:  python python/run_website.py
    3. Your browser opens http://localhost:8000 automatically
    4. Press Ctrl + C in the terminal to stop

It only uses Python's built-in modules (nothing to install).
"""
import http.server
import os
import socketserver
import webbrowser

PORT = 8000

# serve the folder ABOVE this file (where index.html is)
project_folder = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(project_folder)

handler = http.server.SimpleHTTPRequestHandler

with socketserver.TCPServer(("", PORT), handler) as server:
    url = f"http://localhost:{PORT}"
    print("=" * 50)
    print(" PARADOX · Organoid Recovery Analyzer")
    print(f" Website running at: {url}")
    print(" Press Ctrl + C to stop")
    print("=" * 50)
    webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nWebsite stopped. Bye!")
