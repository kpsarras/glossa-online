"""Παιδαγωγική βοήθεια: (α) αναγνώριση συχνών παρανοήσεων στον κώδικα του μαθητή,
(β) βαθμιαίες υποδείξεις για τις ασκήσεις.

Οι παρανοήσεις ανιχνεύονται στο συντακτικό δέντρο, χωρίς εκτέλεση. Είναι «συμβουλές», όχι λάθη:
- strong=True: σχεδόν σίγουρο λάθος σκέψης → εμφανίζεται και στον έλεγχο (F7) / πριν την εκτέλεση,
- strong=False: εμφανίζεται μόνο όταν η λύση μιας άσκησης αποτυγχάνει (για να εξηγήσει το γιατί).
"""
from dataclasses import dataclass

from .glossa import ast as A
from .glossa.flowtext import expr_text, target_text


@dataclass
class Tip:
    line: int
    message: str
    strong: bool = True


# ======================= βοηθητικά =======================
def _names(e) -> set:
    """Απλές μεταβλητές που εμφανίζονται σε μια έκφραση."""
    out = set()
    if isinstance(e, A.Name):
        out.add(e.name)
    elif isinstance(e, A.Index):
        for i in e.indices:
            out |= _names(i)
    elif isinstance(e, A.Binary):
        out |= _names(e.left) | _names(e.right)
    elif isinstance(e, A.Unary):
        out |= _names(e.operand)
    elif isinstance(e, A.Call):
        for a in e.args:
            out |= _names(a)
    return out


def _children(s) -> list[list]:
    """Οι λίστες εντολών μέσα σε μια δομή."""
    if isinstance(s, A.If):
        return [b for _, b, *_ in s.branches] + ([s.else_body] if s.else_body else [])
    if isinstance(s, A.Select):
        return [c.body for c in s.cases]
    if isinstance(s, (A.For, A.While, A.Repeat)):
        return [s.body]
    return []


def _walk(stmts, in_loop=False):
    """(εντολή, είναι μέσα σε επανάληψη) για όλες τις εντολές."""
    for s in stmts:
        yield s, in_loop
        loop = isinstance(s, (A.For, A.While, A.Repeat))
        for body in _children(s):
            yield from _walk(body, in_loop or loop)


def _is_literal(e) -> bool:
    return isinstance(e, (A.Num, A.Str, A.Bool)) or (isinstance(e, A.Unary) and isinstance(e.operand, A.Num))


def _assigns_in(stmts) -> list:
    return [s for s, _ in _walk(stmts) if isinstance(s, A.Assign) and isinstance(s.target, A.Name)]


def _same_level(stmts):
    """Οι εντολές του σώματος ενός βρόχου, μαζί με όσες είναι μέσα σε ΑΝ/ΕΠΙΛΕΞΕ, αλλά ΟΧΙ μέσα σε εσωτερικό βρόχο
    (π.χ. Σ <- 0 στον εξωτερικό βρόχο και Σ <- Σ + … στον εσωτερικό είναι σωστό: άθροισμα ανά γραμμή)."""
    for s in stmts:
        yield s
        if isinstance(s, (A.If, A.Select)):
            for body in _children(s):
                yield from _same_level(body)


def _accumulators(loop) -> dict:
    return {x.target.name: x.target.text for x in _same_level(loop.body)
            if isinstance(x, A.Assign) and isinstance(x.target, A.Name) and x.target.name in _names(x.expr)}


# ======================= παρανοήσεις =======================
def _reset_inside_loop(stmts) -> list[Tip]:
    """Σ <- 0 μέσα στον βρόχο, ενώ στον ίδιο βρόχο Σ <- Σ + …: μηδενίζεται σε κάθε επανάληψη."""
    tips = []
    for s, _ in _walk(stmts):
        if not isinstance(s, (A.For, A.While, A.Repeat)):
            continue
        direct = [x for x in s.body if isinstance(x, A.Assign) and isinstance(x.target, A.Name) and _is_literal(x.expr)]
        accum = _accumulators(s)
        for x in direct:
            if x.target.name in accum:
                tips.append(Tip(x.line, f"Η {x.target.text} παίρνει αρχική τιμή ΜΕΣΑ στην επανάληψη, άρα ξαναρχίζει από "
                                        f"{expr_text(x.expr)} σε κάθε επανάληψη και χάνεται ό,τι μάζεψε. "
                                        f"Μήπως η αρχικοποίηση πρέπει να γίνει πριν από τον βρόχο;"))
    return tips


