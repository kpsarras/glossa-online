"""Η γραμμή «! Τυχαία: ΒΑΘΜΟΣ 1..100, ΦΥΛΟ Α/Κ, Χ επώνυμο»: τι τυχαίες τιμές παίρνει κάθε μεταβλητή στις ΔΙΑΒΑΣΕ.

Υπάρχει μόνο στην online έκδοση. Για τη ΓΛΩΣΣΑ είναι σχόλιο. Όποια μεταβλητή δεν αναφέρεται, ακολουθεί το app/randinput.py.
"""
import random
import re
from decimal import Decimal

from app.keywords import fold_lookalikes, normalize
from app.coach import _walk
from app.glossa import ast
from app.randinput import NUM_RULES, SMALL_NAMES, TEXT_RULES, is_text_name, random_value

LINE = re.compile(r"\s*!\s*ΤΥΧΑΙ(?:Α|ΕΣ)(?:\s+ΤΙΜΕΣ)?\s*:")
NUMBER = r"[+-]?\d+(?:\.\d+)?"
RANGE = re.compile(rf"({NUMBER})\s*(?:\.\.\.?|…)\s*({NUMBER})")
ENTRY = re.compile(r"([^\W\d]\w*)\s*(?:\[[^\]]*\])?\s*[=:]?\s*(.*)", re.S)
QUOTES = {"'": "'", '"': '"', "«": "»", "‘": "’", "“": "”"}

# κατηγορία -> όνομα μεταβλητής για το οποίο οι κανόνες των Windows δίνουν τέτοιες τιμές
CATEGORIES = {"όνομα": "ΟΝΟΜΑ", "επώνυμο": "ΕΠΩΝΥΜΟ", "ονοματεπώνυμο": "ΟΝΟΜΑΤΕΠΩΝΥΜΟ", "πόλη": "ΠΟΛΗ", "ομάδα": "ΟΜΑΔΑ",
              "προϊόν": "ΠΡΟΙΟΝ", "μήνας": "ΜΗΝΑΣ", "ημέρα": "ΗΜΕΡΑ", "χρώμα": "ΧΡΩΜΑ"}
NUMERIC = ("ΑΚΕΡΑΙΑ", "ΠΡΑΓΜΑΤΙΚΗ")


def _key(name):
    return fold_lookalikes(normalize(name.split("[")[0].strip()))


BY_KEY = {_key(label): name for label, name in CATEGORIES.items()}


def _split(text, sep):
    """Χωρίζει στο sep, εκτός αν βρίσκεται μέσα σε εισαγωγικά ή αγκύλες."""
    parts, start, close = [], 0, ""
    for i, ch in enumerate(text):
        if close:
            close = "" if ch == close else close
        elif ch == "[":
            close = "]"
        elif ch in QUOTES and QUOTES[ch] in text[i + 1:]:
            close = QUOTES[ch]
        elif ch == sep:
            parts.append(text[start:i].strip())
            start = i + 1
    return [*parts, text[start:].strip()]


def _is_quoted(s):
    return len(s) > 1 and QUOTES.get(s[0]) == s[-1]


class Rule:
    """Τι τιμές παίρνει μια μεταβλητή. ValueError με το μήνυμα για τον χρήστη, αν δεν βγαίνει νόημα."""

    def __init__(self, text, spec):
        self.text = text
        self.category = self.options = None
        if m := RANGE.fullmatch(spec):
            self.lo, self.hi = Decimal(m[1]), Decimal(m[2])
            self.decimals = max(-self.lo.as_tuple().exponent, -self.hi.as_tuple().exponent)
            if self.lo > self.hi:
                raise ValueError(f"Στο «{text}» το πρώτο όριο ({m[1]}) είναι μεγαλύτερο από το δεύτερο ({m[2]}).")
            return
        options = [o for o in _split(spec, "/") if o]
        if not options:
            raise ValueError(f"Δεν λέει τι τιμές παίρνει το «{text}». Γράψε π.χ. {text} 1..100 ή {text} Α/Κ.")
        if len(options) == 1 and not _is_quoted(spec) and not re.fullmatch(NUMBER, spec):
            self.category = BY_KEY.get(_key(spec))
            if m := re.fullmatch(rf"({NUMBER})\s*[-–]\s*({NUMBER})", spec):
                raise ValueError(f"Τα όρια γράφονται με δύο τελείες: {text} {m[1]}..{m[2]}.")
            if self.category is None:
                raise ValueError(f"Δεν κατάλαβα το «{spec}» για το «{text}». Γράψε όρια (1..100), επιλογές (Α/Κ) ή μια "
                                 f"κατηγορία: {', '.join(CATEGORIES)}. Για μία σταθερή τιμή βάλε εισαγωγικά.")
            return
        self.options = [o[1:-1] if _is_quoted(o) else o for o in options]

    def problem(self, vtype):
        """Γιατί δεν ταιριάζει στον τύπο της μεταβλητής ("" αν ταιριάζει)."""
        if vtype not in NUMERIC:
            return ""
        kind = "ακέραια" if vtype == "ΑΚΕΡΑΙΑ" else "πραγματική"
        if self.category:
            return f"Η μεταβλητή «{self.text}» είναι {kind} και δεν μπορεί να πάρει κείμενο."
        if self.options:
            pattern = r"[+-]?\d+" if vtype == "ΑΚΕΡΑΙΑ" else NUMBER
            bad = next((o for o in self.options if not re.fullmatch(pattern, o)), None)
            return "" if bad is None else (f"Η μεταβλητή «{self.text}» είναι {kind} και δεν μπορεί να πάρει την τιμή «{bad}».")
        if vtype == "ΑΚΕΡΑΙΑ" and self.decimals:
            return f"Η μεταβλητή «{self.text}» είναι ακέραια, οπότε και τα όριά της πρέπει να είναι ακέραιοι."
        return ""

    def value(self, vtype, r):
        if self.category:
            return random_value(self.category, "ΧΑΡΑΚΤΗΡΑΣ", r)
        if self.options:
            return r.choice(self.options)
        decimals = self.decimals or (2 if vtype == "ΠΡΑΓΜΑΤΙΚΗ" else 0)
        scale = 10 ** decimals
        v = Decimal(r.randint(int(self.lo * scale), int(self.hi * scale))).scaleb(-decimals)
        s = f"{v:f}"
        return s.rstrip("0").rstrip(".") if "." in s else s


