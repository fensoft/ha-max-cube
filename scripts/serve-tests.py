"""Serve browser fixtures and the actual built integration assets on localhost."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

root = Path(__file__).resolve().parents[1]
source = root
assets = root / "custom_components" / "local_max_cube" / "frontend"


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(source), **kwargs)

    def translate_path(self, path):
        decoded = unquote(urlsplit(path).path)
        if decoded.startswith("/distribution/"):
            target = (assets / decoded.removeprefix("/distribution/")).resolve()
            if not target.is_relative_to(assets.resolve()):
                return str(assets / "not-found")
            return str(target)
        return super().translate_path(path)


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", 8127), Handler).serve_forever()
