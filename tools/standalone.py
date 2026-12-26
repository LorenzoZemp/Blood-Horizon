"""Write a self-contained, offline copy of the built game to stdout."""

from base64 import b64encode
import gzip
from pathlib import Path
import sys


root = Path(__file__).resolve().parent.parent
page = (root / "index.html").read_text(encoding="utf-8")
loader = "const res = await fetch('game.wasm');"
if page.count(loader) != 1:
    sys.exit("Cannot locate the game.wasm loader in index.html")

wasm = (root / "game.wasm").read_bytes()
encoded = b64encode(gzip.compress(wasm, compresslevel=9, mtime=0)).decode("ascii")
inline = f"""const compressed = Uint8Array.from(atob('{encoded}'), c => c.charCodeAt(0));
    const res = new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip')));"""
sys.stdout.buffer.write(page.replace(loader, inline).encode("utf-8"))
