"""Αντιγράφει τον διερμηνευτή από τον φάκελο GlossaPlusPlus (Windows) στην online έκδοση.

    python tools/sync_core.py "D:\\...\\GlossaPlusPlus"

Ο φάκελος των Windows μόνο διαβάζεται. Τα αρχεία του py/app/ ΔΕΝ τα αλλάζουμε με το χέρι: ό,τι διορθώνεται
στον διερμηνευτή διορθώνεται στα Windows και έρχεται εδώ με αυτό το πρόγραμμα.

- Όσα αρχεία δεν χρειάζονται PySide6 αντιγράφονται αυτούσια.
- Από όσα έχουν και παράθυρα (arrayview, algolab, randinput, theme, flowchart) κρατάμε μόνο τις συναρτήσεις της λίστας PARTS.
- Οι λέξεις-κλειδιά, η αυτόματη συμπλήρωση και η παλέτα εντολών γράφονται στο data/language.json
  και το εγχειρίδιο στο data/manual.json (με τις μικρές αλλαγές της λίστας MANUAL_CHANGES).
- Τα εικονίδια του Προχείρου γράφονται στο data/sketch-icons.json.
"""
import ast
import json
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
OUT = HERE / "py"

COPY = ["app/__init__.py", "app/keywords.py", "app/coach.py", "app/trace.py",
        "app/glossa/__init__.py", "app/glossa/analyzer.py", "app/glossa/ast.py", "app/glossa/errors.py",
        "app/glossa/flowtext.py", "app/glossa/interpreter.py", "app/glossa/lexer.py", "app/glossa/parser.py"]

# (αρχείο, νέο αρχείο, imports, ονόματα που κρατάμε· None = ό,τι υπάρχει πριν από το πρώτο import του PySide6)
PARTS = [
    ("app/algolab.py", "app/lab.py", "import random\nfrom dataclasses import dataclass\n\n"
                                     "from .glossa import GlossaError, InputRequest, Interpreter, StepEvent, parse\n"
                                     "from .markers import _INPUT_RE, _norm\n",
     ["_HEAD", "_PRINT", "_BUBBLE", "_SELECTION", "_INSERTION", "_SEARCH_TAIL", "_LINEAR", "_BINARY", "_BUBBLE_FLAG", "_MINMAX",
      "_ABOVE_AVG", "_REVERSE", "_MERGE", "_PARALLEL", "_ROWS2D", "NAMES", "merge_m", "_gen_merge", "_gen_parallel", "_gen_rows2d",
      "Algo", "ALGOS", "LIBRARY_GROUPS", "KIND_ICON", "ALGO_BY_ID", "DATA_KINDS", "KEY_MODES", "make_data", "make_inputs",
      "set_auto_inputs", "measure", "METRICS"]),
    ("app/algolab.py", "app/markers.py", "import re\nimport unicodedata\nfrom dataclasses import dataclass\n",
     ["_norm", "_INPUT_RE", "_REGION_RE", "auto_inputs", "Region", "regions", "eval_bound"]),
    ("app/arrayview.py", "app/arrays.py", "from .glossa import GlossaError\nfrom .glossa import ast as A\n"
                                          "from .glossa.interpreter import Interpreter\n",
                         ["ArrayInsight", "changed_positions"]),
    ("app/randinput.py", "app/randinput.py", "", None),
    ("app/theme.py", "app/colors.py", "", ["UI_LIGHT", "UI_DARK", "SHAPES_LIGHT", "SHAPES_DARK"]),
    ("app/flowchart.py", "app/flowchart.py",
                         "from qtlite import (QBrush, QColor, QFont, QFontMetricsF, QGraphicsScene, QPainterPath, QPen, QPointF,\n"
                         "                    QPolygonF, QRectF, Qt, theme)\n\n"
                         "from .glossa import ast as A\nfrom .glossa.flowtext import SYMBOL, expr_text, target_text\n"
                         "from .keywords import alg_spell\n",
                         ["GAP", "SIDE", "JOIN", "MAX_TEXT", "HIGHLIGHT", "HIGHLIGHT_DARK", "highlight_color", "LABELS",
                          "LAYOUTS", "LAYOUT", "set_layout", "set_labels", "Ctx", "Frag", "Box", "Diamond", "Seq", "IfFrag",
                          "ChainFrag", "WhileFrag", "RepeatFrag", "Builder", "render"]),
]


# Το εγχειρίδιο των Windows αναφέρει και εργαλεία που η online έκδοση δεν έχει (ή τα ανοίγει αλλιώς).
# Αν κάποια φράση δεν βρεθεί πια, το πρόγραμμα σταματά για να ξαναδούμε τη λίστα.
MANUAL_CHANGES = [
    (" Στο Glossa++: **Ctrl+Shift+F** τις διορθώνει αυτόματα.", " Στο Glossa++ μπαίνουν αυτόματα καθώς γράφεις."),
    (" Ο αυτόματος έλεγχος ασκήσεων αγνοεί αυτά τα μηνύματα.", ""),
    ("- **Ctrl+Shift+N**: νέος αλγόριθμος.", "- Νέος αλγόριθμος: κουμπί «Νέο» → «Νέος αλγόριθμος»."),
    (", **F6** λειτουργία πρόβλεψης.", "."),
    ("- Πίνακας τιμών (δεξιά) και **F9** για πίνακες.", "- Καρτέλα «Πίνακας τιμών» (δεξιά) και **F9** για πίνακες."),
    ("| ΓΡΑΨΕ x; | ΓΡΑΨΕ x | η ΓΛΩΣΣΑ δεν χρησιμοποιεί «;» |\n", ""),
]


