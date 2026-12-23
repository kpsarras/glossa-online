"""Κόμβοι του συντακτικού δέντρου (AST)."""
from dataclasses import dataclass, field


# ---------------- εκφράσεις ----------------
@dataclass
class Num:
    value: object
    line: int

@dataclass
class Str:
    value: str
    line: int

@dataclass
class Bool:
    value: bool
    line: int

@dataclass
class Name:          # απλή μεταβλητή/σταθερά ή ολόκληρος πίνακας
    name: str        # κανονικοποιημένο
    text: str        # όπως γράφτηκε
    line: int

@dataclass
class Index:         # στοιχείο πίνακα: Π[i, j]
    name: str
    text: str
    indices: list
    line: int

@dataclass
class Call:          # κλήση συνάρτησης (ενσωματωμένης ή του χρήστη)
    name: str
    text: str
    args: list
    line: int

@dataclass
class Unary:
    op: str
    operand: object
    line: int

@dataclass
class Binary:
    op: str
    left: object
    right: object
    line: int


# ---------------- εντολές ----------------
@dataclass
class Assign:
    target: object   # Name ή Index
    expr: object
    line: int

@dataclass
class Write:
    items: list
    line: int
    word: str = "ΓΡΑΨΕ"          # ΓΡΑΨΕ / ΕΜΦΑΝΙΣΕ / ΕΚΤΥΠΩΣΕ / ΑΠΟΤΕΛΕΣΜΑΤΑ
    labels: list | None = None   # για «Αποτελέσματα // x //»: τυπώνεται «x = …» σε κάθε γραμμή

@dataclass
class Swap:
    """Αλγόριθμοι: «Αντιμετάθεσε α, β» — οι δύο θέσεις (μεταβλητές ή στοιχεία πίνακα) ανταλλάσσουν τιμές."""
    a: object        # Name ή Index
    b: object
    line: int

@dataclass
class Label:         # ετικέτα «10:» (μόνο με ενεργοποιημένη την GOTO)
    name: str
    line: int

@dataclass
class Goto:          # ΠΗΓΑΙΝΕ_ΣΤΗΝ 10 — δεν υπάρχει στη ΓΛΩΣΣΑ του βιβλίου (μόνο για επίδειξη)
    label: str
    line: int

@dataclass
class Read:
    targets: list
    line: int
    word: str = "ΔΙΑΒΑΣΕ"        # ΔΙΑΒΑΣΕ / ΔΕΔΟΜΕΝΑ

@dataclass
class If:
    branches: list   # [(συνθήκη, εντολές, γραμμή)]
    else_body: list | None
    line: int
    end_line: int = 0

@dataclass
class Case:
    items: list | None   # None = ΑΛΛΙΩΣ· αλλιώς [("eq", e) | ("range", a, b) | ("rel", op, e)]
    body: list
    line: int

@dataclass
class Select:
    expr: object
    cases: list
    line: int
    end_line: int = 0

@dataclass
class For:
    var: object      # Name
    start: object
    end: object
    step: object | None
    body: list
    line: int
    end_line: int = 0

@dataclass
class While:
    cond: object
    body: list
    line: int
    end_line: int = 0

@dataclass
class Repeat:
    body: list
    cond: object
    line: int
    end_line: int = 0

@dataclass
class CallProc:
    name: str
    text: str
    args: list
    line: int


# ---------------- δομή προγράμματος ----------------
@dataclass
class VarDecl:
    name: str
    text: str
    vtype: str       # ΑΚΕΡΑΙΑ, ΠΡΑΓΜΑΤΙΚΗ, ΧΑΡΑΚΤΗΡΑΣ, ΛΟΓΙΚΗ
    dims: list       # εκφράσεις διαστάσεων (κενή λίστα = απλή μεταβλητή)
    line: int

@dataclass
class ConstDecl:
    name: str
    text: str
    expr: object
    line: int

@dataclass
class Block:         # κύριο πρόγραμμα ή υποπρόγραμμα
    kind: str        # ΠΡΟΓΡΑΜΜΑ, ΔΙΑΔΙΚΑΣΙΑ, ΣΥΝΑΡΤΗΣΗ
    name: str
    text: str
    params: list = field(default_factory=list)   # [(norm, text)]
    return_type: str | None = None
    consts: list = field(default_factory=list)
    vars: list = field(default_factory=list)
    body: list = field(default_factory=list)
    line: int = 0
    end_line: int = 0
    empty_types: list = field(default_factory=list)   # [(λέξη τύπου όπως γράφτηκε, γραμμή)] χωρίς μεταβλητές

@dataclass
class Program:
    main: Block
    subprograms: dict   # κανονικοποιημένο όνομα -> Block
    algorithm: bool = False   # ψευδογλώσσα: χωρίς δηλώσεις, δυναμικοί τύποι
