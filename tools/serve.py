# Petit serveur local pour Signe : comme « python -m http.server », mais le navigateur
# ne garde rien en cache, donc chaque modification est visible dès qu'on recharge la page.
# Usage : python tools/serve.py   (puis ouvrir http://localhost:8765)
import http.server, os, sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))

class NoCache(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".glb": "model/gltf-binary"}

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

print(f"Signe : http://localhost:{PORT}")
http.server.ThreadingHTTPServer(("127.0.0.1", PORT), NoCache).serve_forever()
