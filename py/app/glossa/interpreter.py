"""Εκτελεστής της ΓΛΩΣΣΑΣ.

Η εκτέλεση γίνεται με generator: πριν από κάθε εντολή «σταματά» και
επιστρέφει ένα StepEvent. Έτσι το παράθυρο μπορεί είτε να τρέχει όλο
το πρόγραμμα (χωρίς να «παγώνει»), είτε να προχωρά βήμα-βήμα (φάση 2).
"""
import math
from dataclasses import dataclass

from . import ast as A
from .errors import GlossaRuntimeError
from ..keywords import BLOCK_NAMES, latin_hint, normalize

MAX_CALL_DEPTH = 200


# ================= γεγονότα προς το παράθυρο =================
@dataclass
class StepEvent:
    line: int
    frame: "Frame"


@dataclass
class OutputEvent:
    text: str


@dataclass
class InputRequest:
    name: str      # όνομα μεταβλητής όπως γράφτηκε
    vtype: str
    line: int


class StopProgram(Exception):
    """Ο χρήστης ακύρωσε την είσοδο δεδομένων."""


# ================= μνήμη =================
class Variable:
    __slots__ = ("text", "vtype", "dims", "value", "is_const", "dynamic", "dirty")

    def __init__(self, text, vtype, dims=None, value=None, is_const=False, dynamic=False):
        self.text = text
        # Θέσεις πίνακα που γράφτηκαν από τον τελευταίο έλεγχο του πίνακα τιμών (None = άγνωστο → πλήρης
        # σύγκριση). Έτσι ο πίνακας τιμών δεν συγκρίνει σε κάθε βήμα ολόκληρο πίνακα 500×1000.
        self.dirty = None
        self.vtype = vtype          # None = δυναμικός τύπος (αλγόριθμοι)
        self.dynamic = dynamic      # πίνακας που μεγαλώνει όσο χρειάζεται (αλγόριθμοι)
        self.dims = dims            # None για απλή μεταβλητή, αλλιώς tuple διαστάσεων
        self.is_const = is_const
        if dims:
            size = math.prod(dims)
            self.value = [None] * size
        else:
            self.value = value


def grow(var: Variable, idx: list[int]):
    """Μεγαλώνει δυναμικό πίνακα ώστε να χωράει τη θέση idx (κρατώντας τις παλιές τιμές)."""
    new_dims = tuple(max(a, b) for a, b in zip(var.dims, idx))
    if new_dims == var.dims:
        return
    old_dims, old_vals = var.dims, var.value
    new_vals = [None] * math.prod(new_dims)
    for pos, v in enumerate(old_vals):
        if v is None:
            continue
        rest, coords = pos, []
        for size in reversed(old_dims):
            coords.append(rest % size)
            rest //= size
        coords.reverse()
        np = 0
        for c, size in zip(coords, new_dims):
            np = np * size + c
        new_vals[np] = v
    var.dims, var.value = new_dims, new_vals
    var.dirty = None


class Frame:
    def __init__(self, block: A.Block):
        self.block = block
        self.vars: dict[str, Variable] = {}

    def lookup(self, name: str, text: str, line: int) -> Variable:
        v = self.vars.get(name)
        if v is None:
            raise GlossaRuntimeError(
                f"Το «{text}» δεν έχει δηλωθεί. Δήλωσέ το στο τμήμα ΜΕΤΑΒΛΗΤΕΣ "
                f"(ή ΣΤΑΘΕΡΕΣ) {BLOCK_NAMES[self.block.kind][1]} "
                f"{self.block.text}." + latin_hint(text), line)
        return v


# ================= βοηθητικά τύπων =================
def type_of(value) -> str:
    if isinstance(value, bool):
        return "ΛΟΓΙΚΗ"
    if isinstance(value, int):
        return "ΑΚΕΡΑΙΑ"
    if isinstance(value, float):
        return "ΠΡΑΓΜΑΤΙΚΗ"
    return "ΧΑΡΑΚΤΗΡΑΣ"


