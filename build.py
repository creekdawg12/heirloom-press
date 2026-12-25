#!/usr/bin/env python3
"""Builds the page from src/ and assets/. No packages needed.

  python3 build.py            writes index.html, the public site
  python3 build.py claude     writes claude.html, the copy that runs as a Claude artifact

Both come from the same source. Lines between <!--site--> and <!--/site--> only go into the first,
lines between <!--claude--> and <!--/claude--> only into the second.
"""
import base64, re, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
kind = "claude" if "claude" in sys.argv[1:] else "site"
other = {"site": "claude", "claude": "site"}[kind]


def text(name):
    return (HERE / name).read_text(encoding="utf8")


def data_uri(name, mime):
    return f"data:{mime};base64," + base64.b64encode((HERE / name).read_bytes()).decode()


def no_exports(js):  # the source files can also be loaded in Node for tests
    return re.sub(r"\nif \(typeof module !== 'undefined'\)[^\n]*\n?", "\n", js)


earcut = text("src/earcut.js")
earcut = re.sub(r"\nmodule\.exports[^\n]*", "", earcut[earcut.index("function earcut("):])
worker = (
    "'use strict';\n/* earcut 2.2.4, polygon triangulation. ISC License, Copyright (c) 2016, Mapbox */\n" + earcut + "\n"
    + no_exports(text("src/engine.js")).replace("'use strict';\n", "", 1)
    + no_exports(text("src/vector.js"))
    + text("src/render.js")
    + text("src/person.js").replace("/*PERSON*/", text("assets/person.b64").strip())
    + text("src/worker.js")
)
assert "</script" not in worker.lower()
samples = (
    "const SAMPLE = {\n  suit: '" + data_uri("assets/suit.jpg", "image/jpeg")
    + "',\n  hat: '" + data_uri("assets/hat.jpg", "image/jpeg")
    + "',\n  drawing: '" + data_uri("assets/drawing.png", "image/png") + "'\n};"
)
page = text("src/page.html")
page = re.sub(rf"<!--{other}-->\n.*?<!--/{other}-->\n", "", page, flags=re.S)
page = re.sub(rf"<!--/?{kind}-->\n", "", page)
page = page.replace("/*WORKER*/", "\n" + worker).replace("/*DATA*/", "\n" + samples + "\n").replace("/*APP*/", "\n" + text("src/app.js"))
out = HERE / ("index.html" if kind == "site" else "claude.html")
out.write_text(page, encoding="utf8")
print(f"{out.name}: {len(page.encode('utf8')) // 1024} KB")
