"""클럽 공간의 검정·회색 바탕과 테두리를 밤바다 색(남보라)으로 옮긴 덮어쓰기 파일을 만든다.
원본 CSS는 고치지 않는다. 새 화면을 추가해 검은 판이 생기면 다시 실행: python tools/build_theme_tint.py"""
import colorsys, pathlib, re

ROOT = pathlib.Path(__file__).resolve().parent.parent / "club"
html = (ROOT / "index.html").read_text(encoding="utf-8")
a = html.index("<style>") + 7
SRC = [("index.html", html[a:html.index("</style>", a)])] + [(p, (ROOT / p).read_text(encoding="utf-8")) for p in ("insights.css", "enhancement-calculator.css", "enhancement.css", "player-center.css")]
SKIP = re.compile(r"video|\.lb\b|\.fb-(hls|watch|vlink)|\.sq-(g-|card|x\b|spot|pitch)|\.ph-(st|tools)|\.skip|\.pf|\.pitch|::backdrop|:root")
PROP = re.compile(r"^(--[\w-]+|background(-color|-image)?|border(-(top|right|bottom|left))?(-color)?|box-shadow)$")
HEX = re.compile(r"#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b")


def tint(m):
    h = m.group(1)
    if len(h) <= 4: h = "".join(c * 2 for c in h)
    r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    if len(h) == 8 or max(r, g, b) > 84 or max(r, g, b) - min(r, g, b) > 30: return m.group(0)  # 밝은 색·뜻이 있는 색은 그대로
    light = (max(r, g, b) + min(r, g, b)) / 510
    hue = .72 if r <= b + 4 else .80  # 붉은 기가 있던 판은 보라 쪽, 나머지는 남색 쪽
    q = colorsys.hls_to_rgb(hue, light * .92 + .052, .40)
    return "#%02x%02x%02x" % tuple(round(v * 255) for v in q)


def rules(css, media=""):
    css, i = re.sub(r"/\*.*?\*/", "", css, flags=re.S), 0
    while (o := css.find("{", i)) >= 0:
        head, depth, j = " ".join(css[i:o].split()), 1, o + 1
        while depth and j < len(css): depth += {"{": 1, "}": -1}.get(css[j], 0); j += 1
        body = css[o + 1:j - 1]
        if head.startswith(("@media", "@supports")): yield from rules(body, head)
        elif not head.startswith("@"): yield media, head, body
        i = j


out, n = ["/* 자동 생성: python tools/build_theme_tint.py — 손으로 고치지 말 것. 모양은 theme-night.css에서 바꾼다 */"], 0
for name, css in SRC:
    out.append(f"/* {name} */")
    for media, sel, body in rules(css):
        if SKIP.search(sel): continue
        d = []
        for part in re.split(r";(?![^(]*\))", body):
            k, _, v = part.partition(":"); k = k.strip(); v = " ".join(v.split())
            if PROP.match(k) and "url(" not in v and (t := HEX.sub(tint, v)) != v: d.append(f"{k}: {t}")
        if d: r = f"{sel} {{ {'; '.join(d)} }}"; out.append(f"{media} {{ {r} }}" if media else r); n += 1
(ROOT / "theme-night-tint.css").write_text("\n".join(out) + "\n", encoding="utf-8", newline="\n")
print(n, "rules")
