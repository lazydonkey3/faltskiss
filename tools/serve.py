"""Lokal testserver med korrekta MIME-typer.  Kör: python tools/serve.py [port]"""
import http.server, os, sys, functools

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json',
        '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml',
    }

    def do_PUT(self):
        """Endast för tester: sparar exporterade filer i test-output/."""
        name = os.path.basename(self.path.split('?')[0])
        if not self.path.startswith('/test-output/') or not name:
            self.send_error(403)
            return
        out = os.path.join(ROOT, 'test-output')
        os.makedirs(out, exist_ok=True)
        data = self.rfile.read(int(self.headers.get('Content-Length', 0)))
        with open(os.path.join(out, name), 'wb') as f:
            f.write(data)
        self.send_response(201)
        self.end_headers()

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()


if __name__ == '__main__':
    # Kör:  python tools/serve.py [port] [--lan]
    # --lan gör servern nåbar från andra enheter i samma nätverk (t.ex. din iPhone).
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    lan = '--lan' in sys.argv
    port = int(args[0]) if args else 5173
    srv = http.server.ThreadingHTTPServer(('0.0.0.0' if lan else '127.0.0.1', port), functools.partial(Handler, directory=ROOT))
    print(f'StyrDox Fältskiss: http://localhost:{port}/')
    if lan:
        import socket
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.connect(('10.255.255.255', 1))
            print(f'Från telefonen (samma wifi): http://{s.getsockname()[0]}:{port}/')
        except OSError:
            pass
    srv.serve_forever()