# Παραδείγματα που υπάρχουν μόνο online (δεν τα έχει ο φάκελος των Windows).
ONLINE_EXAMPLES = ["tyxaies_times.glo"]

# Ό,τι υπάρχει μόνο online: μπαίνει στο τέλος της σελίδας.
MANUAL_ADDITIONS = {
    "io": """
## Τυχαίες τιμές
Με το «🎲 Τυχαίες τιμές» οι ΔΙΑΒΑΣΕ παίρνουν μόνες τους τιμές, ανάλογα με τον τύπο και το όνομα κάθε μεταβλητής. Με μια γραμμή-σχόλιο ορίζεις εσύ τι τιμές θέλεις:
```
! Τυχαία: ΒΑΘΜΟΣ 1..100, ΦΥΛΟ Α/Κ, Χ επώνυμο
```

- **Όρια:** `ΒΑΘΜΟΣ 1..100`, από 1 έως και 100, ή `ΥΨΟΣ 1.50..2.10` για δεκαδικούς.
- **Πίνακες:** γράφεις μόνο το όνομα, χωρίς αγκύλες, και ισχύει για όλα τα κελιά. Για τους πίνακες `ΟΝ[30]` και `ΒΑΘΜΟΣ[30, 5]` γράφεις `! Τυχαία: ΟΝ επώνυμο, ΒΑΘΜΟΣ 1..100`.
- **Επιλογές:** `ΟΝΟΜΑ ΜΑΡΙΑ/ΝΙΚΟΣ/ΕΛΕΝΗ`, μία από αυτές κάθε φορά.
- **Έτοιμη κατηγορία:** όνομα, επώνυμο, ονοματεπώνυμο, πόλη, ομάδα, προϊόν, μήνας, ημέρα, χρώμα.
- Όποια μεταβλητή δεν αναφέρεται, παίρνει τις συνηθισμένες τιμές. Σε άλλους διερμηνευτές η γραμμή είναι απλό σχόλιο.
- Το κουμπί «?» δίπλα στο «🎲 Τυχαίες τιμές» ετοιμάζει τη γραμμή για το πρόγραμμά σου.""",
}


def source_of(text: str, node) -> str:
    start = min([node.lineno] + [d.lineno for d in getattr(node, "decorator_list", [])])
    return "\n".join(text.split("\n")[start - 1:node.end_lineno])


def names_of(node) -> set:
    if isinstance(node, (ast.FunctionDef, ast.ClassDef)):
        return {node.name}
    if isinstance(node, ast.Assign):
        return {n.id for t in node.targets for n in ast.walk(t) if isinstance(n, ast.Name)}
    return set()


def is_qt(node) -> bool:
    return isinstance(node, ast.ImportFrom) and (node.module or "").startswith("PySide6")


def extract(text: str, names) -> str:
    out, missing = [], set(names or [])
    for node in ast.parse(text).body:
        if names is None:
            if is_qt(node):
                break
            out.append(source_of(text, node))
        elif names_of(node) & set(names):
            missing -= names_of(node)
            out.append(source_of(text, node))
    if missing:
        raise SystemExit(f"Δεν βρέθηκαν: {', '.join(sorted(missing))} — άλλαξε κάτι στην έκδοση Windows· δες το PARTS.")
    return "\n\n\n".join(out) + "\n"


def language(src: Path) -> dict:
    """Λέξεις, συμπλήρωση και παλέτα, όπως ακριβώς τις ορίζει η έκδοση Windows."""
    sys.path.insert(0, str(OUT))
    from app import APP_AUTHOR, VERSION, keywords as k
    scope = {"normalize": k.normalize, "alg_spell": k.alg_spell, "ALG_KEYWORDS": k.ALG_KEYWORDS,
             "ALG_SPELLING": k.ALG_SPELLING, "BUILTINS": k.BUILTINS, "CONSTANTS": k.CONSTANTS,
             "KEYWORDS": k.KEYWORDS, "TYPES": k.TYPES, "WORD_OPERATORS": k.WORD_OPERATORS}
    comp = extract((src / "app/completion.py").read_text("utf-8"),
                   ["Candidate", "BUILTIN_HELP", "SNIPPETS", "ALG_SNIPPETS", "static_candidates", "_alg_candidates"])
    exec("from dataclasses import dataclass\n" + comp, scope)
    pal = {}
    text = (src / "app/palette.py").read_text("utf-8")
    exec(extract(text, ["G", "GROUPS", "INLINE_GROUPS"]), pal)

    def cands(algorithm):
        return [{"label": c.label, "key": c.key, "insert": c.insert, "kind": c.kind}
                for c in scope["static_candidates"](True, algorithm)]
    return {
        "version": VERSION, "author": APP_AUTHOR,
        "keywords": sorted(k.KEYWORDS), "algKeywords": sorted(k.ALG_KEYWORDS), "gotoWords": sorted(k.GOTO_WORDS),
        "types": sorted(k.TYPES), "wordOperators": sorted(k.WORD_OPERATORS), "constants": sorted(k.CONSTANTS),
        "builtins": sorted(k.BUILTINS), "algSpelling": k.ALG_SPELLING,
        "indentEquals": sorted(k.INDENT_IF_EQUALS), "indentStarts": list(k.INDENT_IF_STARTS),
        "indentEnds": list(k.INDENT_IF_ENDS),
        "completions": {"glossa": cands(False), "alg": cands(True)},
        "palette": [{"group": g, "inline": g in pal["INLINE_GROUPS"],
                     "items": [{"label": i[0], "template": i[1], "help": i[2], "word": i[3], "mode": i[4]} for i in items]}
                    for g, items in pal["GROUPS"]],
    }