def is_number(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


# Πλήθος δεκαδικών για τους πραγματικούς (None = αυτόματα). Ρυθμίζεται από τις Ρυθμίσεις.
DECIMALS: int | None = None


def set_decimals(n: int | None):
    global DECIMALS
    DECIMALS = None if n is None or n < 0 else n


def format_value(v) -> str:
    if isinstance(v, bool):
        return "ΑΛΗΘΗΣ" if v else "ΨΕΥΔΗΣ"
    if isinstance(v, float):
        if DECIMALS is not None:
            return f"{v:.{DECIMALS}f}"
        if v.is_integer() and abs(v) < 1e15:
            return str(int(v))
        return f"{v:.10g}"
    return str(v)


def coerce(var: Variable, value, line: int, target_text: str | None = None):
    """Ελέγχει ότι η τιμή ταιριάζει στον τύπο της μεταβλητής. Το target_text μπορεί να είναι και
    συνάρτηση (υπολογίζεται μόνο αν χρειαστεί για μήνυμα λάθους)."""
    vt = var.vtype
    if vt is None:              # αλγόριθμος: χωρίς δηλωμένο τύπο
        return value
    tv = type(value)            # γρήγορος δρόμος για τη συνηθισμένη περίπτωση
    if tv is int:
        if vt == "ΑΚΕΡΑΙΑ":
            return value
        if vt == "ΠΡΑΓΜΑΤΙΚΗ":
            return float(value)
    elif tv is float and vt == "ΠΡΑΓΜΑΤΙΚΗ":
        return value
    name = (target_text() if callable(target_text) else target_text) or var.text
    got = type_of(value)
    if vt == "ΑΚΕΡΑΙΑ":
        if got == "ΑΚΕΡΑΙΑ":
            return value
        if got == "ΠΡΑΓΜΑΤΙΚΗ":
            raise GlossaRuntimeError(
                f"Η {name} είναι ΑΚΕΡΑΙΑ, αλλά της δίνεις πραγματική τιμή ({format_value(value)}). "
                f"Αν θέλεις ακέραια διαίρεση χρησιμοποίησε DIV, ή κράτα το ακέραιο μέρος με Α_Μ(...).", line)
    elif vt == "ΠΡΑΓΜΑΤΙΚΗ":
        if got in ("ΑΚΕΡΑΙΑ", "ΠΡΑΓΜΑΤΙΚΗ"):
            return float(value)
    elif vt == got:
        return value
    raise GlossaRuntimeError(
        f"Ασυμβατότητα τύπων: η {name} είναι {vt}, αλλά της δίνεις τιμή τύπου {got} ({format_value(value)}).", line)


# ================= ενσωματωμένες συναρτήσεις =================
def _num_arg(fname, v, line):
    if not is_number(v):
        raise GlossaRuntimeError(f"Η {fname} δέχεται μόνο αριθμό.", line)
    return v


def _sqrt(v, line):
    if v < 0:
        raise GlossaRuntimeError(f"Τ_Ρ αρνητικού αριθμού ({format_value(v)}) δεν ορίζεται.", line)
    return math.sqrt(v)


def _log(v, line):
    if v <= 0:
        raise GlossaRuntimeError(f"ΛΟΓ ορίζεται μόνο για θετικούς αριθμούς (δόθηκε {format_value(v)}).", line)
    return math.log(v)


def _tan(v, line):
    if abs(math.cos(math.radians(v))) < 1e-12:
        raise GlossaRuntimeError(f"Η ΕΦ δεν ορίζεται για {format_value(v)} μοίρες.", line)
    return math.tan(math.radians(v))


BUILTINS = {
    "Α_Μ": lambda v, l: int(math.floor(v)),
    "Α_Τ": lambda v, l: abs(v),
    "Τ_Ρ": _sqrt,
    "ΗΜ": lambda v, l: math.sin(math.radians(v)),
    "ΣΥΝ": lambda v, l: math.cos(math.radians(v)),
    "ΕΦ": _tan,
    "ΛΟΓ": _log,
    "Ε": lambda v, l: math.exp(v),
}


class GotoSignal(Exception):
    """ΠΗΓΑΙΝΕ_ΣΤΗΝ: ανεβαίνει από μπλοκ σε μπλοκ μέχρι εκείνο που έχει την ετικέτα."""
    def __init__(self, label: str):
        super().__init__(label)
        self.label = label


_CMP_OPS = frozenset(("=", "<>", "<", ">", "<=", ">="))


# ================= ο εκτελεστής =================
class Interpreter:
    def __init__(self, program: A.Program):
        self.program = program
        self.dynamic = getattr(program, "algorithm", False)
        self.depth = 0
        self.steps = 0
        self.call_stack: list[Frame] = []   # ενεργά τμήματα (για το πάνελ μεταβλητών)
        # Μετρητές για την οπτικοποίηση πινάκων (συζήτηση αποδοτικότητας)
        self.stats = {"compare": 0, "write": 0}
        self.main_frame: Frame | None = None
        self._pure: dict = {}               # id(έκφρασης) -> χωρίς κλήση υποπρογράμματος;
        self._keep: list = []

    # ---------- εκκίνηση ----------
    def run(self):
        """Generator: εκτελεί όλο το πρόγραμμα."""
        frame = yield from self.make_frame(self.program.main)
        self.main_frame = frame
        self.call_stack.append(frame)
        yield from self.exec_block(frame.block.body, frame)

    def make_frame(self, block: A.Block):
        frame = Frame(block)
        for c in block.consts:
            value = yield from self.eval(c.expr, frame)
            frame.vars[c.name] = Variable(c.text, type_of(value), value=value, is_const=True)
        for d in block.vars:
            dims = None
            if d.dims:
                dims = []
                for e in d.dims:
                    n = yield from self.eval(e, frame)
                    if type_of(n) != "ΑΚΕΡΑΙΑ" or n < 1:
                        raise GlossaRuntimeError(
                            f"Η διάσταση του πίνακα {d.text} πρέπει να είναι θετικός ακέραιος "
                            f"(αριθμός ή σταθερά).", d.line)
                    dims.append(n)
                dims = tuple(dims)
            frame.vars[d.name] = Variable(d.text, d.vtype, dims)
        return frame

    # ---------- εντολές ----------
    def exec_block(self, stmts, frame):
        i, n = 0, len(stmts)
        while i < n:
            try:
                yield from self.exec(stmts[i], frame)
            except GotoSignal as g:          # ΠΗΓΑΙΝΕ_ΣΤΗΝ: συνέχεια από την ετικέτα, αν είναι σε αυτό το μπλοκ
                j = next((k for k, s in enumerate(stmts) if type(s) is A.Label and s.name == g.label), None)
                if j is None:
                    raise                    # η ετικέτα είναι σε εξωτερικό μπλοκ (π.χ. έξοδος από βρόχο)
                i = j + 1
                continue
            i += 1

    def step(self, line, frame):
        self.steps += 1
        yield StepEvent(line, frame)

    def exec(self, s, frame):
        t = type(s)
        if t is A.Label:
            return
        self.steps += 1
        yield StepEvent(s.line, frame)
        if t is A.Goto:
            raise GotoSignal(s.label)

        if t is A.Assign:
            if not self.dynamic and self._is_pure(s.expr) and self._is_pure(s.target):
                self.store_fast(s.target, self.ev(s.expr, frame), frame)     # χωρίς generators: πιο γρήγορα
                return
            value = yield from self.eval(s.expr, frame)
            yield from self.store(s.target, value, frame)

        elif t is A.Swap:
            va = yield from self.eval(s.a, frame)
            vb = yield from self.eval(s.b, frame)
            ta, tb = type_of(va), type_of(vb)
            if ta != tb and not (is_number(va) and is_number(vb)):
                from .flowtext import target_text
                raise GlossaRuntimeError(
                    f"Η Αντιμετάθεσε θέλει δύο τιμές του ίδιου τύπου· εδώ το {target_text(s.a)} είναι {ta} "
                    f"και το {target_text(s.b)} {tb}.", s.line)
            yield from self.store(s.a, vb, frame)
            yield from self.store(s.b, va, frame)

        elif t is A.Write:
            if s.labels:            # Αποτελέσματα // x, y //  →  «x = …» σε κάθε γραμμή
                for label, e in zip(s.labels, s.items):
                    v = yield from self.eval(e, frame)
                    yield OutputEvent(f"{label} = {format_value(v)}")
                return
            parts = []
            for e in s.items:
                v = yield from self.eval(e, frame)
                parts.append(format_value(v))
            yield OutputEvent(" ".join(parts))

        elif t is A.Read:
            for target in s.targets:
                if self.dynamic:
                    var = yield from self.dyn_target(target, frame)
                else:
                    var = frame.lookup(target.name, target.text, s.line)
                shown = target.text
                if isinstance(target, A.Index):
                    idx = yield from self.eval_indices(target, var, frame)
                    shown = f"{target.text}[{', '.join(str(i) for i in idx)}]"
                elif var.dims:
                    raise GlossaRuntimeError(
                        f"Δεν μπορείς να διαβάσεις ολόκληρο τον πίνακα {var.text}. "
                        f"Διάβασε τα στοιχεία ένα-ένα, π.χ. μέσα σε ΓΙΑ: ΔΙΑΒΑΣΕ {var.text}[i]", s.line)
                if var.vtype == "ΛΟΓΙΚΗ":
                    raise GlossaRuntimeError("Η ΔΙΑΒΑΣΕ δεν μπορεί να διαβάσει λογική μεταβλητή.", s.line)
                if var.dims and isinstance(target, A.Name):
                    raise GlossaRuntimeError(f"Δεν μπορείς να διαβάσεις ολόκληρο τον πίνακα {var.text}.", s.line)
                raw = yield InputRequest(shown, var.vtype, s.line)
                if raw is None:
                    raise StopProgram()
                value = self.parse_input(raw, var.vtype, shown, s.line)
                yield from self.store(target, value, frame)

        elif t is A.If:
            for i, (cond, body, line) in enumerate(s.branches):
                if i > 0:
                    yield from self.step(line, frame)
                c = yield from self.eval_cond(cond, frame, "ΑΝ" if i == 0 else "ΑΛΛΙΩΣ_ΑΝ")
                if c:
                    yield from self.exec_block(body, frame)
                    return
            if s.else_body is not None:
                yield from self.exec_block(s.else_body, frame)

        elif t is A.Select:
            sel = yield from self.eval(s.expr, frame)
            for case in s.cases:
                yield from self.step(case.line, frame)
                if case.items is None:
                    yield from self.exec_block(case.body, frame)
                    return
                for item in case.items:
                    if item[0] == "eq":
                        v = yield from self.eval(item[1], frame)
                        ok = self.compare("=", sel, v, case.line)
                    elif item[0] == "range":
                        a = yield from self.eval(item[1], frame)
                        b = yield from self.eval(item[2], frame)
                        ok = self.compare(">=", sel, a, case.line) and self.compare("<=", sel, b, case.line)
                    else:
                        v = yield from self.eval(item[2], frame)
                        ok = self.compare(item[1], sel, v, case.line)
                    if ok:
                        yield from self.exec_block(case.body, frame)
                        return

        elif t is A.For:
            if not isinstance(s.var, A.Name):
                raise GlossaRuntimeError("Ο μετρητής της ΓΙΑ πρέπει να είναι απλή μεταβλητή.", s.line)
            if self.dynamic:
                var = yield from self.dyn_target(s.var, frame)
            else:
                var = frame.lookup(s.var.name, s.var.text, s.line)
            if var.is_const or var.dims or var.vtype not in ("ΑΚΕΡΑΙΑ", "ΠΡΑΓΜΑΤΙΚΗ", None):
                raise GlossaRuntimeError(
                    f"Ο μετρητής {var.text} της ΓΙΑ πρέπει να είναι αριθμητική μεταβλητή.", s.line)
            start = yield from self.eval_num(s.start, frame, "ΑΠΟ")
            end = yield from self.eval_num(s.end, frame, "ΜΕΧΡΙ")
            step = 1
            if s.step is not None:
                step = yield from self.eval_num(s.step, frame, "ΜΕ_ΒΗΜΑ")
            if step == 0:
                raise GlossaRuntimeError("Το βήμα της ΓΙΑ δεν μπορεί να είναι 0 (ατέρμονος βρόχος).", s.line)
            var.value = coerce(var, start, s.line)
            while True:
                if (step > 0 and var.value > end) or (step < 0 and var.value < end):
                    break
                yield from self.exec_block(s.body, frame)
                # Επιστροφή στη γραμμή της ΓΙΑ: εκεί αυξάνεται ο μετρητής
                self.steps += 1
                yield StepEvent(s.line, frame)
                if var.value is None:
                    raise GlossaRuntimeError(f"Ο μετρητής {var.text} έχασε την τιμή του.", s.line)
                var.value = coerce(var, var.value + step, s.line)

        elif t is A.While:
            first = True
            while True:
                if not first:
                    yield from self.step(s.line, frame)
                first = False
                c = yield from self.eval_cond(s.cond, frame, "ΟΣΟ")
                if not c:
                    break
                yield from self.exec_block(s.body, frame)

        elif t is A.Repeat:
            while True:
                yield from self.exec_block(s.body, frame)
                yield from self.step(s.end_line, frame)
                c = yield from self.eval_cond(s.cond, frame, "ΜΕΧΡΙΣ_ΟΤΟΥ")
                if c:
                    break
                yield from self.step(s.line, frame)

        elif t is A.CallProc:
            sub = self.program.subprograms.get(s.name)
            if sub is None or sub.kind != "ΔΙΑΔΙΚΑΣΙΑ":
                if sub is not None:
                    raise GlossaRuntimeError(
                        f"Η {s.text} είναι ΣΥΝΑΡΤΗΣΗ· χρησιμοποίησέ τη μέσα σε έκφραση, όχι με ΚΑΛΕΣΕ.", s.line)
                raise GlossaRuntimeError(f"Δεν υπάρχει διαδικασία με όνομα «{s.text}».", s.line)
            yield from self.call(sub, s.args, frame, s.line, copy_back=True)

        else:
            raise GlossaRuntimeError(f"Άγνωστη εντολή.", s.line)

    # ---------- εκχώρηση ----------
    def dyn_target(self, target, frame):
        """Αλγόριθμοι: βρίσκει ή δημιουργεί τη μεταβλητή/τον πίνακα στόχο (και μεγαλώνει τον πίνακα)."""
        var = frame.vars.get(target.name)
        if isinstance(target, A.Index):
            idx = []
            for e in target.indices:
                i = yield from self.eval(e, frame)
                if type_of(i) != "ΑΚΕΡΑΙΑ" or i < 1:
                    raise GlossaRuntimeError(
                        f"Ο δείκτης του πίνακα {target.text} πρέπει να είναι θετικός ακέραιος (δόθηκε {format_value(i)}).",
                        target.line)
                idx.append(i)
            if var is None:
                var = Variable(target.text, None, tuple(idx), dynamic=True)
                frame.vars[target.name] = var
            elif not var.dims:
                raise GlossaRuntimeError(f"Το {var.text} χρησιμοποιείται και ως απλή μεταβλητή και ως πίνακας.",
                                         target.line)
            elif len(var.dims) != len(idx):
                raise GlossaRuntimeError(f"Ο πίνακας {var.text} χρησιμοποιείται με {len(var.dims)} και με "
                                         f"{len(idx)} δείκτες.", target.line)
            elif var.dynamic:
                grow(var, idx)
        elif var is None:
            var = Variable(target.text, None)
            frame.vars[target.name] = var
        return var

    def store(self, target, value, frame):
        if self.dynamic:
            yield from self.dyn_target(target, frame)
        var = frame.lookup(target.name, target.text, target.line)
        if var.is_const:
            raise GlossaRuntimeError(f"Το {var.text} είναι σταθερά· η τιμή του δεν αλλάζει.", target.line)
        if isinstance(target, A.Index):
            idx = yield from self.eval_indices(target, var, frame)
            pos = self.flat_index(var, idx)
            self.stats["write"] += 1
            var.value[pos] = coerce(var, value, target.line, lambda: f"{var.text}[{', '.join(map(str, idx))}]")
            if var.dirty is not None:
                var.dirty.add(pos)
        else:
            if var.dims:
                raise GlossaRuntimeError(
                    f"Το {var.text} είναι πίνακας· για να δώσεις τιμή χρειάζεται δείκτης, π.χ. {var.text}[1] <- ...",
                    target.line)
            var.value = coerce(var, value, target.line)

    def store_fast(self, target, value, frame):
        """Όπως το store, χωρίς generator (στόχος χωρίς κλήση υποπρογράμματος, όχι αλγόριθμος)."""
        var = frame.lookup(target.name, target.text, target.line)
        if var.is_const:
            raise GlossaRuntimeError(f"Το {var.text} είναι σταθερά· η τιμή του δεν αλλάζει.", target.line)
        if isinstance(target, A.Index):
            idx = self.ev_indices(target, var, frame)
            pos = self.flat_index(var, idx)
            self.stats["write"] += 1
            var.value[pos] = coerce(var, value, target.line, lambda: f"{var.text}[{', '.join(map(str, idx))}]")
            if var.dirty is not None:
                var.dirty.add(pos)
        else:
            if var.dims:
                raise GlossaRuntimeError(
                    f"Το {var.text} είναι πίνακας· για να δώσεις τιμή χρειάζεται δείκτης, π.χ. {var.text}[1] <- ...",
                    target.line)
            var.value = coerce(var, value, target.line)

    def eval_indices(self, target: A.Index, var: Variable, frame):
        if self._is_pure(target):
            return self.ev_indices(target, var, frame)
        return (yield from self._eval_indices_gen(target, var, frame))

    def _eval_indices_gen(self, target: A.Index, var: Variable, frame):
        if not var.dims:
            raise GlossaRuntimeError(f"Το {var.text} δεν είναι πίνακας, άρα δεν παίρνει δείκτη [ ].", target.line)
        if len(target.indices) != len(var.dims):
            raise GlossaRuntimeError(
                f"Ο πίνακας {var.text} έχει {len(var.dims)} διάσταση/εις, αλλά δόθηκαν {len(target.indices)} δείκτες.",
                target.line)
        idx = []
        for e, size in zip(target.indices, var.dims):
            i = yield from self.eval(e, frame)
            if type_of(i) != "ΑΚΕΡΑΙΑ":
                raise GlossaRuntimeError(f"Ο δείκτης του πίνακα {var.text} πρέπει να είναι ακέραιος (δόθηκε {format_value(i)}).",
                                         target.line)
            if var.dynamic and i > size >= 1:
                raise GlossaRuntimeError(
                    f"Το στοιχείο {var.text}[{', '.join(map(str, idx + [i]))}…] δεν έχει πάρει τιμή.", target.line)
            if not 1 <= i <= size:
                raise GlossaRuntimeError(
                    f"Ο δείκτης {i} είναι εκτός ορίων για τον πίνακα {var.text} (επιτρέπεται από 1 έως {size}).",
                    target.line)
            idx.append(i)
        return idx

    def ev_indices(self, target: A.Index, var: Variable, frame):
        if not var.dims:
            raise GlossaRuntimeError(f"Το {var.text} δεν είναι πίνακας, άρα δεν παίρνει δείκτη [ ].", target.line)
        if len(target.indices) != len(var.dims):
            raise GlossaRuntimeError(
                f"Ο πίνακας {var.text} έχει {len(var.dims)} διάσταση/εις, αλλά δόθηκαν {len(target.indices)} δείκτες.",
                target.line)
        idx = []
        for e, size in zip(target.indices, var.dims):
            i = self.ev(e, frame)
            if type(i) is not int:
                raise GlossaRuntimeError(f"Ο δείκτης του πίνακα {var.text} πρέπει να είναι ακέραιος (δόθηκε {format_value(i)}).",
                                         target.line)
            if var.dynamic and i > size >= 1:
                raise GlossaRuntimeError(
                    f"Το στοιχείο {var.text}[{', '.join(map(str, idx + [i]))}…] δεν έχει πάρει τιμή.", target.line)
            if not 1 <= i <= size:
                raise GlossaRuntimeError(
                    f"Ο δείκτης {i} είναι εκτός ορίων για τον πίνακα {var.text} (επιτρέπεται από 1 έως {size}).",
                    target.line)
            idx.append(i)
        return idx

    @staticmethod
    def flat_index(var: Variable, idx: list[int]) -> int:
        pos = 0
        for i, size in zip(idx, var.dims):
            pos = pos * size + (i - 1)
        return pos

    # ---------- είσοδος ----------
    @staticmethod
    def parse_input(raw: str, vtype: str, name: str, line: int):
        text = raw.strip()
        if vtype is None:           # αλγόριθμος: ο τύπος βγαίνει από αυτό που δόθηκε
            for conv in (int, lambda x: float(x.replace(",", "."))):
                try:
                    return conv(text)
                except ValueError:
                    pass
            if normalize(text) in ("ΑΛΗΘΗΣ", "ΨΕΥΔΗΣ"):
                return normalize(text) == "ΑΛΗΘΗΣ"
            vtype = "ΧΑΡΑΚΤΗΡΑΣ"
        if vtype == "ΧΑΡΑΚΤΗΡΑΣ":
            if len(text) >= 2 and text[0] == text[-1] and text[0] in "'\"":
                text = text[1:-1]
            return text
        try:
            if vtype == "ΑΚΕΡΑΙΑ":
                return int(text)
            return float(text.replace(",", "."))
        except ValueError:
            kind = "ακέραιο αριθμό" if vtype == "ΑΚΕΡΑΙΑ" else "αριθμό"
            raise GlossaRuntimeError(f"Η {name} περιμένει {kind}, αλλά δόθηκε «{raw}».", line)

    # ---------- υποπρογράμματα ----------
    def call(self, sub: A.Block, args, caller: Frame, line: int, copy_back: bool):
        if len(args) != len(sub.params):
            raise GlossaRuntimeError(
                f"Η {sub.text} περιμένει {len(sub.params)} παραμέτρους, αλλά δόθηκαν {len(args)}.", line)
        if self.depth >= MAX_CALL_DEPTH:
            raise GlossaRuntimeError("Πάρα πολλές εμφωλευμένες κλήσεις (μάλλον ατέρμονη αναδρομή).", line)

        frame = yield from self.make_frame(sub)
        if sub.kind == "ΣΥΝΑΡΤΗΣΗ":
            frame.vars[sub.name] = Variable(sub.text, sub.return_type)

        # Πέρασμα τιμών (copy-in)
        for (pname, ptext), arg in zip(sub.params, args):
            pvar = frame.vars.get(pname)
            if pvar is None and self.dynamic:
                src = caller.vars.get(arg.name) if isinstance(arg, A.Name) else None
                if src is not None and src.dims:
                    pvar = Variable(ptext, None, src.dims, dynamic=True)
                else:
                    pvar = Variable(ptext, None)
                frame.vars[pname] = pvar
            if pvar is None:
                raise GlossaRuntimeError(
                    f"Η παράμετρος {ptext} της {sub.text} πρέπει να δηλωθεί στο τμήμα ΜΕΤΑΒΛΗΤΕΣ της.", sub.line)
            if pvar.dims:
                src = self.whole_array_arg(arg, caller, line)
                if src.dims != pvar.dims:
                    raise GlossaRuntimeError(
                        f"Ο πίνακας {src.text} έχει διαστάσεις {list(src.dims)}, ενώ η παράμετρος {ptext} "
                        f"της {sub.text} δηλώθηκε με {list(pvar.dims)}.", line)
                pvar.value = [None if v is None else coerce(pvar, v, line, ptext) for v in src.value]
                pvar.dirty = None
            else:
                v = yield from self.eval_arg(arg, caller, copy_back)
                pvar.value = None if v is None else coerce(pvar, v, line, ptext)

        self.depth += 1
        self.call_stack.append(frame)
        try:
            yield from self.step(sub.line, frame)
            yield from self.exec_block(sub.body, frame)
            yield from self.step(sub.end_line, frame)
        finally:
            self.depth -= 1
            self.call_stack.pop()

        # Επιστροφή τιμών (copy-out) για ΔΙΑΔΙΚΑΣΙΑ — καταγράφεται στη γραμμή της κλήσης
        if copy_back:
            yield from self.step(line, caller)
            for (pname, ptext), arg in zip(sub.params, args):
                pvar = frame.vars[pname]
                if pvar.dims:
                    src = self.whole_array_arg(arg, caller, line)
                    if src.dynamic:
                        src.dims = pvar.dims        # η διαδικασία μπορεί να μεγάλωσε τον πίνακα
                    src.value = [None if v is None else coerce(src, v, line) for v in pvar.value]
                    src.dirty = None
                elif isinstance(arg, (A.Name, A.Index)) and pvar.value is not None:
                    target_var = caller.vars.get(arg.name)
                    if (target_var is not None and not target_var.is_const) or (target_var is None and self.dynamic):
                        yield from self.store(arg, pvar.value, caller)
            return None

        result = frame.vars[sub.name].value
        if result is None:
            raise GlossaRuntimeError(
                f"Η συνάρτηση {sub.text} τελείωσε χωρίς να πάρει τιμή. "
                f"Μέσα της πρέπει να υπάρχει εντολή {sub.text} <- ...", sub.end_line)
        yield from self.step(line, caller)
        return result

    def eval_arg(self, arg, caller: Frame, allow_unset: bool):
        """Σε ΔΙΑΔΙΚΑΣΙΑ μπορείς να περάσεις μεταβλητή χωρίς τιμή (θα πάρει τιμή μέσα της)."""
        if allow_unset and self.dynamic and isinstance(arg, (A.Name, A.Index)) and arg.name not in caller.vars:
            return None
        if allow_unset and isinstance(arg, A.Name):
            var = caller.lookup(arg.name, arg.text, arg.line)
            if not var.dims and var.value is None:
                return None
        if allow_unset and isinstance(arg, A.Index):
            var = caller.lookup(arg.name, arg.text, arg.line)
            idx = yield from self.eval_indices(arg, var, caller)
            return var.value[self.flat_index(var, idx)]
        return (yield from self.eval(arg, caller))

    def whole_array_arg(self, arg, caller: Frame, line: int) -> Variable:
        if not isinstance(arg, A.Name):
            raise GlossaRuntimeError("Η παράμετρος είναι πίνακας· δώσε το όνομα ενός πίνακα (χωρίς δείκτη).", line)
        var = caller.lookup(arg.name, arg.text, line)
        if not var.dims:
            raise GlossaRuntimeError(f"Το {var.text} δεν είναι πίνακας, ενώ η παράμετρος είναι πίνακας.", line)
        return var

    # ---------- εκφράσεις ----------
    def eval_cond(self, e, frame, where: str):
        v = self.ev(e, frame) if self._is_pure(e) else (yield from self._eval_gen(e, frame))
        if not isinstance(v, bool):
            raise GlossaRuntimeError(
                f"Η συνθήκη στο {where} πρέπει να είναι λογική έκφραση (π.χ. Χ > 5), "
                f"αλλά βγήκε {format_value(v)}.", e.line)
        return v

    def eval_num(self, e, frame, where: str):
        v = yield from self.eval(e, frame)
        if not is_number(v):
            raise GlossaRuntimeError(f"Η τιμή στο {where} πρέπει να είναι αριθμός.", e.line)
        return v

    def _is_pure(self, e) -> bool:
        """Η έκφραση δεν καλεί υποπρόγραμμα του χρήστη (άρα υπολογίζεται χωρίς «βήματα»)."""
        key = id(e)
        r = self._pure.get(key)
        if r is None:
            t = type(e)
            if t is A.Call:
                r = e.name not in self.program.subprograms and all(self._is_pure(a) for a in e.args)
            elif t is A.Index:
                r = all(self._is_pure(a) for a in e.indices)
            elif t is A.Unary:
                r = self._is_pure(e.operand)
            elif t is A.Binary:
                r = self._is_pure(e.left) and self._is_pure(e.right)
            else:
                r = True
            self._pure[key] = r
            self._keep.append(e)          # το id μένει μοναδικό όσο ζει ο κόμβος
        return r

    def eval(self, e, frame):
        if self._is_pure(e):
            return self.ev(e, frame)
        return (yield from self._eval_gen(e, frame))

    def _eval_gen(self, e, frame):
        t = type(e)
        if t in (A.Num, A.Str, A.Bool):
            return e.value

        if t is A.Name:
            if self.dynamic and e.name not in frame.vars:
                raise GlossaRuntimeError(
                    f"Η μεταβλητή {e.text} χρησιμοποιείται χωρίς να έχει πάρει τιμή. "
                    f"Δώσε της αρχική τιμή (με ← ή Διάβασε) πριν τη χρησιμοποιήσεις.", e.line)
            var = frame.lookup(e.name, e.text, e.line)
            if var.dims:
                raise GlossaRuntimeError(
                    f"Το {var.text} είναι πίνακας· χρησιμοποίησε ένα στοιχείο του, π.χ. {var.text}[1].", e.line)
            if var.value is None:
                raise GlossaRuntimeError(
                    f"Η μεταβλητή {var.text} χρησιμοποιείται χωρίς να έχει πάρει τιμή. "
                    f"Δώσε της αρχική τιμή (με <- ή ΔΙΑΒΑΣΕ) πριν τη χρησιμοποιήσεις.", e.line)
            return var.value

        if t is A.Index:
            if self.dynamic and e.name not in frame.vars:
                raise GlossaRuntimeError(f"Ο πίνακας {e.text} χρησιμοποιείται πριν πάρει τιμή κάποιο στοιχείο του.",
                                         e.line)
            var = frame.lookup(e.name, e.text, e.line)
            idx = yield from self.eval_indices(e, var, frame)
            v = var.value[self.flat_index(var, idx)]
            if v is None:
                raise GlossaRuntimeError(
                    f"Το στοιχείο {var.text}[{', '.join(map(str, idx))}] δεν έχει πάρει τιμή.", e.line)
            return v

        if t is A.Call:
            sub = self.program.subprograms.get(e.name)
            if sub is not None:
                if sub.kind != "ΣΥΝΑΡΤΗΣΗ":
                    raise GlossaRuntimeError(
                        f"Η {e.text} είναι ΔΙΑΔΙΚΑΣΙΑ· καλείται με ΚΑΛΕΣΕ {e.text}(...) και όχι μέσα σε έκφραση.", e.line)
                return (yield from self.call(sub, e.args, frame, e.line, copy_back=False))
            fn = BUILTINS.get(e.name)
            if fn is None:
                raise GlossaRuntimeError(f"Δεν υπάρχει συνάρτηση με όνομα «{e.text}».", e.line)
            if len(e.args) != 1:
                raise GlossaRuntimeError(f"Η {e.text} δέχεται ακριβώς ένα όρισμα.", e.line)
            v = yield from self.eval(e.args[0], frame)
            return fn(_num_arg(e.text, v, e.line), e.line)

        if t is A.Unary:
            v = yield from self.eval(e.operand, frame)
            if e.op == "ΟΧΙ":
                if not isinstance(v, bool):
                    raise GlossaRuntimeError("Το ΟΧΙ εφαρμόζεται μόνο σε λογική τιμή.", e.line)
                return not v
            if not is_number(v):
                raise GlossaRuntimeError(f"Το πρόσημο «{e.op}» εφαρμόζεται μόνο σε αριθμό.", e.line)
            return -v if e.op == "-" else v

        if t is A.Binary:
            a = yield from self.eval(e.left, frame)
            b = yield from self.eval(e.right, frame)
            if e.op in ("=", "<>", "<", ">", "<=", ">=") and (type(e.left) is A.Index or type(e.right) is A.Index):
                self.stats["compare"] += 1
            return self.binary(e.op, a, b, e.line)

        raise GlossaRuntimeError("Άγνωστη έκφραση.", getattr(e, "line", None))

    def ev(self, e, frame):
        """Υπολογισμός έκφρασης χωρίς κλήση υποπρογράμματος (άρα χωρίς «βήματα»): απλή αναδρομή, χωρίς
        generators — πολύ πιο γρήγορα σε μεγάλους βρόχους/πίνακες. Ίδιοι έλεγχοι και μηνύματα με το eval."""
        t = type(e)
        if t is A.Num or t is A.Str or t is A.Bool:
            return e.value

        if t is A.Name:
            var = frame.vars.get(e.name)            # γρήγορος δρόμος: απλή μεταβλητή με τιμή
            if var is not None and var.dims is None and var.value is not None:
                return var.value
            if self.dynamic and e.name not in frame.vars:
                raise GlossaRuntimeError(
                    f"Η μεταβλητή {e.text} χρησιμοποιείται χωρίς να έχει πάρει τιμή. "
                    f"Δώσε της αρχική τιμή (με ← ή Διάβασε) πριν τη χρησιμοποιήσεις.", e.line)
            var = frame.lookup(e.name, e.text, e.line)
            if var.dims:
                raise GlossaRuntimeError(
                    f"Το {var.text} είναι πίνακας· χρησιμοποίησε ένα στοιχείο του, π.χ. {var.text}[1].", e.line)
            if var.value is None:
                raise GlossaRuntimeError(
                    f"Η μεταβλητή {var.text} χρησιμοποιείται χωρίς να έχει πάρει τιμή. "
                    f"Δώσε της αρχική τιμή (με <- ή ΔΙΑΒΑΣΕ) πριν τη χρησιμοποιήσεις.", e.line)
            return var.value

        if t is A.Index:
            var = frame.vars.get(e.name)
            if var is not None and var.dims is not None and len(var.dims) == len(e.indices):
                pos = 0                               # γρήγορος δρόμος: έγκυροι ακέραιοι δείκτες
                for ie, size in zip(e.indices, var.dims):
                    i = self.ev(ie, frame)
                    if type(i) is not int or not 1 <= i <= size:
                        break
                    pos = pos * size + (i - 1)
                else:
                    v = var.value[pos]
                    if v is not None:
                        return v
            if self.dynamic and e.name not in frame.vars:
                raise GlossaRuntimeError(f"Ο πίνακας {e.text} χρησιμοποιείται πριν πάρει τιμή κάποιο στοιχείο του.",
                                         e.line)
            var = frame.lookup(e.name, e.text, e.line)
            idx = self.ev_indices(e, var, frame)
            v = var.value[self.flat_index(var, idx)]
            if v is None:
                raise GlossaRuntimeError(
                    f"Το στοιχείο {var.text}[{', '.join(map(str, idx))}] δεν έχει πάρει τιμή.", e.line)
            return v

        if t is A.Call:
            sub = self.program.subprograms.get(e.name)
            if sub is not None:                       # δεν συμβαίνει: τέτοιες εκφράσεις πάνε στο _eval_gen
                raise RuntimeError("ev: κλήση υποπρογράμματος")
            fn = BUILTINS.get(e.name)
            if fn is None:
                raise GlossaRuntimeError(f"Δεν υπάρχει συνάρτηση με όνομα «{e.text}».", e.line)
            if len(e.args) != 1:
                raise GlossaRuntimeError(f"Η {e.text} δέχεται ακριβώς ένα όρισμα.", e.line)
            v = self.ev(e.args[0], frame)
            return fn(_num_arg(e.text, v, e.line), e.line)

        if t is A.Unary:
            v = self.ev(e.operand, frame)
            if e.op == "ΟΧΙ":
                if not isinstance(v, bool):
                    raise GlossaRuntimeError("Το ΟΧΙ εφαρμόζεται μόνο σε λογική τιμή.", e.line)
                return not v
            if not is_number(v):
                raise GlossaRuntimeError(f"Το πρόσημο «{e.op}» εφαρμόζεται μόνο σε αριθμό.", e.line)
            return -v if e.op == "-" else v

        if t is A.Binary:
            a = self.ev(e.left, frame)
            b = self.ev(e.right, frame)
            op = e.op
            if op in _CMP_OPS and (type(e.left) is A.Index or type(e.right) is A.Index):
                self.stats["compare"] += 1
            ta, tb = type(a), type(b)
            if (ta is int or ta is float) and (tb is int or tb is float):   # γρήγορος δρόμος: δύο αριθμοί
                if op == "+":
                    return a + b
                if op == "-":
                    return a - b
                if op == "*":
                    return a * b
                if op == "<":
                    return a < b
                if op == ">":
                    return a > b
                if op == "=":
                    return a == b
                if op == "<=":
                    return a <= b
                if op == ">=":
                    return a >= b
                if op == "<>":
                    return a != b
                if ta is int and tb is int and b > 0 and a >= 0 and (op == "MOD" or op == "DIV"):
                    return a % b if op == "MOD" else a // b
            return self.binary(op, a, b, e.line)

        raise GlossaRuntimeError("Άγνωστη έκφραση.", getattr(e, "line", None))

    def binary(self, op, a, b, line):
        if op in ("ΚΑΙ", "Η"):
            if not (isinstance(a, bool) and isinstance(b, bool)):
                raise GlossaRuntimeError(f"Ο τελεστής {op} συνδέει μόνο λογικές τιμές (συνθήκες).", line)
            return (a and b) if op == "ΚΑΙ" else (a or b)
        if op in ("=", "<>", "<", ">", "<=", ">="):
            return self.compare(op, a, b, line)

        if not (is_number(a) and is_number(b)):
            raise GlossaRuntimeError(
                f"Ο τελεστής «{op}» εφαρμόζεται μόνο σε αριθμούς "
                f"(δόθηκαν {format_value(a)} και {format_value(b)}).", line)
        if op == "+":
            return a + b
        if op == "-":
            return a - b
        if op == "*":
            return a * b
        if op == "/":
            if b == 0:
                raise GlossaRuntimeError("Διαίρεση με το μηδέν.", line)
            return a / b
        if op in ("DIV", "MOD"):
            if type_of(a) != "ΑΚΕΡΑΙΑ" or type_of(b) != "ΑΚΕΡΑΙΑ":
                raise GlossaRuntimeError(f"Το {op} εφαρμόζεται μόνο σε ακέραιους αριθμούς.", line)
            if b == 0:
                raise GlossaRuntimeError(f"{op} με το μηδέν.", line)
            q = abs(a) // abs(b)
            q = q if (a >= 0) == (b > 0) else -q
            return q if op == "DIV" else a - b * q
        if op == "^":
            if a == 0 and b < 0:
                raise GlossaRuntimeError("Το 0 δεν υψώνεται σε αρνητική δύναμη.", line)
            if a < 0 and not float(b).is_integer():
                raise GlossaRuntimeError("Αρνητικός αριθμός δεν υψώνεται σε δεκαδική δύναμη.", line)
            result = a ** b
            if isinstance(a, int) and isinstance(b, int) and b < 0:
                result = float(result)
            return result
        raise GlossaRuntimeError(f"Άγνωστος τελεστής {op}.", line)

    @staticmethod
    def compare(op, a, b, line):
        ok_types = (is_number(a) and is_number(b)) or (type(a) is type(b) and not is_number(a))
        if not ok_types:
            raise GlossaRuntimeError(
                f"Δεν μπορείς να συγκρίνεις {type_of(a)} ({format_value(a)}) με {type_of(b)} ({format_value(b)}).", line)
        if isinstance(a, bool) and op not in ("=", "<>"):
            raise GlossaRuntimeError("Οι λογικές τιμές συγκρίνονται μόνο με = και <>.", line)
        if op == "=":
            return a == b
        if op == "<>":
            return a != b
        if op == "<":
            return a < b
        if op == ">":
            return a > b
        if op == "<=":
            return a <= b
        return a >= b
