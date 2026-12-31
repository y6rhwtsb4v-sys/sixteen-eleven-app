# Stands in for Open Food Facts on the test Mac itself. Nothing leaves the machine.
import json, sys, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = int(sys.argv[1])

class Handler(BaseHTTPRequestHandler):
    def reply(self, status, body, kind='application/json', extra=()):
        self.send_response(status)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(body)))
        for k, v in extra:
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == '/ok':
            body = json.dumps({'agent': self.headers.get('User-Agent'), 'cookie': self.headers.get('Cookie')}).encode()
            self.reply(200, body, extra=[('Set-Cookie', 'seen=1; Path=/')])
        elif self.path == '/text':
            self.reply(200, b'not json at all', 'text/plain')
        elif self.path == '/redirect':
            # "localhost" is not an allowed host, so this must not be followed
            self.reply(302, b'', extra=[('Location', f'http://localhost:{PORT}/ok')])
        elif self.path == '/slow':
            time.sleep(25)
            try:
                self.reply(200, b'{}')
            except OSError:
                pass
        else:
            self.reply(404, b'{"status":0}')

ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