def manual(src: Path):
    """(σελίδες του εγχειριδίου, λέξη -> σελίδα)"""
    scope = {}
    exec(extract((src / "app/manual.py").read_text("utf-8"), ["PAGES", "KEYWORD_PAGE"]), scope)
    pages = [{"id": i, "section": s, "title": t, "text": text.strip("\n")} for i, s, t, text in scope["PAGES"]]
    for old, new in MANUAL_CHANGES:
        found = [p for p in pages if old in p["text"]]
        if len(found) != 1:
            raise SystemExit(f"Στο εγχειρίδιο άλλαξε η φράση «{old.strip()}»· δες το MANUAL_CHANGES.")
        found[0]["text"] = found[0]["text"].replace(old, new)
    for page_id, more in MANUAL_ADDITIONS.items():
        next(p for p in pages if p["id"] == page_id)["text"] += "\n" + more
    return pages, scope["KEYWORD_PAGE"]


def title_of(code: str) -> str:
    return code.split("\n", 1)[0].split(None, 1)[1].strip().replace("_", " ")


def main():
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    src = Path(sys.argv[1])
    if not (src / "app" / "glossa" / "interpreter.py").is_file():
        raise SystemExit(f"Ο φάκελος {src} δεν μοιάζει με το GlossaPlusPlus.")
    # πρώτα διαβάζονται όλα· αν λείπει κάτι, δεν αλλάζει τίποτα εδώ
    files = {rel: (src / rel).read_text("utf-8") for rel in COPY}
    for rel, new, imports, names in PARTS:
        files[new] = (f'"""Απόσπασμα από το {rel} της έκδοσης Windows (tools/sync_core.py)."""\n{imports}\n\n'
                      + extract((src / rel).read_text("utf-8"), names))
    shutil.rmtree(OUT / "app", ignore_errors=True)
    for rel, text in files.items():
        p = OUT / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, "utf-8", newline="\n")

    lang = language(src)
    pages, lang["manualWords"] = manual(src)
    ex_dir = HERE / "examples"
    ex_dir.mkdir(exist_ok=True)
    lang["examples"] = []
    for f in sorted((src / "examples").iterdir()):
        if f.suffix.lower() not in (".glo", ".alg"):
            continue
        data = f.read_bytes()
        try:
            code = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            code = data.decode("cp1253")
        code = code.replace("\r\n", "\n")
        (ex_dir / f.name).write_text(code, "utf-8", newline="\n")
        lang["examples"].append({"file": f.name, "title": title_of(code), "algorithm": f.suffix.lower() == ".alg"})
    for name in ONLINE_EXAMPLES:
        lang["examples"].append({"file": name, "title": title_of((ex_dir / name).read_text("utf-8")), "algorithm": False})
    (HERE / "data").mkdir(exist_ok=True)
    (HERE / "data" / "language.json").write_text(json.dumps(lang, ensure_ascii=False, indent=1), "utf-8", newline="\n")
    (HERE / "data" / "manual.json").write_text(json.dumps(pages, ensure_ascii=False, indent=1), "utf-8", newline="\n")
    icons = {}
    exec(extract((src / "app/sketch_icons.py").read_text("utf-8"), ["SVG"]), icons)
    # INK/BG: το χρώμα γραμμάτων και φόντου του θέματος
    icons = {k: " ".join(v.replace("INK", "currentColor").replace("BG", "var(--surface)").split()) for k, v in icons["SVG"].items()}
    (HERE / "data" / "sketch-icons.json").write_text(json.dumps(icons, ensure_ascii=False, indent=1), "utf-8", newline="\n")
    listing = ["bridge.py", "qtlite.py", "randspec.py", *sorted(files)]
    (OUT / "files.json").write_text(json.dumps(listing, indent=1), "utf-8", newline="\n")
    print(f"Έτοιμο: Glossa++ {lang['version']}, {len(files)} αρχεία, {len(lang['examples'])} παραδείγματα.")


if __name__ == "__main__":
    main()
