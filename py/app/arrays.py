"""Απόσπασμα από το app/arrayview.py της έκδοσης Windows (tools/sync_core.py)."""
from .glossa import GlossaError
from .glossa import ast as A
from .glossa.interpreter import Interpreter


class ArrayInsight:
    """Για κάθε γραμμή: ποιες προσβάσεις σε πίνακες κάνει (ανάγνωση/εγγραφή).
    Για κάθε πίνακα: ποιες μεταβλητές χρησιμοποιούνται ως δείκτες του."""

    def __init__(self, program: A.Program):
        self.program = program
        self.by_line: dict[int, list[tuple[A.Index, str]]] = {}
        self.index_vars: dict[tuple[str, str], list[str]] = {}   # (τμήμα, πίνακας) -> ονόματα
        self.has_user_call: set[int] = set()
        for block in [program.main, *program.subprograms.values()]:
            self.block = block
            self.relations: list[tuple[str, set]] = []   # (στόχος, ονόματα στην έκφραση)
            self._stmts(block.body)
            self._propagate(block)

    def _propagate(self, block):
        """Μεταβλητές που «συνεργάζονται» με δείκτες (π.χ. αριστερά/δεξιά → μέση) γίνονται κι αυτές δείκτες."""
        consts = set()
        for c in block.consts:
            consts.add(getattr(c, "name", None) or (c[0] if isinstance(c, (tuple, list)) else None))
        relations = [(t, u - consts) for t, u in self.relations if t not in consts]
        for (bname, arr), names in self.index_vars.items():
            if bname != block.name:
                continue
            for _ in range(3):
                for target, used in relations:
                    if target in names:
                        names.extend(n for n in used if n not in names)
                    elif used & set(names):
                        names.append(target)

    def _direct_names(self, e) -> set:
        """Ονόματα που εμφανίζονται στην έκφραση ΕΚΤΟΣ αγκυλών πίνακα."""
        if isinstance(e, A.Name):
            return {e.name}
        if isinstance(e, A.Binary):
            return self._direct_names(e.left) | self._direct_names(e.right)
        if isinstance(e, A.Unary):
            return self._direct_names(e.operand)
        return set()

    def _add(self, line, expr, role):
        for node, r in self._indexes(expr, role):
            self.by_line.setdefault(line, []).append((node, r))
            key = (self.block.name, node.name)
            names = self.index_vars.setdefault(key, [])
            for i in node.indices:
                for n in self._names(i):
                    if n not in names:
                        names.append(n)
        if self._calls_user(expr):
            self.has_user_call.add(line)

    def _indexes(self, e, role):
        if isinstance(e, A.Index):
            yield e, role
            for i in e.indices:
                yield from self._indexes(i, "r")
        elif isinstance(e, A.Binary):
            yield from self._indexes(e.left, "r")
            yield from self._indexes(e.right, "r")
        elif isinstance(e, A.Unary):
            yield from self._indexes(e.operand, "r")
        elif isinstance(e, A.Call):
            for a in e.args:
                yield from self._indexes(a, "r")

    def _names(self, e):
        if isinstance(e, A.Name):
            yield e.name
        elif isinstance(e, A.Binary):
            yield from self._names(e.left)
            yield from self._names(e.right)
        elif isinstance(e, A.Unary):
            yield from self._names(e.operand)

    def _calls_user(self, e) -> bool:
        if isinstance(e, A.Call):
            return e.name in self.program.subprograms or any(self._calls_user(a) for a in e.args)
        if isinstance(e, A.Binary):
            return self._calls_user(e.left) or self._calls_user(e.right)
        if isinstance(e, A.Unary):
            return self._calls_user(e.operand)
        if isinstance(e, A.Index):
            return any(self._calls_user(i) for i in e.indices)
        return False

    def _stmts(self, stmts):
        for s in stmts:
            t = type(s)
            if t is A.Assign:
                self._add(s.line, s.expr, "r")
                self._add(s.line, s.target, "w")
                if isinstance(s.target, A.Name):
                    self.relations.append((s.target.name, self._direct_names(s.expr)))
            elif t is A.Write:
                for e in s.items:
                    self._add(s.line, e, "r")
            elif t is A.Read:
                for e in s.targets:
                    self._add(s.line, e, "w")
            elif t is A.Swap:
                for e in (s.a, s.b):
                    self._add(s.line, e, "r")
                    self._add(s.line, e, "w")
            elif t is A.If:
                for cond, body, line in s.branches:
                    self._add(line, cond, "r")
                    self._stmts(body)
                if s.else_body:
                    self._stmts(s.else_body)
            elif t is A.Select:
                self._add(s.line, s.expr, "r")
                for c in s.cases:
                    self._add(c.line, s.expr, "r")
                    for item in c.items or []:
                        for e in item[1:]:
                            if not isinstance(e, str):
                                self._add(c.line, e, "r")
                    self._stmts(c.body)
            elif t is A.For:
                if isinstance(s.var, A.Name):
                    self.relations.append((s.var.name, self._direct_names(s.start) | self._direct_names(s.end)))
                for e in (s.start, s.end, s.step):
                    if e is not None:
                        self._add(s.line, e, "r")
                self._stmts(s.body)
            elif t is A.While:
                self._add(s.line, s.cond, "r")
                self._stmts(s.body)
            elif t is A.Repeat:
                self._stmts(s.body)
                self._add(s.end_line, s.cond, "r")
            elif t is A.CallProc:
                for a in s.args:
                    self._add(s.line, a, "r")

    def accesses(self, line: int, frame, interp: Interpreter) -> list[tuple[str, int, str]]:
        """[(όνομα πίνακα, θέση, 'r'/'w')] για την εντολή της γραμμής, με τις τρέχουσες τιμές."""
        if line in self.has_user_call:
            return []
        out = []
        saved = dict(interp.stats)
        for node, role in self.by_line.get(line, []):
            var = frame.vars.get(node.name)
            if var is None or not var.dims:
                continue
            gen = interp.eval_indices(node, var, frame)
            try:
                next(gen)
                gen.close()          # δεν περιμέναμε «βήμα»· το αγνοούμε
                continue
            except StopIteration as stop:
                idx = stop.value
            except GlossaError:
                continue
            out.append((node.name, Interpreter.flat_index(var, idx), role))
        interp.stats = saved
        return out


def changed_positions(old, new) -> set:
    """Θέσεις που διαφέρουν· σε μεγάλους πίνακες συγκρίνει πρώτα κομμάτια (γρήγορα, σε C)."""
    if old is None or len(old) != len(new):
        return set()
    out, step = set(), 1024
    for a in range(0, len(new), step):
        if old[a:a + step] != new[a:a + step]:
            out.update(i for i in range(a, min(a + step, len(new))) if old[i] != new[i])
    return out