def _first(rules, name):
    return next((i for i, rule in enumerate(rules) if any(normalize(name).startswith(p) for p in rule[0])), None)


def _suggest(name, vtype):
    """Μια αρχική πρόταση για μεταβλητή του προγράμματος, κοντά στις τιμές που θα έπαιρνε και μόνη της."""
    if vtype == "ΧΑΡΑΚΤΗΡΑΣ" or (vtype is None and is_text_name(name)):
        rule = _first(TEXT_RULES, name)
        if rule is not None:
            for label, example in CATEGORIES.items():
                if _first(TEXT_RULES, example) == rule:
                    return label
            words = TEXT_RULES[rule][0]
            return "Α/Κ" if "ΦΥΛ" in words else "ΝΑΙ/ΟΧΙ" if "ΑΠΑΝΤ" in words else "Α/Β/Γ"
        return "όνομα"
    if normalize(name) in SMALL_NAMES:
        return "5..20"
    rule = _first(NUM_RULES, name)
    return "1..100" if rule is None else f"{NUM_RULES[rule][1]}..{NUM_RULES[rule][2]}"


def suggestion(code, program):
    """Για το «?» δίπλα στις τυχαίες τιμές: η υπάρχουσα γραμμή (found) ή μια έτοιμη για τις ΔΙΑΒΑΣΕ του προγράμματος, και μετά
    από ποια γραμμή μπαίνει."""
    for n, line in enumerate(code.split("\n"), 1):
        if LINE.match(normalize(line)):
            return {"found": n, "text": line.strip()}
    entries = {}
    for block in [program.main, *program.subprograms.values()]:
        types = {_key(d.text): d.vtype for d in block.vars}
        for s, _ in _walk(block.body):
            for t in s.targets if isinstance(s, ast.Read) else ():
                vtype = types.get(_key(t.text))
                if vtype != "ΛΟΓΙΚΗ":
                    entries.setdefault(_key(t.text), f"{t.text} {_suggest(t.text, vtype)}")
    return {"after": program.main.line, "text": f"! Τυχαία: {', '.join(entries.values())}" if entries else ""}


class RandomSpec:
    """rules: μεταβλητή -> Rule. problems: (γραμμή, μήνυμα) για ό,τι δεν μπορεί να εφαρμοστεί."""

    def __init__(self, code, program=None):
        self.rules, self.problems = {}, []
        lines = code.split("\n")
        found = [(n, line.split(":", 1)[1]) for n, line in enumerate(lines, 1) if LINE.match(normalize(line))]
        if not found:
            return
        types = self._types(lines, program)
        for number, text in found:
            for name, spec in self._entries(number, text):
                key = _key(name)
                if key not in types:
                    self.problems.append((number, f"Δεν υπάρχει μεταβλητή «{name}» στο πρόγραμμα."))
                    continue
                try:
                    rule = Rule(name, spec)
                    problems = [rule.problem(t) for t in types[key]]
                    if all(problems):
                        raise ValueError(problems[0])
                    self.rules[key] = rule
                except ValueError as e:
                    self.problems.append((number, f"{e} Οι τυχαίες τιμές για το «{name}» μένουν οι συνηθισμένες."))

    def _entries(self, number, text):
        entries = []
        for part in _split(text, ","):
            if m := ENTRY.fullmatch(part):
                entries.append((m[1], m[2]))
            elif part:
                if entries and re.match(r"\d", part):      # 1,50..2,10
                    entries.pop()
                self.problems.append((number, f"Δεν κατάλαβα το «{part}» στις τυχαίες τιμές. Κάθε κομμάτι αρχίζει με το όνομα της "
                                              "μεταβλητής, και τα δεκαδικά γράφονται με τελεία, π.χ. ΥΨΟΣ 1.50..2.10."))
        return entries

    @staticmethod
    def _types(lines, program):
        """όνομα -> τύποι στα διάφορα τμήματα. Στους αλγορίθμους δεν υπάρχουν δηλώσεις: κάθε λέξη του κώδικα, χωρίς τύπο."""
        types = {}
        for block in [program.main, *program.subprograms.values()] if program else []:
            for d in block.vars:
                types.setdefault(_key(d.text), []).append(d.vtype)
        if not types:
            for line in lines:
                for word in re.findall(r"[^\W\d]\w*", line.split("!", 1)[0]):
                    types.setdefault(_key(word), [None])
        return types

    def value(self, name, vtype, rng=None):
        rule = self.rules.get(_key(name))
        if rule is None or rule.problem(vtype):
            return random_value(name, vtype, rng)
        return rule.value(vtype, rng or random)
