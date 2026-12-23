"""Στατικός έλεγχος προγράμματος ΠΡΙΝ την εκτέλεση.

Βρίσκει ΟΛΑ τα λάθη (όχι μόνο το πρώτο) και δίνει προειδοποιήσεις για
συνηθισμένα «παιδικά» λάθη: μεταβλητές χωρίς αρχική τιμή, πιθανοί
ατέρμονοι βρόχοι, ΓΙΑ που δεν εκτελείται ποτέ κ.ά.
"""
from dataclasses import dataclass

from . import ast as A
from ..keywords import BLOCK_NAMES, latin_hint

NUMERIC = ("ΑΚΕΡΑΙΑ", "ΠΡΑΓΜΑΤΙΚΗ")
BUILTIN_NAMES = {"Α_Μ", "Α_Τ", "Τ_Ρ", "ΗΜ", "ΣΥΝ", "ΕΦ", "ΛΟΓ", "Ε"}
REL = {"=", "<>", "<", ">", "<=", ">="}


@dataclass
class Diagnostic:
    line: int
    severity: str   # "error" ή "warning"
    message: str


@dataclass
class Symbol:
    text: str
    kind: str          # var, const, result
    vtype: str | None
    is_array: bool
    ndims: int
    line: int
    is_param: bool = False
    used: bool = False
    assigned: bool = False
    value: object = None        # γνωστή τιμή σταθεράς
    dim_sizes: tuple | None = None


def analyze(program: A.Program) -> list[Diagnostic]:
    a = Analyzer(program)
    a.run()
    seen, out = set(), []
    for d in sorted(a.diags, key=lambda d: (d.line, d.severity != "error")):
        key = (d.line, d.message)
        if key not in seen:
            seen.add(key)
            out.append(d)
    return out