def _max_from_zero(stmts) -> list[Tip]:
    """max <- 0 και μετά ΑΝ x > max ΤΟΤΕ max <- x: λάθος αν όλες οι τιμές είναι αρνητικές."""
    tips = []
    zero_init = {}
    for s in stmts:          # αρχικοποιήσεις στο «πάνω» επίπεδο
        if isinstance(s, A.Assign) and isinstance(s.target, A.Name) and isinstance(s.expr, A.Num) and s.expr.value == 0:
            zero_init.setdefault(s.target.name, s)
    if not zero_init:
        return tips
    for s, in_loop in _walk(stmts):
        if not (in_loop and isinstance(s, A.If)):
            continue
        for cond, body, *_ in s.branches:
            if not (isinstance(cond, A.Binary) and cond.op in (">", "<", ">=", "<=")):
                continue
            for side in (cond.left, cond.right):
                if isinstance(side, A.Name) and side.name in zero_init:
                    if any(isinstance(x, A.Assign) and isinstance(x.target, A.Name) and x.target.name == side.name
                           for x in body):
                        init = zero_init.pop(side.name)
                        word = "μέγιστο" if (cond.op in (">", ">=")) == (side is cond.right) else "ελάχιστο"
                        tips.append(Tip(init.line, f"Η {init.target.text} (για το {word}) ξεκινά από 0. Αν όλες οι τιμές "
                                                   f"είναι {'αρνητικές' if word == 'μέγιστο' else 'θετικές'}, το "
                                                   f"αποτέλεσμα θα βγει 0, που δεν είναι καν μία από τις τιμές. Καλύτερη "
                                                   f"αρχική τιμή: το πρώτο στοιχείο (ή η πρώτη τιμή που διαβάζεται).",
                                        strong=False))
    return tips


def _swap_without_temp(stmts) -> list[Tip]:
    """α <- β αμέσως μετά β <- α: η αρχική τιμή του α έχει ήδη χαθεί."""
    tips = []
    lists = [stmts] + [b for s, _ in _walk(stmts) for b in _children(s)]
    for body in lists:
        for a, b in zip(body, body[1:]):
            if (isinstance(a, A.Assign) and isinstance(b, A.Assign)
                    and target_text(a.target) == expr_text(b.expr) and expr_text(a.expr) == target_text(b.target)):
                tips.append(Tip(b.line, f"Αντιμετάθεση χωρίς βοηθητική μεταβλητή: μετά το «{target_text(a.target)} ← "
                                        f"{expr_text(a.expr)}» η παλιά τιμή του {target_text(a.target)} έχει χαθεί, οπότε "
                                        f"και οι δύο καταλήγουν ίσες. Χρησιμοποίησε βοηθητική: "
                                        f"temp ← {target_text(a.target)}, {target_text(a.target)} ← {expr_text(a.expr)}, "
                                        f"{expr_text(a.expr)} ← temp."))
    return tips


