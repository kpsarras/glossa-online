"""Συντακτικός αναλυτής: από tokens σε συντακτικό δέντρο (AST)."""
from . import ast as A
from .errors import GlossaSyntaxError
from .lexer import Token, tokenize
from ..keywords import BLOCK_NAMES, GOTO_WORDS, goto_enabled, is_algorithm

PLURAL_TYPES = {"ΑΚΕΡΑΙΕΣ": "ΑΚΕΡΑΙΑ", "ΠΡΑΓΜΑΤΙΚΕΣ": "ΠΡΑΓΜΑΤΙΚΗ",
                "ΧΑΡΑΚΤΗΡΕΣ": "ΧΑΡΑΚΤΗΡΑΣ", "ΛΟΓΙΚΕΣ": "ΛΟΓΙΚΗ"}
SINGULAR_TYPES = set(PLURAL_TYPES.values())
REL_OPS = {"=", "<>", "<", ">", "<=", ">="}

# Λέξεις που κλείνουν μια δομή — χρήσιμες για καθαρά μηνύματα λάθους
CLOSERS = {"ΤΕΛΟΣ_ΑΝ", "ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ", "ΜΕΧΡΙΣ_ΟΤΟΥ", "ΤΕΛΟΣ_ΕΠΙΛΟΓΩΝ",
           "ΤΕΛΟΣ_ΠΡΟΓΡΑΜΜΑΤΟΣ", "ΤΕΛΟΣ_ΔΙΑΔΙΚΑΣΙΑΣ", "ΤΕΛΟΣ_ΣΥΝΑΡΤΗΣΗΣ",
           "ΑΛΛΙΩΣ", "ΑΛΛΙΩΣ_ΑΝ", "ΠΕΡΙΠΤΩΣΗ"}


def parse(source: str) -> A.Program:
    if is_algorithm(source):
        return Parser(tokenize(source, algorithm=True), algorithm=True).parse_algorithm()
    return Parser(tokenize(source)).parse_program()


def _nested(s) -> list:
    """Οι λίστες εντολών μέσα σε μια δομή (ΑΝ, ΕΠΙΛΕΞΕ, βρόχοι)."""
    t = type(s)
    if t is A.If:
        return [b for _, b, _ in s.branches] + ([s.else_body] if s.else_body else [])
    if t is A.Select:
        return [c.body for c in s.cases]
    if t in (A.For, A.While, A.Repeat):
        return [s.body]
    return []


def check_labels(program: A.Program) -> A.Program:
    """GOTO: κάθε ΠΗΓΑΙΝΕ_ΣΤΗΝ πρέπει να δείχνει σε ετικέτα του ίδιου τμήματος, στο ίδιο μπλοκ ή σε εξωτερικό
    (π.χ. έξοδος από βρόχο). Άλμα ΜΕΣΑ σε δομή ή σε άλλο υποπρόγραμμα δεν επιτρέπεται."""
    for block in [program.main, *program.subprograms.values()]:
        seen: dict[str, int] = {}

        def collect(stmts):
            for s in stmts:
                if type(s) is A.Label:
                    if s.name in seen:
                        raise GlossaSyntaxError(f"Η ετικέτα {s.name} υπάρχει ήδη στη γραμμή {seen[s.name]}.", s.line)
                    seen[s.name] = s.line
                for b in _nested(s):
                    collect(b)

        def check(stmts, visible: set):
            here = visible | {s.name for s in stmts if type(s) is A.Label}
            for s in stmts:
                if type(s) is A.Goto and s.label not in here:
                    if s.label in seen:
                        raise GlossaSyntaxError(
                            f"Ο προορισμός {s.label} (γραμμή {seen[s.label]}) είναι μέσα σε άλλη δομή. Η ΠΗΓΑΙΝΕ_ΣΤΗΝ "
                            f"μπορεί να πάει μόνο σε γραμμή του ίδιου μπλοκ ή έξω από τη δομή όπου βρίσκεται.", s.line)
                    raise GlossaSyntaxError(f"Δεν υπάρχει ετικέτα {s.label}: στο τμήμα {block.text}.", s.line)
                for b in _nested(s):
                    check(b, here)

        collect(block.body)
        _line_targets(block, seen)
        check(block.body, set())
    return program