class Analyzer:
    def __init__(self, program: A.Program):
        self.program = program
        self.diags: list[Diagnostic] = []
        self.called: set[str] = set()

    def error(self, line, msg):
        self.diags.append(Diagnostic(line, "error", msg))

    def warn(self, line, msg):
        self.diags.append(Diagnostic(line, "warning", msg))

    # ================= ανά τμήμα =================
    def run(self):
        self.check_block(self.program.main)
        for sub in self.program.subprograms.values():
            self.check_block(sub)
        for name, sub in self.program.subprograms.items():
            if name not in self.called:
                self.warn(sub.line, f"Η {BLOCK_NAMES[sub.kind][0]} {sub.text} δεν καλείται πουθενά.")

    def check_block(self, block: A.Block):
        self.block = block
        self.scope: dict[str, Symbol] = {}
        self.warned_unset: set[str] = set()
        self.loops: dict[str, tuple] = {}   # ενεργοί μετρητές ΓΙΑ -> (από, μέχρι)
        self.warned_bounds: set = set()

        for word, line in getattr(block, "empty_types", []):
            self.warn(line, f"Στο «{word}:» δεν έχει δηλωθεί καμία μεταβλητή. Συμπλήρωσε μεταβλητές "
                            f"ή σβήσε τη γραμμή.")
        for c in block.consts:
            t = self.expr_type(c.expr, set(), mark_use=False)
            self.scope[c.name] = Symbol(c.text, "const", t, False, 0, c.line, assigned=True,
                                        value=self.literal(c.expr))
        for d in block.vars:
            for e in d.dims:
                t = self.expr_type(e, set(), mark_use=True)
                if isinstance(e, A.Num) and not isinstance(e.value, int):
                    self.error(d.line, f"Η διάσταση του πίνακα {d.text} πρέπει να είναι ακέραιος αριθμός.")
                elif t not in (None, "ΑΚΕΡΑΙΑ"):
                    self.error(d.line, f"Η διάσταση του πίνακα {d.text} πρέπει να είναι ακέραια (αριθμός ή σταθερά).")
                elif isinstance(e, A.Name) and e.name in self.scope and self.scope[e.name].kind != "const":
                    self.error(d.line, f"Η διάσταση του πίνακα {d.text} πρέπει να είναι αριθμός ή ΣΤΑΘΕΡΑ, "
                                       f"όχι μεταβλητή ({e.text}).")
            sizes = tuple(self.literal(e) for e in d.dims) if d.dims else None
            self.scope[d.name] = Symbol(d.text, "var", d.vtype, bool(d.dims), len(d.dims), d.line,
                                        dim_sizes=sizes)

        if self.program.algorithm:
            # Αλγόριθμοι: δεν υπάρχουν δηλώσεις — μεταβλητές είναι όσα ονόματα παίρνουν κάπου τιμή
            for name, (text, is_array, ndims, line) in self._infer_names(block).items():
                self.scope.setdefault(name, Symbol(text, "var", None, is_array, ndims, line))
            for pname, ptext in block.params:
                self.scope.setdefault(pname, Symbol(ptext, "var", None, False, 0, block.line))

        assigned: set[str] = set()
        if block.kind not in ("ΠΡΟΓΡΑΜΜΑ", "ΑΛΓΟΡΙΘΜΟΣ"):
            for pname, ptext in block.params:
                sym = self.scope.get(pname)
                if sym is None:
                    self.error(block.line, f"Η παράμετρος {ptext} πρέπει να δηλωθεί στο τμήμα ΜΕΤΑΒΛΗΤΕΣ "
                                           f"{BLOCK_NAMES[block.kind][1]} {block.text}.")
                    continue
                sym.is_param = True
                sym.assigned = True
                assigned.add(pname)
        if block.kind == "ΣΥΝΑΡΤΗΣΗ":
            if block.name in self.scope and self.program.algorithm:
                del self.scope[block.name]
            if block.name in self.scope:
                self.error(block.line, f"Μην δηλώνεις το όνομα της συνάρτησης {block.text} ως μεταβλητή· "
                                       f"παίρνει αυτόματα τον τύπο {block.return_type}.")
            else:
                self.scope[block.name] = Symbol(block.text, "result", block.return_type, False, 0, block.line)

        if not block.body:
            self.warn(block.line, f"Το τμήμα {block.text} δεν περιέχει καμία εντολή.")
        from .parser import _nested
        self.label_lines: dict[str, int] = {}

        def labels(stmts):
            for st in stmts:
                if type(st) is A.Label:
                    self.label_lines[st.name] = st.line
                for b in _nested(st):
                    labels(b)
        labels(block.body)
        self.walk(block.body, assigned)

        # Αχρησιμοποίητα ονόματα
        for sym in self.scope.values():
            if sym.kind == "result":
                if not sym.assigned:
                    self.error(block.end_line or block.line,
                               f"Η συνάρτηση {sym.text} δεν παίρνει πουθενά τιμή. "
                               f"Πρόσθεσε μια εντολή {sym.text} <- ... για να επιστρέψει αποτέλεσμα.")
                continue
            if sym.is_param:
                continue
            what = "σταθερά" if sym.kind == "const" else ("ο πίνακας" if sym.is_array else "η μεταβλητή")
            if not sym.used and not sym.assigned:
                self.warn(sym.line, f"{what.capitalize()} {sym.text} δηλώθηκε αλλά δεν χρησιμοποιείται πουθενά.")
            elif sym.kind == "var" and sym.assigned and not sym.used:
                self.warn(sym.line, f"{what.capitalize()} {sym.text} παίρνει τιμή, αλλά δεν χρησιμοποιείται πουθενά "
                                    f"(ούτε τυπώνεται). Μήπως ξέχασες κάποιο ΓΡΑΨΕ;")

    def _infer_names(self, block) -> dict:
        found: dict = {}

        def add(t, line):
            if isinstance(t, (A.Name, A.Index)) and t.name != block.name and t.name not in found:
                is_arr = isinstance(t, A.Index)
                found[t.name] = (t.text, is_arr, len(t.indices) if is_arr else 0, line)

        def walk(stmts):
            for st in stmts:
                k = type(st)
                if k is A.Assign:
                    add(st.target, st.line)
                elif k is A.Read:
                    for tg in st.targets:
                        add(tg, st.line)
                elif k is A.Swap:
                    add(st.a, st.line)
                    add(st.b, st.line)
                elif k is A.For:
                    add(st.var, st.line)
                    walk(st.body)
                elif k is A.CallProc:
                    for a in st.args:
                        add(a, st.line)
                elif k is A.If:
                    for _, b, _ in st.branches:
                        walk(b)
                    walk(st.else_body or [])
                elif k is A.Select:
                    for c in st.cases:
                        walk(c.body)
                elif k in (A.While, A.Repeat):
                    walk(st.body)
        walk(block.body)
        # πίνακας που εμφανίζεται με δείκτη μόνο σε ανάγνωση αλλά έχει πάρει τιμή ως όλος (π.χ. παράμετρος)
        return found

    # ================= εντολές =================
    # `da` = σύνολο μεταβλητών που σίγουρα έχουν πάρει τιμή σε αυτό το σημείο
    def walk(self, stmts, da: set) -> set:
        da = set(da)
        for s in stmts:
            da = self.stmt(s, da)
        return da

    def stmt(self, s, da: set) -> set:
        t = type(s)
        if t is A.Label:
            return da
        if t is A.Goto:
            target = self.label_lines.get(s.label, s.line)
            how = ("Ένα άλμα προς τα πίσω είναι στην ουσία βρόχος: γράψ' το με ΟΣΟ … ΕΠΑΝΑΛΑΒΕ ή "
                   "ΑΡΧΗ_ΕΠΑΝΑΛΗΨΗΣ … ΜΕΧΡΙΣ_ΟΤΟΥ." if target <= s.line else
                   "Ένα άλμα προς τα εμπρός παρακάμπτει εντολές: γράψ' το με ΑΝ … ΤΟΤΕ … ΑΛΛΙΩΣ, "
                   "ή με τη συνθήκη του βρόχου αν βγαίνει από βρόχο.")
            self.warn(s.line, f"Η ΠΗΓΑΙΝΕ_ΣΤΗΝ (GOTO) δεν υπάρχει στη ΓΛΩΣΣΑ του βιβλίου· ο δομημένος "
                              f"προγραμματισμός την αποφεύγει γιατί κάνει τη ροή δύσκολη στην παρακολούθηση. {how}")
            return da
        if t is A.Assign:
            et = self.expr_type(s.expr, da)
            tt = self.target(s.target, da, s.line)
            if tt:
                self.check_assign(tt, et, s.target, s.expr, s.line)
            return da | self.assigned_name(s.target)

        if t is A.Swap:
            types = [self.expr_type(x, da) for x in (s.a, s.b)]       # πρέπει να έχουν ήδη τιμή
            tt = [self.target(x, da, s.line) for x in (s.a, s.b)]
            a, b = (types[0] or tt[0]), (types[1] or tt[1])
            if a and b and a != b and not (a in NUMERIC and b in NUMERIC):
                self.error(s.line, f"Η Αντιμετάθεσε θέλει δύο μεταβλητές του ίδιου τύπου "
                                   f"({s.a.text}: {a}, {s.b.text}: {b}).")
            return da

        if t is A.Write:
            if not s.items:
                return da
            for e in s.items:
                self.expr_type(e, da)
            return da

        if t is A.Read:
            for tg in s.targets:
                sym = self.scope.get(tg.name)
                tt = self.target(tg, da, s.line)
                if sym and sym.is_array and isinstance(tg, A.Name):
                    self.error(s.line, f"Δεν μπορείς να διαβάσεις ολόκληρο τον πίνακα {sym.text}· "
                                       f"διάβασε τα στοιχεία ένα-ένα, π.χ. ΔΙΑΒΑΣΕ {sym.text}[i] μέσα σε ΓΙΑ.")
                if tt == "ΛΟΓΙΚΗ":
                    self.error(s.line, "Η ΔΙΑΒΑΣΕ δεν μπορεί να διαβάσει λογική μεταβλητή.")
                da = da | self.assigned_name(tg)
            return da

        if t is A.If:
            results = []
            for cond, body, line in s.branches:
                self.cond(cond, da, "ΑΝ")
                if not body:
                    self.warn(line, "Ο κλάδος του ΑΝ δεν περιέχει καμία εντολή.")
                results.append(self.walk(body, da))
            if s.else_body is not None:
                results.append(self.walk(s.else_body, da))
                return set.intersection(*results)
            return da

        if t is A.Select:
            st = self.expr_type(s.expr, da)
            results = []
            for case in s.cases:
                for item in case.items or []:
                    for e in item[1:]:
                        if isinstance(e, str):
                            continue
                        ct = self.expr_type(e, da)
                        if st and ct and not self.comparable(st, ct):
                            self.error(case.line, f"Η ΠΕΡΙΠΤΩΣΗ συγκρίνει {ct} με την έκφραση του ΕΠΙΛΕΞΕ που είναι {st}.")
                results.append(self.walk(case.body, da))
            if any(c.items is None for c in s.cases):
                return set.intersection(*results)
            return da

        if t is A.For:
            sym = None
            if not isinstance(s.var, A.Name):
                self.error(s.line, "Ο μετρητής της ΓΙΑ πρέπει να είναι απλή μεταβλητή (όχι στοιχείο πίνακα).")
            else:
                sym = self.lookup(s.var.name, s.var.text, s.line)
                if sym:
                    if sym.kind == "const":
                        self.error(s.line, f"Το {sym.text} είναι σταθερά και δεν μπορεί να είναι μετρητής.")
                    elif sym.is_array or (sym.vtype is not None and sym.vtype not in NUMERIC):
                        self.error(s.line, f"Ο μετρητής {sym.text} της ΓΙΑ πρέπει να είναι αριθμητική μεταβλητή.")
                    sym.assigned = True
                    sym.used = True
            types = [self.expr_type(e, da) for e in (s.start, s.end, s.step) if e is not None]
            for e, et in zip([x for x in (s.start, s.end, s.step) if x is not None], types):
                if et and et not in NUMERIC:
                    self.error(s.line, f"Τα όρια και το βήμα της ΓΙΑ πρέπει να είναι αριθμοί.")
                elif sym and sym.vtype == "ΑΚΕΡΑΙΑ" and et == "ΠΡΑΓΜΑΤΙΚΗ":
                    self.error(s.line, f"Ο μετρητής {sym.text} είναι ΑΚΕΡΑΙΑ, αλλά κάποιο όριο ή το βήμα είναι πραγματικό.")
            self.check_for_direction(s)
            if sym and isinstance(s.var, A.Name):
                if s.var.name in self.modified_in(s.body):
                    self.warn(s.line, f"Μέσα στη ΓΙΑ αλλάζεις τον μετρητή {sym.text}. Αυτό αλλάζει τον αριθμό των "
                                      f"επαναλήψεων και θεωρείται κακή πρακτική· αν χρειάζεσαι κάτι τέτοιο, χρησιμοποίησε ΟΣΟ.")
            if not s.body:
                self.warn(s.line, "Η ΓΙΑ δεν περιέχει καμία εντολή.")
            inner = da | ({s.var.name} if isinstance(s.var, A.Name) else set())
            lo, hi = self.literal(s.start), self.literal(s.end)
            step_v = 1 if s.step is None else self.literal(s.step)
            tracked = (isinstance(s.var, A.Name) and lo is not None and hi is not None
                       and isinstance(step_v, (int, float)) and step_v != 0)
            if tracked:
                if step_v < 0:
                    lo, hi = hi, lo
                self.loops[s.var.name] = (lo, hi)
            self.walk(s.body, inner)
            if tracked:
                self.loops.pop(s.var.name, None)
            return inner   # ο μετρητής έχει τιμή και μετά τον βρόχο

        if t is A.While:
            self.cond(s.cond, da, "ΟΣΟ")
            self.check_infinite(s.cond, s.body, s.line, "ΟΣΟ")
            self.walk(s.body, da)
            return da   # το σώμα μπορεί να μην εκτελεστεί καθόλου

        if t is A.Repeat:
            after = self.walk(s.body, da)
            self.cond(s.cond, after, "ΜΕΧΡΙΣ_ΟΤΟΥ")
            self.check_infinite(s.cond, s.body, s.end_line, "ΑΡΧΗ_ΕΠΑΝΑΛΗΨΗΣ")
            return after

        if t is A.CallProc:
            sub = self.program.subprograms.get(s.name)
            if sub is None:
                self.error(s.line, f"Δεν υπάρχει διαδικασία με όνομα «{s.text}».")
            elif sub.kind != "ΔΙΑΔΙΚΑΣΙΑ":
                self.error(s.line, f"Η {s.text} είναι ΣΥΝΑΡΤΗΣΗ· χρησιμοποίησέ τη μέσα σε έκφραση "
                                   f"(π.χ. Χ <- {s.text}(...)), όχι με ΚΑΛΕΣΕ.")
            else:
                self.called.add(s.name)
                if len(s.args) != len(sub.params):
                    self.error(s.line, f"Η διαδικασία {s.text} περιμένει {len(sub.params)} παραμέτρους, "
                                       f"αλλά δόθηκαν {len(s.args)}.")
            for arg in s.args:
                if isinstance(arg, A.Name):
                    sym = self.lookup(arg.name, arg.text, s.line)
                    if sym:
                        sym.used = True
                        if sym.kind != "const":
                            sym.assigned = True
                            da = da | {arg.name}
                else:
                    self.expr_type(arg, da)
                    if isinstance(arg, A.Index):
                        sym = self.scope.get(arg.name)
                        if sym:
                            sym.assigned = True
            return da

        return da

    # ---------- βοηθητικά εντολών ----------
    def target(self, tg, da, line) -> str | None:
        sym = self.lookup(tg.name, tg.text, line)
        if sym is None:
            return None
        if sym.kind == "const":
            self.error(line, f"Το {sym.text} είναι σταθερά· η τιμή του δεν μπορεί να αλλάξει.")
            return None
        if isinstance(tg, A.Index):
            self.check_indices(tg, sym, da)
        elif sym.is_array:
            self.error(line, f"Το {sym.text} είναι πίνακας· για να δώσεις τιμή χρειάζεται δείκτης, π.χ. {sym.text}[1] <- ...")
            return None
        sym.assigned = True
        return sym.vtype

    def assigned_name(self, tg) -> set:
        sym = self.scope.get(tg.name)
        if isinstance(tg, A.Name) and sym and not sym.is_array:
            return {tg.name}
        return set()

    def check_assign(self, tt, et, target, expr, line):
        if et is None or tt is None:
            return
        name = target.text
        if tt == "ΑΚΕΡΑΙΑ" and et == "ΠΡΑΓΜΑΤΙΚΗ":
            hint = ""
            if self.contains_op(expr, "/"):
                hint = " Η διαίρεση «/» δίνει πάντα πραγματικό αποτέλεσμα· για ακέραιο πηλίκο χρησιμοποίησε DIV."
            else:
                hint = " Δήλωσέ την στις ΠΡΑΓΜΑΤΙΚΕΣ ή κράτα το ακέραιο μέρος με Α_Μ(...)."
            self.error(line, f"Η {name} είναι ΑΚΕΡΑΙΑ, αλλά της δίνεις πραγματική τιμή.{hint}")
        elif tt == "ΠΡΑΓΜΑΤΙΚΗ" and et in NUMERIC:
            return
        elif tt != et:
            self.error(line, f"Ασυμβατότητα τύπων: η {name} είναι {tt}, αλλά η έκφραση δίνει {et}.")

    def cond(self, e, da, where):
        t = self.expr_type(e, da)
        if t and t != "ΛΟΓΙΚΗ":
            self.error(e.line, f"Η συνθήκη στο {where} πρέπει να είναι λογική έκφραση (π.χ. Χ > 5), "
                               f"αλλά εδώ είναι {t}.")

    def literal(self, e):
        """Η τιμή μιας έκφρασης αν είναι γνωστή πριν την εκτέλεση (αριθμός ή σταθερά)."""
        if isinstance(e, A.Num):
            return e.value
        if isinstance(e, A.Unary) and e.op == "-":
            v = self.literal(e.operand)
            return -v if isinstance(v, (int, float)) else None
        if isinstance(e, A.Name):
            sym = self.scope.get(e.name)
            if sym and sym.kind == "const" and isinstance(sym.value, (int, float)):
                return sym.value
        return None

    def check_for_direction(self, s: A.For):
        lit = self.literal
        a, b = lit(s.start), lit(s.end)
        step = 1 if s.step is None else lit(s.step)
        if a is None or b is None or step is None:
            return
        if step > 0 and a > b:
            self.warn(s.line, f"Η ΓΙΑ δεν θα εκτελεστεί καμία φορά: ξεκινά από {a} που είναι μεγαλύτερο από {b}. "
                              f"Για μέτρηση προς τα κάτω πρόσθεσε ΜΕ_ΒΗΜΑ -1.")
        elif step < 0 and a < b:
            self.warn(s.line, f"Η ΓΙΑ δεν θα εκτελεστεί καμία φορά: με αρνητικό βήμα η αρχή ({a}) "
                              f"πρέπει να είναι μεγαλύτερη ή ίση από το τέλος ({b}).")

    def check_infinite(self, cond, body, line, kind):
        names = self.names_in(cond)
        if self.has_call(cond):
            return
        modified = self.modified_in(body)
        if not names:
            if kind == "ΟΣΟ" and isinstance(cond, A.Bool) and cond.value:
                self.warn(line, "Η συνθήκη ΟΣΟ ΑΛΗΘΗΣ δεν γίνεται ποτέ ψευδής: ο βρόχος δεν θα τελειώσει.")
            return
        if not (names & modified):
            shown = ", ".join(sorted(self.scope[n].text for n in names if n in self.scope)) or "?"
            self.warn(line, f"Πιθανός ατέρμονος βρόχος: καμία από τις μεταβλητές της συνθήκης ({shown}) "
                            f"δεν αλλάζει μέσα στο {kind}, άρα η συνθήκη δεν θα αλλάξει ποτέ.")

    # ================= εκφράσεις =================
    def lookup(self, name, text, line) -> Symbol | None:
        sym = self.scope.get(name)
        if sym is None:
            if name in self.program.subprograms:
                sub = self.program.subprograms[name]
                self.error(line, f"Το «{text}» είναι {BLOCK_NAMES[sub.kind][0]}, όχι μεταβλητή.")
            elif self.program.algorithm:
                self.error(line, f"Το «{text}» δεν παίρνει πουθενά τιμή (με ←, Διάβασε ή Δεδομένα), "
                                 f"άρα δεν μπορεί να χρησιμοποιηθεί. Μήπως είναι ορθογραφικό λάθος;" + latin_hint(text))
            else:
                where = BLOCK_NAMES[self.block.kind][1]
                self.error(line, f"Το «{text}» δεν έχει δηλωθεί. Δήλωσέ το στο τμήμα ΜΕΤΑΒΛΗΤΕΣ "
                                 f"(ή ΣΤΑΘΕΡΕΣ) {where} {self.block.text}." + latin_hint(text))
        return sym

    def check_indices(self, e: A.Index, sym: Symbol, da):
        if not sym.is_array:
            self.error(e.line, f"Το {sym.text} δεν είναι πίνακας, άρα δεν παίρνει δείκτη [ ].")
        elif len(e.indices) != sym.ndims:
            self.error(e.line, f"Ο πίνακας {sym.text} έχει {sym.ndims} διάσταση/εις, αλλά δόθηκαν {len(e.indices)} δείκτες.")
        for pos, i in enumerate(e.indices):
            it = self.expr_type(i, da)
            if it and it != "ΑΚΕΡΑΙΑ":
                self.error(e.line, f"Ο δείκτης του πίνακα {sym.text} πρέπει να είναι ακέραιος, όχι {it}.")
            size = sym.dim_sizes[pos] if sym.dim_sizes and pos < len(sym.dim_sizes) else None
            if not isinstance(size, int):
                continue
            v = self.literal(i)
            if v is not None and not (1 <= v <= size):
                self.error(e.line, f"Ο δείκτης {v} είναι εκτός ορίων: ο πίνακας {sym.text} έχει θέσεις από 1 έως {size}.")
            elif isinstance(i, A.Name) and i.name in self.loops:
                lo, hi = self.loops[i.name]
                key = (e.line, sym.text)
                if (hi > size or lo < 1) and key not in self.warned_bounds:
                    self.warned_bounds.add(key)
                    self.warn(e.line, f"Ο μετρητής {i.text} παίρνει τιμές από {lo} έως {hi}, αλλά ο πίνακας "
                                      f"{sym.text} έχει θέσεις από 1 έως {size}. Θα βγει εκτός ορίων!")

    def expr_type(self, e, da, mark_use=True) -> str | None:
        """Επιστρέφει τον τύπο της έκφρασης (ή None αν δεν είναι γνωστός)."""
        t = type(e)
        if t is A.Num:
            return "ΑΚΕΡΑΙΑ" if isinstance(e.value, int) else "ΠΡΑΓΜΑΤΙΚΗ"
        if t is A.Str:
            return "ΧΑΡΑΚΤΗΡΑΣ"
        if t is A.Bool:
            return "ΛΟΓΙΚΗ"

        if t is A.Name:
            sym = self.lookup(e.name, e.text, e.line)
            if sym is None:
                return None
            if mark_use:
                sym.used = True
            if sym.is_array:
                self.error(e.line, f"Το {sym.text} είναι πίνακας· χρησιμοποίησε ένα στοιχείο του, π.χ. {sym.text}[1].")
                return None
            if (sym.kind in ("var", "result") and e.name not in da and e.name not in self.warned_unset
                    and self.block is not None):
                self.warned_unset.add(e.name)
                if sym.kind == "result":
                    self.warn(e.line, f"Διαβάζεις την τιμή της συνάρτησης {sym.text} πριν της δώσεις τιμή.")
                else:
                    init = {"ΧΑΡΑΚΤΗΡΑΣ": "''", "ΛΟΓΙΚΗ": "ΨΕΥΔΗΣ"}.get(sym.vtype, "0")
                    self.warn(e.line, f"Η μεταβλητή {sym.text} ίσως χρησιμοποιείται χωρίς αρχική τιμή. "
                                      f"Μήπως ξέχασες κάτι σαν {sym.text} <- {init} ή ΔΙΑΒΑΣΕ {sym.text} πιο πάνω;")
            return sym.vtype

        if t is A.Index:
            sym = self.lookup(e.name, e.text, e.line)
            if sym is None:
                for i in e.indices:
                    self.expr_type(i, da)
                return None
            if mark_use:
                sym.used = True
            self.check_indices(e, sym, da)
            return sym.vtype

        if t is A.Call:
            sub = self.program.subprograms.get(e.name)
            argt = [self.expr_type(a, da) if not (isinstance(a, A.Name) and self.is_array_name(a))
                    else self.mark_array_arg(a) for a in e.args]
            if sub is not None:
                if sub.kind != "ΣΥΝΑΡΤΗΣΗ":
                    self.error(e.line, f"Η {e.text} είναι ΔΙΑΔΙΚΑΣΙΑ· καλείται με ΚΑΛΕΣΕ {e.text}(...) "
                                       f"και όχι μέσα σε έκφραση.")
                    return None
                if sub is not self.block:
                    self.called.add(e.name)
                else:
                    self.called.add(e.name)  # αναδρομή
                if len(e.args) != len(sub.params):
                    self.error(e.line, f"Η συνάρτηση {e.text} περιμένει {len(sub.params)} παραμέτρους, "
                                       f"αλλά δόθηκαν {len(e.args)}.")
                return sub.return_type
            if e.name in BUILTIN_NAMES:
                if len(e.args) != 1:
                    self.error(e.line, f"Η {e.text} δέχεται ακριβώς ένα όρισμα.")
                    return None
                if argt[0] and argt[0] not in NUMERIC:
                    self.error(e.line, f"Η {e.text} δέχεται μόνο αριθμό, όχι {argt[0]}.")
                if e.name == "Α_Μ":
                    return "ΑΚΕΡΑΙΑ"
                if e.name == "Α_Τ":
                    return argt[0]
                return "ΠΡΑΓΜΑΤΙΚΗ"
            if e.name in self.scope:
                sym = self.scope[e.name]
                hint = f" Για στοιχείο πίνακα χρησιμοποίησε αγκύλες: {e.text}[...]" if sym.is_array else ""
                self.error(e.line, f"Το {e.text} δεν είναι συνάρτηση.{hint}")
            else:
                self.error(e.line, f"Δεν υπάρχει συνάρτηση με όνομα «{e.text}».")
            return None

        if t is A.Unary:
            ot = self.expr_type(e.operand, da, mark_use)
            if e.op == "ΟΧΙ":
                if ot and ot != "ΛΟΓΙΚΗ":
                    self.error(e.line, f"Το ΟΧΙ εφαρμόζεται μόνο σε λογική τιμή, όχι σε {ot}.")
                return "ΛΟΓΙΚΗ"
            if ot and ot not in NUMERIC:
                self.error(e.line, f"Το πρόσημο «{e.op}» εφαρμόζεται μόνο σε αριθμό.")
                return None
            return ot

        if t is A.Binary:
            lt = self.expr_type(e.left, da, mark_use)
            rt = self.expr_type(e.right, da, mark_use)
            op = e.op
            if op in ("ΚΑΙ", "Η"):
                for side in (lt, rt):
                    if side and side != "ΛΟΓΙΚΗ":
                        self.error(e.line, f"Ο τελεστής {op} συνδέει μόνο συνθήκες (λογικές τιμές), όχι {side}.")
                        break
                return "ΛΟΓΙΚΗ"
            if op in REL:
                if lt and rt and not self.comparable(lt, rt):
                    self.error(e.line, f"Δεν μπορείς να συγκρίνεις {lt} με {rt}.")
                elif lt == "ΛΟΓΙΚΗ" and rt == "ΛΟΓΙΚΗ" and op not in ("=", "<>"):
                    self.error(e.line, "Οι λογικές τιμές συγκρίνονται μόνο με = και <>.")
                return "ΛΟΓΙΚΗ"
            for side in (lt, rt):
                if side and side not in NUMERIC:
                    self.error(e.line, f"Ο τελεστής «{op}» εφαρμόζεται μόνο σε αριθμούς, όχι σε {side}.")
                    return None
            if op == "/":
                return "ΠΡΑΓΜΑΤΙΚΗ"
            if op in ("DIV", "MOD"):
                if "ΠΡΑΓΜΑΤΙΚΗ" in (lt, rt):
                    self.error(e.line, f"Το {op} εφαρμόζεται μόνο σε ακέραιους αριθμούς.")
                return "ΑΚΕΡΑΙΑ"
            if op == "^":
                if lt == rt == "ΑΚΕΡΑΙΑ" and not self.is_negative_literal(e.right):
                    return "ΑΚΕΡΑΙΑ" if isinstance(e.right, A.Num) else None
                return "ΠΡΑΓΜΑΤΙΚΗ" if lt and rt else None
            if lt is None or rt is None:
                return None
            return "ΑΚΕΡΑΙΑ" if lt == rt == "ΑΚΕΡΑΙΑ" else "ΠΡΑΓΜΑΤΙΚΗ"
        return None

    # ---------- μικρά βοηθητικά ----------
    @staticmethod
    def comparable(a, b) -> bool:
        return (a in NUMERIC and b in NUMERIC) or a == b

    @staticmethod
    def is_negative_literal(e) -> bool:
        return isinstance(e, A.Unary) and e.op == "-"

    def is_array_name(self, e: A.Name) -> bool:
        sym = self.scope.get(e.name)
        return bool(sym and sym.is_array)

    def mark_array_arg(self, e: A.Name):
        self.scope[e.name].used = True
        return None

    def contains_op(self, e, op) -> bool:
        if isinstance(e, A.Binary):
            return e.op == op or self.contains_op(e.left, op) or self.contains_op(e.right, op)
        if isinstance(e, A.Unary):
            return self.contains_op(e.operand, op)
        return False

    def names_in(self, e) -> set:
        if isinstance(e, (A.Name, A.Index)):
            out = {e.name}
            for i in getattr(e, "indices", []):
                out |= self.names_in(i)
            return out
        if isinstance(e, A.Binary):
            return self.names_in(e.left) | self.names_in(e.right)
        if isinstance(e, A.Unary):
            return self.names_in(e.operand)
        if isinstance(e, A.Call):
            out = set()
            for a in e.args:
                out |= self.names_in(a)
            return out
        return set()

    def has_call(self, e) -> bool:
        if isinstance(e, A.Call):
            return e.name in self.program.subprograms
        if isinstance(e, A.Binary):
            return self.has_call(e.left) or self.has_call(e.right)
        if isinstance(e, A.Unary):
            return self.has_call(e.operand)
        return False

    def modified_in(self, stmts) -> set:
        """Ονόματα που μπορεί να αλλάξουν μέσα σε μια λίστα εντολών."""
        out = set()
        for s in stmts:
            t = type(s)
            if t is A.Assign:
                out.add(s.target.name)
            elif t is A.Read:
                out |= {tg.name for tg in s.targets}
            elif t is A.Swap:
                out |= {s.a.name, s.b.name}
            elif t is A.For:
                if isinstance(s.var, A.Name):
                    out.add(s.var.name)
                out |= self.modified_in(s.body)
            elif t is A.If:
                for _, body, _ in s.branches:
                    out |= self.modified_in(body)
                if s.else_body:
                    out |= self.modified_in(s.else_body)
            elif t is A.Select:
                for c in s.cases:
                    out |= self.modified_in(c.body)
            elif t in (A.While, A.Repeat):
                out |= self.modified_in(s.body)
            elif t is A.CallProc:
                out |= {a.name for a in s.args if isinstance(a, (A.Name, A.Index))}
        return out