def _validation_reversed(stmts) -> list[Tip]:
    """ΑΡΧΗ_ΕΠΑΝΑΛΗΨΗΣ ΔΙΑΒΑΣΕ x ΜΕΧΡΙΣ_ΟΤΟΥ x < a Η x > b: σταματά όταν η τιμή είναι ΛΑΘΟΣ."""
    tips = []
    for s, _ in _walk(stmts):
        if not isinstance(s, A.Repeat):
            continue
        read = {t.name for x in s.body if isinstance(x, A.Read) for t in x.targets if isinstance(t, A.Name)}
        c = s.cond
        if (read and isinstance(c, A.Binary) and c.op == "Η"
                and all(isinstance(p, A.Binary) and p.op in ("<", ">") for p in (c.left, c.right))
                and {c.left.op, c.right.op} == {"<", ">"}
                and (_names(c.left) | _names(c.right)) & read):
            tips.append(Tip(s.end_line or s.line,
                            "Η ΜΕΧΡΙΣ_ΟΤΟΥ σταματά ΜΟΛΙΣ η συνθήκη γίνει αληθής. Εδώ η συνθήκη περιγράφει τις λάθος "
                            "τιμές, άρα η επανάληψη σταματά όταν δοθεί λάθος τιμή και συνεχίζει με τις σωστές. Γράψε "
                            "τη συνθήκη για τις σωστές τιμές (με ΚΑΙ, π.χ. x >= 0 ΚΑΙ x <= 20)."))
    return tips


def _print_inside_loop(stmts) -> list[Tip]:
    """Εμφάνιση μιας μεταβλητής που «μαζεύει» τιμές μέσα στον ίδιο βρόχο (μόνο όταν αποτυγχάνει μια άσκηση)."""
    tips = []
    for s, _ in _walk(stmts):
        if not isinstance(s, (A.For, A.While, A.Repeat)):
            continue
        accum = _accumulators(s)
        for x in s.body:
            if isinstance(x, A.Write):
                shown = set().union(*[_names(e) for e in x.items]) if x.items else set()
                hit = [accum[n] for n in shown if n in accum]
                if hit:
                    tips.append(Tip(x.line, f"Η {hit[0]} εμφανίζεται μέσα στην επανάληψη, δηλαδή σε κάθε βήμα. Αν "
                                            f"ζητείται μόνο το τελικό αποτέλεσμα, το ΓΡΑΨΕ πρέπει να μπει μετά το "
                                            f"τέλος της επανάληψης.", strong=False))
    return tips


CHECKS = [_reset_inside_loop, _max_from_zero, _swap_without_temp, _validation_reversed, _print_inside_loop]


def find_tips(program, strong_only: bool = False) -> list[Tip]:
    tips = []
    for block in [program.main, *program.subprograms.values()]:
        for check in CHECKS:
            tips.extend(check(block.body))
    seen, out = set(), []
    for t in sorted(tips, key=lambda t: t.line):
        if (t.line, t.message) not in seen and (t.strong or not strong_only):
            seen.add((t.line, t.message))
            out.append(t)
    return out