def _line_targets(block, seen: dict):
    """GOTO χωρίς ετικέτα: «GOTO 7» = άλμα στην εντολή που ξεκινά στη γραμμή 7 του επεξεργαστή.
    Μπαίνει μια «αόρατη» ετικέτα 7 ακριβώς πριν από εκείνη την εντολή· έτσι ισχύουν οι ίδιοι κανόνες
    (ίδιο μπλοκ ή έξω από τη δομή). Αν υπάρχει γραμμένη ετικέτα «7:», προτιμάται εκείνη."""
    wanted: set[int] = set()

    def gotos(stmts):
        for s in stmts:
            if type(s) is A.Goto and s.label not in seen and s.label.isdigit():
                wanted.add(int(s.label))
            for b in _nested(s):
                gotos(b)

    gotos(block.body)
    if not wanted:
        return
    goto_lines = {}

    def first_goto_line(stmts):
        for s in stmts:
            if type(s) is A.Goto and s.label.isdigit():
                goto_lines.setdefault(int(s.label), s.line)
            for b in _nested(s):
                first_goto_line(b)

    first_goto_line(block.body)

    def insert(stmts):
        k = 0
        while k < len(stmts):
            s = stmts[k]
            n = getattr(s, "line", None)
            if n in wanted and str(n) not in seen and type(s) is not A.Label:
                stmts.insert(k, A.Label(str(n), n))
                seen[str(n)] = n
                k += 1
            for b in _nested(s):
                insert(b)
            k += 1

    insert(block.body)
    for n in sorted(wanted):
        if str(n) not in seen:
            raise GlossaSyntaxError(
                f"GOTO {n}: στη γραμμή {n} δεν ξεκινά εντολή στην οποία μπορεί να γίνει άλμα (είναι κενή, σχόλιο, "
                f"δήλωση, ή κλείσιμο δομής όπως ΤΕΛΟΣ_ΑΝ). Δώσε τη γραμμή μιας εντολής του τμήματος {block.text}.",
                goto_lines.get(n))


def describe(tok: Token) -> str:
    if tok.kind in ("NL", "EOF"):
        return tok.text
    return f"«{tok.text}»"


