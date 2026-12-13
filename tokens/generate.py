#!/usr/bin/env python3
"""Generate tokens/tokens.css from the DTCG JSON token files in this folder.

Single source of truth: tokens/*.json. Never hand-edit tokens.css —
edit the JSON and re-run:  python3 tokens/generate.py
The script resolves {alias} references, flattens the token tree to
--<path>-<name> CSS variables, and writes tokens/tokens.css. It exits
non-zero if any alias is unresolvable. stdlib only.
"""
import json, re, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ALIAS = re.compile(r"\{([^}]+)\}")

def walk(node, prefix, out):
    if isinstance(node, dict) and "$value" in node:
        out[prefix] = node["$value"]
        return
    if isinstance(node, dict):
        for k, v in node.items():
            if k.startswith("$"):
                continue
            walk(v, f"{prefix}-{k}" if prefix else k, out)

def main():
    flat = {}
    for path in sorted(HERE.glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        walk(data, "", flat)
    # Resolve aliases iteratively.
    for _ in range(10):
        unresolved = False
        for key, val in list(flat.items()):
            if isinstance(val, str) and ALIAS.search(val):
                def repl(m):
                    ref = m.group(1).replace(".", "-")
                    if ref not in flat:
                        raise SystemExit(f"unresolved alias {{{m.group(1)}}} referenced by {key}")
                    return flat[ref]
                new = ALIAS.sub(repl, val)
                if ALIAS.search(new):
                    unresolved = True
                flat[key] = new
        if not unresolved:
            break
    else:
        raise SystemExit("alias resolution did not converge")
    lines = [
        "/* GENERATED — do not hand-edit. Source: tokens/*.json (DTCG).",
        " * Regenerate with: python3 tokens/generate.py",
        " * Breakpoint values are mirrored in styles.css media queries",
        " * (CSS custom properties cannot be used in media-query conditions). */",
        ":root {",
    ]
    for key in sorted(flat):
        val = flat[key]
        if isinstance(val, list):
            val = ", ".join(val)
        lines.append(f"  --{key}: {val};")
    lines.append("}")
    out = HERE / "tokens.css"
    out.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"wrote {out} ({len(flat)} variables)")
    return 0

if __name__ == "__main__":
    sys.exit(main())