# ======================= βαθμιαίες υποδείξεις =======================
def _skeleton(stmts, depth=0, detail=True) -> list[str]:
    """Ο «σκελετός» μιας λύσης: οι δομές (και, με detail, οι εντολές) χωρίς τις εκφράσεις."""
    pad = "    " * depth
    out = []
    pending = 0

    def flush():
        nonlocal pending
        if pending:
            out.append(pad + "…")
            pending = 0

    for s in stmts:
        if isinstance(s, A.Assign):
            if detail:
                out.append(f"{pad}{target_text(s.target)} ← …")
            else:
                pending += 1
            continue
        if isinstance(s, A.Read):
            flush()
            out.append(pad + ("ΔΙΑΒΑΣΕ …" if not detail else "ΔΙΑΒΑΣΕ " + ", ".join(target_text(t) for t in s.targets)))
            continue
        if isinstance(s, A.Write):
            flush()
            out.append(pad + "ΓΡΑΨΕ …")
            continue
        if isinstance(s, A.CallProc):
            flush()
            out.append(f"{pad}ΚΑΛΕΣΕ {s.text}(…)")
            continue
        if isinstance(s, (A.Goto, A.Label)):
            flush()
            out.append(pad + (f"ΠΗΓΑΙΝΕ_ΣΤΗΝ {s.label}" if isinstance(s, A.Goto) else f"{s.name}:"))
            continue
        if isinstance(s, A.Swap):
            flush()
            out.append(f"{pad}Αντιμετάθεσε " + (f"{target_text(s.a)}, {target_text(s.b)}" if detail else "…"))
            continue
        flush()
        if isinstance(s, A.If):
            for k, (cond, body, *_) in enumerate(s.branches):
                out.append(pad + ("ΑΝ … ΤΟΤΕ" if k == 0 else "ΑΛΛΙΩΣ_ΑΝ … ΤΟΤΕ"))
                out += _skeleton(body, depth + 1, detail)
            if s.else_body:
                out.append(pad + "ΑΛΛΙΩΣ")
                out += _skeleton(s.else_body, depth + 1, detail)
            out.append(pad + "ΤΕΛΟΣ_ΑΝ")
        elif isinstance(s, A.Select):
            out.append(pad + "ΕΠΙΛΕΞΕ …")
            for c in s.cases:
                out.append(pad + "    " + ("ΠΕΡΙΠΤΩΣΗ ΑΛΛΙΩΣ" if c.items is None else "ΠΕΡΙΠΤΩΣΗ …"))
                out += _skeleton(c.body, depth + 2, detail)
            out.append(pad + "ΤΕΛΟΣ_ΕΠΙΛΟΓΩΝ")
        elif isinstance(s, A.For):
            out.append(f"{pad}ΓΙΑ {target_text(s.var)} ΑΠΟ … ΜΕΧΡΙ …" + (" ΜΕ_ΒΗΜΑ …" if s.step is not None else ""))
            out += _skeleton(s.body, depth + 1, detail)
            out.append(pad + "ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ")
        elif isinstance(s, A.While):
            out.append(pad + "ΟΣΟ … ΕΠΑΝΑΛΑΒΕ")
            out += _skeleton(s.body, depth + 1, detail)
            out.append(pad + "ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ")
        elif isinstance(s, A.Repeat):
            out.append(pad + "ΑΡΧΗ_ΕΠΑΝΑΛΗΨΗΣ")
            out += _skeleton(s.body, depth + 1, detail)
            out.append(pad + "ΜΕΧΡΙΣ_ΟΤΟΥ …")
    flush()
    return out


STRUCT_WORDS = {"ΓΙΑ": "επανάληψη ΓΙΑ", "ΟΣΟ": "επανάληψη ΟΣΟ", "ΑΡΧΗ_ΕΠΑΝΑΛΗΨΗΣ": "επανάληψη ΜΕΧΡΙΣ_ΟΤΟΥ",
                "ΑΝ": "επιλογή ΑΝ", "ΕΠΙΛΕΞΕ": "ΕΠΙΛΕΞΕ", "ΠΙΝΑΚΑΣ": "πίνακα", "ΣΥΝΑΡΤΗΣΗ": "συνάρτηση",
                "ΔΙΑΔΙΚΑΣΙΑ": "διαδικασία"}


def hint_ladder(ex) -> list[tuple[str, str]]:
    """[(τίτλος, κείμενο)] από το πιο γενικό στο πιο συγκεκριμένο:
    οι υποδείξεις του καθηγητή, μετά «ποιες δομές», μετά ο σκελετός της λύσης. (Η λύση έχει δικό της κουμπί.)"""
    steps = [("Υπόδειξη", h) for h in ex.hints]
    if not ex.solution or ex.kind != "code":
        return steps
    try:
        from .exercises import used_structures
        from .glossa import parse
        prog = parse(ex.solution)
    except Exception:
        return steps
    used = used_structures(prog)
    words = [STRUCT_WORDS[k] for k in STRUCT_WORDS if k in used]
    if words:
        outline = "\n".join(_skeleton(prog.main.body, detail=False))
        steps.append(("Ποιες δομές χρειάζονται",
                      "Μια λύση χρησιμοποιεί: " + ", ".join(words) + ". Η σειρά τους στο κυρίως πρόγραμμα:\n" + outline))
    steps.append(("Ο σκελετός της λύσης",
                  "Όλες οι εντολές μιας λύσης, χωρίς τις εκφράσεις (… = συμπλήρωσε εσύ):\n"
                  + "\n".join(_skeleton(prog.main.body, detail=True))))
    return steps