class Parser:
    def __init__(self, tokens: list[Token], algorithm: bool = False):
        self.toks = tokens
        self.pos = 0
        self.algorithm = algorithm
        self.closers = CLOSERS | ({"ΤΕΛΟΣ"} if algorithm else set())

    # ================= βοηθητικά =================
    @property
    def tok(self) -> Token:
        return self.toks[self.pos]

    def advance(self) -> Token:
        t = self.toks[self.pos]
        if t.kind != "EOF":
            self.pos += 1
        return t

    def is_kw(self, *names) -> bool:
        return self.tok.kind == "KW" and self.tok.value in names

    def is_op(self, *ops) -> bool:
        return self.tok.kind == "OP" and self.tok.value in ops

    def error(self, msg: str, tok: Token | None = None):
        raise GlossaSyntaxError(msg, (tok or self.tok).line)

    def expect_kw(self, name: str, context: str = "") -> Token:
        if not self.is_kw(name):
            extra = f" {context}" if context else ""
            self.error(f"Περίμενα τη λέξη {name}{extra}, αλλά βρήκα {describe(self.tok)}.")
        return self.advance()

    def expect_op(self, op: str, context: str = "") -> Token:
        if not self.is_op(op):
            extra = f" {context}" if context else ""
            self.error(f"Περίμενα «{op}»{extra}, αλλά βρήκα {describe(self.tok)}.")
        return self.advance()

    def expect_id(self, what: str = "όνομα") -> Token:
        if self.tok.kind != "ID":
            if self.tok.kind == "KW":
                self.error(f"Το «{self.tok.text}» είναι δεσμευμένη λέξη της ΓΛΩΣΣΑΣ και δεν μπορεί να χρησιμοποιηθεί ως {what}.")
            self.error(f"Περίμενα {what}, αλλά βρήκα {describe(self.tok)}.")
        return self.advance()

    def end_of_statement(self):
        if self.tok.kind == "EOF":
            return
        if self.tok.kind != "NL":
            self.error(f"Περιττό στοιχείο {describe(self.tok)} στο τέλος της εντολής.")
        self.skip_newlines()

    def skip_newlines(self):
        while self.tok.kind == "NL":
            self.advance()

    # ================= πρόγραμμα =================
    def parse_program(self) -> A.Program:
        self.skip_newlines()
        if not self.is_kw("ΠΡΟΓΡΑΜΜΑ"):
            self.error("Το πρόγραμμα πρέπει να ξεκινά με τη λέξη ΠΡΟΓΡΑΜΜΑ και ένα όνομα.")
        start = self.advance()
        name = self.expect_id("όνομα προγράμματος")
        self.end_of_statement()
        main = A.Block("ΠΡΟΓΡΑΜΜΑ", name.value, name.text, line=start.line)
        self.parse_declarations(main)
        self.expect_kw("ΑΡΧΗ", "(μετά τις δηλώσεις ξεκινά το κυρίως πρόγραμμα)")
        self.end_of_statement()
        main.body = self.parse_block({"ΤΕΛΟΣ_ΠΡΟΓΡΑΜΜΑΤΟΣ"}, "ΠΡΟΓΡΑΜΜΑ", start.line)
        main.end_line = self.advance().line
        if self.tok.kind == "ID":
            self.advance()   # προαιρετικό όνομα μετά το ΤΕΛΟΣ_ΠΡΟΓΡΑΜΜΑΤΟΣ
        self.end_of_statement()

        subs: dict[str, A.Block] = {}
        while self.tok.kind != "EOF":
            if self.is_kw("ΔΙΑΔΙΚΑΣΙΑ", "ΣΥΝΑΡΤΗΣΗ"):
                sub = self.parse_subprogram()
                if sub.name in subs or sub.name == main.name:
                    raise GlossaSyntaxError(f"Υπάρχει ήδη υποπρόγραμμα ή πρόγραμμα με όνομα «{sub.text}».", sub.line)
                subs[sub.name] = sub
            else:
                self.error(f"Μετά το ΤΕΛΟΣ_ΠΡΟΓΡΑΜΜΑΤΟΣ επιτρέπονται μόνο ΔΙΑΔΙΚΑΣΙΕΣ και ΣΥΝΑΡΤΗΣΕΙΣ· βρήκα {describe(self.tok)}.")
        return check_labels(A.Program(main, subs))

    # ================= αλγόριθμος (ψευδογλώσσα) =================
    def parse_algorithm(self) -> A.Program:
        self.skip_newlines()
        start = self.expect_kw("ΑΛΓΟΡΙΘΜΟΣ")
        name = self.expect_id("όνομα αλγορίθμου")
        self.end_of_statement()
        main = A.Block("ΑΛΓΟΡΙΘΜΟΣ", name.value, name.text, line=start.line)
        if self.is_kw("ΜΕΤΑΒΛΗΤΕΣ", "ΣΤΑΘΕΡΕΣ"):
            self.error("Στους αλγορίθμους δεν δηλώνονται μεταβλητές ή σταθερές — γράψε κατευθείαν τις εντολές.")
        main.body = self.parse_block({"ΤΕΛΟΣ"}, "ΑΛΓΟΡΙΘΜΟΣ", start.line)
        main.end_line = self.advance().line
        if self.tok.kind == "ID":
            if self.tok.value != name.value:
                self.error(f"Μετά το «Τέλος» γράφεται το όνομα του αλγορίθμου ({name.text}).")
            self.advance()
        self.end_of_statement()
        subs: dict[str, A.Block] = {}
        while self.tok.kind != "EOF":
            if self.is_kw("ΔΙΑΔΙΚΑΣΙΑ", "ΣΥΝΑΡΤΗΣΗ"):
                sub = self.parse_alg_subprogram()
                if sub.name in subs or sub.name == main.name:
                    raise GlossaSyntaxError(f"Υπάρχει ήδη υποπρόγραμμα ή αλγόριθμος με όνομα «{sub.text}».", sub.line)
                subs[sub.name] = sub
            else:
                self.error(f"Μετά το «Τέλος» του αλγορίθμου επιτρέπονται μόνο Διαδικασίες και Συναρτήσεις· "
                           f"βρήκα {describe(self.tok)}.")
        return check_labels(A.Program(main, subs, algorithm=True))

    def parse_alg_subprogram(self) -> A.Block:
        kind_tok = self.advance()
        kind = kind_tok.value
        name = self.expect_id(f"όνομα {BLOCK_NAMES[kind][1].split()[1]}")
        block = A.Block(kind, name.value, name.text, line=kind_tok.line)
        if self.is_op("("):
            self.advance()
            if not self.is_op(")"):
                while True:
                    p = self.expect_id("όνομα παραμέτρου")
                    block.params.append((p.value, p.text))
                    if not self.is_op(","):
                        break
                    self.advance()
            self.expect_op(")", "για να κλείσει η λίστα παραμέτρων")
        if kind == "ΣΥΝΑΡΤΗΣΗ" and self.is_op(":"):
            self.advance()
            if not (self.tok.kind == "KW" and self.tok.value in SINGULAR_TYPES):
                self.error("Ο τύπος συνάρτησης πρέπει να είναι ΑΚΕΡΑΙΑ, ΠΡΑΓΜΑΤΙΚΗ, ΧΑΡΑΚΤΗΡΑΣ ή ΛΟΓΙΚΗ.")
            block.return_type = self.advance().value
        self.end_of_statement()
        closer = "ΤΕΛΟΣ_ΔΙΑΔΙΚΑΣΙΑΣ" if kind == "ΔΙΑΔΙΚΑΣΙΑ" else "ΤΕΛΟΣ_ΣΥΝΑΡΤΗΣΗΣ"
        block.body = self.parse_block({closer, "ΤΕΛΟΣ"}, kind, kind_tok.line)
        block.end_line = self.advance().line
        if self.tok.kind == "ID":
            self.advance()        # προαιρετικό όνομα μετά το Τέλος
        self.end_of_statement()
        return block

    def parse_slashed_list(self, what: str) -> list:
        """// α, β, γ //  (Δεδομένα / Αποτελέσματα)"""
        self.expect_op("//", f"μετά το {what} (π.χ. {what} // α, β //)")
        items = []
        if not self.is_op("//"):
            items.append(self.parse_lvalue() if what == "Δεδομένα" else self.parse_expr())
            while self.is_op(","):
                self.advance()
                items.append(self.parse_lvalue() if what == "Δεδομένα" else self.parse_expr())
        self.expect_op("//", f"για να κλείσει η λίστα του {what}")
        return items

    def parse_subprogram(self) -> A.Block:
        kind_tok = self.advance()
        kind = kind_tok.value
        name = self.expect_id(f"όνομα {BLOCK_NAMES[kind][1].split()[1]}")
        block = A.Block(kind, name.value, name.text, line=kind_tok.line)
        if self.is_op("("):
            self.advance()
            if not self.is_op(")"):
                while True:
                    p = self.expect_id("όνομα παραμέτρου")
                    block.params.append((p.value, p.text))
                    if not self.is_op(","):
                        break
                    self.advance()
            self.expect_op(")", "για να κλείσει η λίστα παραμέτρων")
        if kind == "ΣΥΝΑΡΤΗΣΗ":
            self.expect_op(":", "και τον τύπο της συνάρτησης (π.χ. : ΑΚΕΡΑΙΑ)")
            if not (self.tok.kind == "KW" and self.tok.value in SINGULAR_TYPES):
                self.error("Ο τύπος συνάρτησης πρέπει να είναι ΑΚΕΡΑΙΑ, ΠΡΑΓΜΑΤΙΚΗ, ΧΑΡΑΚΤΗΡΑΣ ή ΛΟΓΙΚΗ.")
            block.return_type = self.advance().value
        self.end_of_statement()
        self.parse_declarations(block)
        self.expect_kw("ΑΡΧΗ", f"(ξεκινούν οι εντολές {BLOCK_NAMES[kind][1]})")
        self.end_of_statement()
        closer = "ΤΕΛΟΣ_ΔΙΑΔΙΚΑΣΙΑΣ" if kind == "ΔΙΑΔΙΚΑΣΙΑ" else "ΤΕΛΟΣ_ΣΥΝΑΡΤΗΣΗΣ"
        block.body = self.parse_block({closer}, kind, kind_tok.line)
        block.end_line = self.advance().line
        self.end_of_statement()
        return block

    def parse_declarations(self, block: A.Block):
        seen: set[str] = set()

        def check_dup(tok):
            if tok.value in seen:
                self.error(f"Το όνομα «{tok.text}» έχει ήδη δηλωθεί.", tok)
            seen.add(tok.value)

        while True:
            self.skip_newlines()
            if self.is_kw("ΣΤΑΘΕΡΕΣ"):
                self.advance()
                self.end_of_statement()
                while self.tok.kind == "ID":
                    name = self.advance()
                    check_dup(name)
                    if self.is_op("<-"):
                        self.error("Στις σταθερές η τιμή δίνεται με «=» και όχι με «<-».")
                    self.expect_op("=", f"μετά το όνομα της σταθεράς {name.text}")
                    block.consts.append(A.ConstDecl(name.value, name.text, self.parse_expr(), name.line))
                    self.end_of_statement()
            elif self.is_kw("ΜΕΤΑΒΛΗΤΕΣ"):
                self.advance()
                self.end_of_statement()
                while self.tok.kind == "KW" and self.tok.value in PLURAL_TYPES:
                    type_tok = self.advance()
                    vtype = PLURAL_TYPES[type_tok.value]
                    self.expect_op(":", "μετά τον τύπο των μεταβλητών")
                    if self.tok.kind in ("NL", "EOF"):      # κενή γραμμή τύπου (π.χ. από το έτοιμο πρότυπο)
                        block.empty_types.append((type_tok.text, type_tok.line))
                        self.end_of_statement()
                        continue
                    while True:
                        name = self.expect_id("όνομα μεταβλητής")
                        check_dup(name)
                        dims = []
                        if self.is_op("["):
                            self.advance()
                            dims.append(self.parse_expr())
                            while self.is_op(","):
                                self.advance()
                                dims.append(self.parse_expr())
                            self.expect_op("]", "για να κλείσει η διάσταση του πίνακα")
                        block.vars.append(A.VarDecl(name.value, name.text, vtype, dims, name.line))
                        if not self.is_op(","):
                            break
                        self.advance()
                    self.end_of_statement()
                if self.tok.kind == "KW" and self.tok.value in SINGULAR_TYPES:
                    self.error(f"Στις δηλώσεις ο τύπος γράφεται στον πληθυντικό: {self.tok.text} → "
                               f"{[k for k, v in PLURAL_TYPES.items() if v == self.tok.value][0]}.")
            else:
                return

    # ================= εντολές =================
    def parse_block(self, stops: set[str], opener: str, opener_line: int) -> list:
        body = []
        while True:
            self.skip_newlines()
            closers = [w for w in stops if w.startswith(("ΤΕΛΟΣ", "ΜΕΧΡΙΣ"))]
            expected = " ή ".join(sorted(closers or stops))
            if self.tok.kind == "EOF":
                raise GlossaSyntaxError(
                    f"Λείπει το {expected} που κλείνει το {opener} της γραμμής {opener_line}.", self.tok.line)
            if self.tok.kind == "KW" and self.tok.value in stops:
                return body
            if self.tok.kind == "KW" and self.tok.value in self.closers:
                self.error(f"Βρήκα {self.tok.text} ενώ περίμενα {expected} για το {opener} "
                           f"της γραμμής {opener_line}. Έλεγξε ότι κάθε δομή κλείνει με τη σωστή λέξη και σειρά.")
            body.append(self.parse_statement())

    def parse_statement(self):
        t = self.tok
        if t.kind == "NUM" and self.toks[self.pos + 1].kind == "OP" and self.toks[self.pos + 1].value == ":":
            if not goto_enabled():
                self.error(f"Οι ετικέτες γραμμών («{t.text}:») δεν υπάρχουν στη ΓΛΩΣΣΑ· χρειάζονται μόνο για την "
                           f"GOTO, που ενεργοποιείται για επίδειξη από τις Ρυθμίσεις.")
            if not isinstance(t.value, int) or t.value < 0:
                self.error("Η ετικέτα πρέπει να είναι φυσικός αριθμός, π.χ. 10:")
            self.advance()
            self.advance()
            return A.Label(str(t.value), t.line)     # η εντολή της ίδιας γραμμής ακολουθεί κανονικά
        if t.kind == "ID" and t.value in GOTO_WORDS:
            self.error("Η ΠΗΓΑΙΝΕ_ΣΤΗΝ (GOTO) δεν υπάρχει στη ΓΛΩΣΣΑ του βιβλίου. Για επίδειξη στην τάξη "
                       "ενεργοποίησέ τη από Ρυθμίσεις → «GOTO (μόνο για επίδειξη)».")
        if t.kind == "ID":
            return self.parse_assignment()
        if t.kind != "KW":
            self.error(f"Δεν περίμενα {describe(t)} στην αρχή εντολής.")
        handler = {
            "ΓΡΑΨΕ": self.parse_write, "ΔΙΑΒΑΣΕ": self.parse_read, "ΑΝ": self.parse_if,
            "ΕΠΙΛΕΞΕ": self.parse_select, "ΓΙΑ": self.parse_for, "ΟΣΟ": self.parse_while,
            "ΑΡΧΗ_ΕΠΑΝΑΛΗΨΗΣ": self.parse_repeat, "ΚΑΛΕΣΕ": self.parse_call,
            "ΕΜΦΑΝΙΣΕ": self.parse_write, "ΕΚΤΥΠΩΣΕ": self.parse_write,
            "ΔΕΔΟΜΕΝΑ": self.parse_data, "ΑΠΟΤΕΛΕΣΜΑΤΑ": self.parse_results,
            "ΑΝΤΙΜΕΤΑΘΕΣΕ": self.parse_swap,
            "ΠΗΓΑΙΝΕ_ΣΤΗΝ": self.parse_goto, "GOTO": self.parse_goto,
        }.get(t.value)
        if handler is None:
            if t.value in ("ΜΕΤΑΒΛΗΤΕΣ", "ΣΤΑΘΕΡΕΣ"):
                if self.algorithm:
                    self.error("Στους αλγορίθμους δεν δηλώνονται μεταβλητές ή σταθερές.")
                self.error(f"Το τμήμα {t.value} πρέπει να βρίσκεται πριν από το ΑΡΧΗ.")
            self.error(f"Η λέξη {t.text} δεν μπορεί να ξεκινά εντολή.")
        return handler()

    def parse_lvalue(self):
        name = self.expect_id("όνομα μεταβλητής")
        if self.is_op("["):
            return A.Index(name.value, name.text, self.parse_indices(), name.line)
        return A.Name(name.value, name.text, name.line)

    def parse_indices(self) -> list:
        self.expect_op("[")
        idx = [self.parse_expr()]
        while self.is_op(","):
            self.advance()
            idx.append(self.parse_expr())
        self.expect_op("]", "για να κλείσει ο δείκτης του πίνακα")
        return idx

    def parse_goto(self):
        line = self.advance().line
        if self.tok.kind != "NUM" or not isinstance(self.tok.value, int):
            self.error("Μετά την ΠΗΓΑΙΝΕ_ΣΤΗΝ γράφεται ο αριθμός μιας γραμμής (ή ετικέτας), π.χ. GOTO 7")
        label = str(self.advance().value)
        self.end_of_statement()
        return A.Goto(label, line)

    def parse_swap(self):
        line = self.advance().line
        a = self.parse_lvalue()
        self.expect_op(",", "ανάμεσα στις δύο μεταβλητές της Αντιμετάθεσε (π.χ. Αντιμετάθεσε α, β)")
        b = self.parse_lvalue()
        if self.is_op(","):
            self.error("Η Αντιμετάθεσε ανταλλάσσει τις τιμές ακριβώς δύο μεταβλητών (ή στοιχείων πίνακα).")
        self.end_of_statement()
        return A.Swap(a, b, line)

    def parse_assignment(self):
        if self.tok.value == "ΑΝΤΙΜΕΤΑΘΕΣΕ" and not self.algorithm:
            self.error("Η εντολή Αντιμετάθεσε υπάρχει μόνο στους αλγορίθμους (ψευδογλώσσα). Στη ΓΛΩΣΣΑ η "
                       "αντιμετάθεση γίνεται με βοηθητική μεταβλητή: temp <- α, α <- β, β <- temp.")
        target = self.parse_lvalue()
        if self.is_op("="):
            self.error("Για εκχώρηση τιμής χρησιμοποίησε «<-» και όχι «=». "
                       "Το «=» στη ΓΛΩΣΣΑ σημαίνει σύγκριση.")
        if self.is_op("("):
            self.error(f"Για να καλέσεις τη διαδικασία {target.text} γράψε: ΚΑΛΕΣΕ {target.text}(...)")
        self.expect_op("<-", f"μετά το {target.text} (εκχώρηση τιμής)")
        node = A.Assign(target, self.parse_expr(), target.line)
        self.end_of_statement()
        return node

    def parse_data(self):
        t = self.advance()
        targets = self.parse_slashed_list("Δεδομένα")
        self.end_of_statement()
        return A.Read(targets, t.line, word="ΔΕΔΟΜΕΝΑ")

    def parse_results(self):
        t = self.advance()
        items = self.parse_slashed_list("Αποτελέσματα")
        self.end_of_statement()
        from .flowtext import expr_text  # μόνο για το «x =» της εμφάνισης
        return A.Write(items, t.line, word="ΑΠΟΤΕΛΕΣΜΑΤΑ", labels=[expr_text(e) for e in items])

    def parse_write(self):
        word_tok = self.tok
        line = self.advance().line
        items = []
        if self.tok.kind not in ("NL", "EOF"):
            items.append(self.parse_expr())
            while self.is_op(","):
                self.advance()
                items.append(self.parse_expr())
        self.end_of_statement()
        return A.Write(items, line, word=word_tok.value)

    def parse_read(self):
        line = self.advance().line
        targets = [self.parse_lvalue()]
        while self.is_op(","):
            self.advance()
            targets.append(self.parse_lvalue())
        self.end_of_statement()
        return A.Read(targets, line)

    def parse_if(self):
        start = self.advance()
        cond = self.parse_expr()
        self.expect_kw("ΤΟΤΕ", "στο τέλος της συνθήκης του ΑΝ")
        self.end_of_statement()
        branches = [(cond, self.parse_block({"ΑΛΛΙΩΣ_ΑΝ", "ΑΛΛΙΩΣ", "ΤΕΛΟΣ_ΑΝ"}, "ΑΝ", start.line), start.line)]
        else_body = None
        while self.is_kw("ΑΛΛΙΩΣ_ΑΝ"):
            l = self.advance().line
            c = self.parse_expr()
            self.expect_kw("ΤΟΤΕ", "στο τέλος της συνθήκης του ΑΛΛΙΩΣ_ΑΝ")
            self.end_of_statement()
            branches.append((c, self.parse_block({"ΑΛΛΙΩΣ_ΑΝ", "ΑΛΛΙΩΣ", "ΤΕΛΟΣ_ΑΝ"}, "ΑΝ", start.line), l))
        if self.is_kw("ΑΛΛΙΩΣ"):
            self.advance()
            self.end_of_statement()
            else_body = self.parse_block({"ΤΕΛΟΣ_ΑΝ"}, "ΑΝ", start.line)
        end = self.expect_kw("ΤΕΛΟΣ_ΑΝ")
        self.end_of_statement()
        return A.If(branches, else_body, start.line, end.line)

    def parse_select(self):
        start = self.advance()
        expr = self.parse_expr()
        self.end_of_statement()
        cases = []
        while self.is_kw("ΠΕΡΙΠΤΩΣΗ"):
            l = self.advance().line
            if self.is_kw("ΑΛΛΙΩΣ"):
                self.advance()
                items = None
            else:
                items = [self.parse_case_item()]
                while self.is_op(","):
                    self.advance()
                    items.append(self.parse_case_item())
            self.end_of_statement()
            body = self.parse_block({"ΠΕΡΙΠΤΩΣΗ", "ΤΕΛΟΣ_ΕΠΙΛΟΓΩΝ"}, "ΕΠΙΛΕΞΕ", start.line)
            cases.append(A.Case(items, body, l))
            if items is None and self.is_kw("ΠΕΡΙΠΤΩΣΗ"):
                self.error("Η ΠΕΡΙΠΤΩΣΗ ΑΛΛΙΩΣ πρέπει να είναι η τελευταία.")
        if not cases:
            self.error("Μετά το ΕΠΙΛΕΞΕ χρειάζεται τουλάχιστον μία ΠΕΡΙΠΤΩΣΗ.")
        end = self.expect_kw("ΤΕΛΟΣ_ΕΠΙΛΟΓΩΝ")
        self.end_of_statement()
        return A.Select(expr, cases, start.line, end.line)

    def parse_case_item(self):
        if self.tok.kind == "OP" and self.tok.value in REL_OPS:
            op = self.advance().value
            return ("rel", op, self.parse_additive())
        first = self.parse_additive()
        if self.is_op(".."):
            self.advance()
            return ("range", first, self.parse_additive())
        return ("eq", first)

    def parse_for(self):
        start = self.advance()
        var = self.parse_lvalue()
        self.expect_kw("ΑΠΟ", "στη ΓΙΑ (π.χ. ΓΙΑ i ΑΠΟ 1 ΜΕΧΡΙ 10)")
        a = self.parse_expr()
        if self.is_kw("ΜΕΧΡΙΣ_ΟΤΟΥ"):
            self.error("Στη ΓΙΑ γράφεται ΜΕΧΡΙ, όχι ΜΕΧΡΙΣ_ΟΤΟΥ.")
        self.expect_kw("ΜΕΧΡΙ", "στη ΓΙΑ")
        b = self.parse_expr()
        step = None
        if self.is_kw("ΜΕ_ΒΗΜΑ"):
            self.advance()
            step = self.parse_expr()
        if self.is_kw("ΕΠΑΝΑΛΑΒΕ"):
            self.error("Η ΓΙΑ δεν χρειάζεται ΕΠΑΝΑΛΑΒΕ (αυτό χρησιμοποιείται στην ΟΣΟ).")
        self.end_of_statement()
        body = self.parse_block({"ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ"}, "ΓΙΑ", start.line)
        end = self.advance()
        self.end_of_statement()
        return A.For(var, a, b, step, body, start.line, end.line)

    def parse_while(self):
        start = self.advance()
        cond = self.parse_expr()
        self.expect_kw("ΕΠΑΝΑΛΑΒΕ", "στο τέλος της συνθήκης της ΟΣΟ")
        self.end_of_statement()
        body = self.parse_block({"ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ"}, "ΟΣΟ", start.line)
        end = self.advance()
        self.end_of_statement()
        return A.While(cond, body, start.line, end.line)

    def parse_repeat(self):
        start = self.advance()
        self.end_of_statement()
        body = self.parse_block({"ΜΕΧΡΙΣ_ΟΤΟΥ"}, "ΑΡΧΗ_ΕΠΑΝΑΛΗΨΗΣ", start.line)
        end = self.advance()
        cond = self.parse_expr()
        self.end_of_statement()
        return A.Repeat(body, cond, start.line, end.line)

    def parse_call(self):
        start = self.advance()
        name = self.expect_id("όνομα διαδικασίας")
        args = []
        if self.is_op("("):
            args = self.parse_args()
        self.end_of_statement()
        return A.CallProc(name.value, name.text, args, start.line)

    def parse_args(self) -> list:
        self.expect_op("(")
        args = []
        if not self.is_op(")"):
            args.append(self.parse_expr())
            while self.is_op(","):
                self.advance()
                args.append(self.parse_expr())
        self.expect_op(")", "για να κλείσει η λίστα ορισμάτων")
        return args

    # ================= εκφράσεις =================
    # Προτεραιότητα (από χαμηλή σε υψηλή): Η, ΚΑΙ, ΟΧΙ, σχεσιακοί, + -, * / DIV MOD, πρόσημο, ^
    def parse_expr(self):
        left = self.parse_and()
        while self.is_kw("Η"):
            l = self.advance().line
            left = A.Binary("Η", left, self.parse_and(), l)
        return left

    def parse_and(self):
        left = self.parse_not()
        while self.is_kw("ΚΑΙ"):
            l = self.advance().line
            left = A.Binary("ΚΑΙ", left, self.parse_not(), l)
        return left

    def parse_not(self):
        if self.is_kw("ΟΧΙ"):
            l = self.advance().line
            return A.Unary("ΟΧΙ", self.parse_not(), l)
        return self.parse_relation()

    def parse_relation(self):
        left = self.parse_additive()
        if self.tok.kind == "OP" and self.tok.value in REL_OPS:
            t = self.advance()
            left = A.Binary(t.value, left, self.parse_additive(), t.line)
            if self.tok.kind == "OP" and self.tok.value in REL_OPS:
                self.error("Δεν επιτρέπονται διαδοχικές συγκρίσεις (π.χ. 1 < Χ < 5). "
                           "Γράψε: Χ > 1 ΚΑΙ Χ < 5")
        return left

    def parse_additive(self):
        left = self.parse_multiplicative()
        while self.is_op("+", "-"):
            t = self.advance()
            left = A.Binary(t.value, left, self.parse_multiplicative(), t.line)
        return left

    def parse_multiplicative(self):
        left = self.parse_unary()
        while self.is_op("*", "/") or self.is_kw("DIV", "MOD"):
            t = self.advance()
            left = A.Binary(t.value, left, self.parse_unary(), t.line)
        return left

    def parse_unary(self):
        if self.is_op("-", "+"):
            t = self.advance()
            return A.Unary(t.value, self.parse_unary(), t.line)
        return self.parse_power()

    def parse_power(self):
        base = self.parse_primary()
        if self.is_op("^"):
            t = self.advance()
            return A.Binary("^", base, self.parse_unary(), t.line)
        return base

    def parse_primary(self):
        t = self.tok
        if t.kind == "NUM":
            self.advance()
            return A.Num(t.value, t.line)
        if t.kind == "STR":
            self.advance()
            return A.Str(t.value, t.line)
        if self.is_kw("ΑΛΗΘΗΣ", "ΨΕΥΔΗΣ"):
            self.advance()
            return A.Bool(t.value == "ΑΛΗΘΗΣ", t.line)
        if self.is_op("("):
            self.advance()
            e = self.parse_expr()
            self.expect_op(")", "για να κλείσει η παρένθεση")
            return e
        if t.kind == "ID":
            self.advance()
            if self.is_op("("):
                return A.Call(t.value, t.text, self.parse_args(), t.line)
            if self.is_op("["):
                return A.Index(t.value, t.text, self.parse_indices(), t.line)
            return A.Name(t.value, t.text, t.line)
        if t.kind in ("NL", "EOF"):
            self.error("Η έκφραση είναι ημιτελής: λείπει κάτι στο τέλος της γραμμής.")
        self.error(f"Δεν περίμενα {describe(t)} μέσα σε έκφραση.")
