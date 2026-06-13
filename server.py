import http.server
import socketserver
import os
import sys

PORT = 3000
DIRECTORY = os.path.join(os.path.dirname(os.path.abspath(__file__)), "public")

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIRECTORY, **kwargs)

try:
    print(f"Attempting to start server on port {PORT} serving {DIRECTORY}...", flush=True)
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("", PORT), Handler) as httpd:
        print(f"SUCCESS: Serving at port {PORT}", flush=True)
        httpd.serve_forever()
except Exception as e:
    print(f"ERROR: {e}", file=sys.stderr, flush=True)
