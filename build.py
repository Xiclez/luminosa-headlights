"""Builds publish/index.html: one self-contained page (inline CSS + JS) for the Artifact host."""
import re, pathlib
root = pathlib.Path(__file__).parent
html = (root / "index.html").read_text(encoding="utf-8")
css = (root / "styles.css").read_text(encoding="utf-8")
js = (root / "app.js").read_text(encoding="utf-8")
body = re.search(r"<body>(.*)</body>", html, re.S).group(1)
body = body.replace('<script src="app.js"></script>', "<script>\n" + js + "\n</script>")
head = """<title>Luminosa Headlight Restoration</title>
<meta name="description" content="Mobile headlight restoration in Midland–Odessa, TX. Book online and we come to you.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Anton&family=Archivo:wght@400;500;600;700&family=Instrument+Serif:ital@0;1&display=swap" rel="stylesheet">
<style>
""" + css + "\n</style>\n"
out = root / "publish"
out.mkdir(exist_ok=True)
(out / "index.html").write_text(head + body, encoding="utf-8")
print("ok", len(head + body))
