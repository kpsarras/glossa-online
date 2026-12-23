"""Λέξεις-κλειδιά της ΓΛΩΣΣΑΣ και βοηθητικές συναρτήσεις.

Το αρχείο αυτό θα το χρησιμοποιεί και ο διερμηνευτής (επόμενο βήμα),
γι' αυτό κρατάμε όλες τις λέξεις σε ένα σημείο.
"""
import unicodedata


def normalize(word: str) -> str:
    """Κεφαλαία χωρίς τόνους/διαλυτικά: 'Αρχή' -> 'ΑΡΧΗ'."""
    decomposed = unicodedata.normalize("NFD", word)
    no_accents = "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")
    return no_accents.upper()


def latin_hint(text: str) -> str:
    """Μήνυμα αν ένα όνομα έχει λατινικά γράμματα (το αγγλικό A δεν είναι το ελληνικό Α)."""
    import re
    letters = sorted(set(re.findall(r"[A-Za-z]", text)))
    if not letters:
        return ""
    return (f" Προσοχή: το «{text}» έχει λατινικά (αγγλικά) γράμματα ({', '.join(letters)})· "
            f"μήπως ήθελες ελληνικά;")


# Εντολές και δομές
KEYWORDS = {
    "ΠΡΟΓΡΑΜΜΑ", "ΤΕΛΟΣ_ΠΡΟΓΡΑΜΜΑΤΟΣ", "ΑΡΧΗ",
    "ΜΕΤΑΒΛΗΤΕΣ", "ΣΤΑΘΕΡΕΣ",
    "ΓΡΑΨΕ", "ΔΙΑΒΑΣΕ",
    "ΑΝ", "ΤΟΤΕ", "ΑΛΛΙΩΣ_ΑΝ", "ΑΛΛΙΩΣ", "ΤΕΛΟΣ_ΑΝ",
    "ΕΠΙΛΕΞΕ", "ΠΕΡΙΠΤΩΣΗ", "ΤΕΛΟΣ_ΕΠΙΛΟΓΩΝ",
    "ΓΙΑ", "ΑΠΟ", "ΜΕΧΡΙ", "ΜΕ_ΒΗΜΑ", "ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ",
    "ΟΣΟ", "ΕΠΑΝΑΛΑΒΕ", "ΑΡΧΗ_ΕΠΑΝΑΛΗΨΗΣ", "ΜΕΧΡΙΣ_ΟΤΟΥ",
    "ΔΙΑΔΙΚΑΣΙΑ", "ΤΕΛΟΣ_ΔΙΑΔΙΚΑΣΙΑΣ",
    "ΣΥΝΑΡΤΗΣΗ", "ΤΕΛΟΣ_ΣΥΝΑΡΤΗΣΗΣ", "ΚΑΛΕΣΕ",
}

# GOTO: ΔΕΝ υπάρχει στη ΓΛΩΣΣΑ του βιβλίου· μόνο για επίδειξη, όταν ενεργοποιηθεί στις Ρυθμίσεις
# («Γλώσσα → GOTO»). Τότε οι λέξεις γίνονται δεσμευμένες και επιτρέπονται ετικέτες «10:» στην αρχή γραμμής.
GOTO_WORDS = {"ΠΗΓΑΙΝΕ_ΣΤΗΝ", "GOTO"}
GOTO = {"enabled": False}


def set_goto(on: bool):
    GOTO["enabled"] = bool(on)


def goto_enabled() -> bool:
    return GOTO["enabled"]


# Επιπλέον λέξεις της ψευδογλώσσας (Αλγόριθμοι) — δεσμευμένες μόνο σε αλγόριθμο
ALG_KEYWORDS = {"ΑΛΓΟΡΙΘΜΟΣ", "ΤΕΛΟΣ", "ΔΕΔΟΜΕΝΑ", "ΑΠΟΤΕΛΕΣΜΑΤΑ", "ΕΜΦΑΝΙΣΕ", "ΕΚΤΥΠΩΣΕ", "ΑΝΤΙΜΕΤΑΘΕΣΕ"}


def is_algorithm(source: str) -> bool:
    """Ο κώδικας είναι αλγόριθμος (ψευδογλώσσα) αν η πρώτη λέξη είναι «Αλγόριθμος»."""
    for line in source.split("\n"):
        stripped = line.split("!", 1)[0].strip()
        if stripped:
            return normalize(stripped.split()[0]) == "ΑΛΓΟΡΙΘΜΟΣ"
    return False


# Τύποι δεδομένων
TYPES = {
    "ΑΚΕΡΑΙΕΣ", "ΠΡΑΓΜΑΤΙΚΕΣ", "ΧΑΡΑΚΤΗΡΕΣ", "ΛΟΓΙΚΕΣ",
    "ΑΚΕΡΑΙΑ", "ΠΡΑΓΜΑΤΙΚΗ", "ΧΑΡΑΚΤΗΡΑΣ", "ΛΟΓΙΚΗ",
}

# Λογικοί και αριθμητικοί τελεστές-λέξεις
WORD_OPERATORS = {"ΚΑΙ", "Η", "ΟΧΙ", "DIV", "MOD"}

# Λογικές σταθερές
CONSTANTS = {"ΑΛΗΘΗΣ", "ΨΕΥΔΗΣ"}

# Ενσωματωμένες συναρτήσεις
BUILTINS = {"Α_Μ", "Α_Τ", "Τ_Ρ", "ΗΜ", "ΣΥΝ", "ΕΦ", "ΛΟΓ", "Ε"}

# Γραμμές μετά τις οποίες αυξάνεται η εσοχή (auto-indent)
INDENT_IF_EQUALS = {"ΑΡΧΗ", "ΑΛΛΙΩΣ", "ΑΡΧΗ_ΕΠΑΝΑΛΗΨΗΣ", "ΜΕΤΑΒΛΗΤΕΣ", "ΣΤΑΘΕΡΕΣ"}
INDENT_IF_STARTS = ("ΓΙΑ ", "ΕΠΙΛΕΞΕ ", "ΠΕΡΙΠΤΩΣΗ ", "ΑΛΓΟΡΙΘΜΟΣ ")
INDENT_IF_ENDS = ("ΤΟΤΕ", "ΕΠΑΝΑΛΑΒΕ")


# Ονομασίες τμημάτων με τόνους, για τα μηνύματα: (ονομαστική, γενική)
BLOCK_NAMES = {
    "ΠΡΟΓΡΑΜΜΑ": ("πρόγραμμα", "του προγράμματος"),
    "ΔΙΑΔΙΚΑΣΙΑ": ("διαδικασία", "της διαδικασίας"),
    "ΣΥΝΑΡΤΗΣΗ": ("συνάρτηση", "της συνάρτησης"),
    "ΑΛΓΟΡΙΘΜΟΣ": ("αλγόριθμος", "του αλγορίθμου"),
}


# ---------- αγγλικοί χαρακτήρες ----------
# Αντιστοίχιση θέσεων πλήκτρων: αγγλικό → ελληνικό πληκτρολόγιο (όταν ξεχνάμε να αλλάξουμε γλώσσα)
KEYBOARD_EN_TO_GR = {
    "a": "α", "b": "β", "c": "ψ", "d": "δ", "e": "ε", "f": "φ", "g": "γ", "h": "η", "i": "ι",
    "j": "ξ", "k": "κ", "l": "λ", "m": "μ", "n": "ν", "o": "ο", "p": "π", "r": "ρ", "s": "σ",
    "t": "τ", "u": "θ", "v": "ω", "w": "ς", "x": "χ", "y": "υ", "z": "ζ",
}
# Οι DIV και MOD γράφονται με αγγλικά· αν πληκτρολογηθούν με «λάθος» πληκτρολόγιο τις επαναφέρουμε
LATIN_WORDS = {"ΔΙΩ": "DIV", "ΜΟΔ": "MOD"}

# Λατινικά κεφαλαία που μοιάζουν με ελληνικά. Στις λέξεις-κλειδιά θεωρούνται πάντα ίδια («ΑN» με λατινικό N
# = ΑΝ). Στα ονόματα μεταβλητών, όπως στη ΓΛΩΣΣΑ, το λατινικό A είναι ΑΛΛΗ μεταβλητή από το ελληνικό Α —
# εκτός αν ο χρήστης ενεργοποιήσει τη ρύθμιση «lang/fold_latin».
_LOOKALIKE = str.maketrans("ABEZHIKMNOPTXY", "ΑΒΕΖΗΙΚΜΝΟΡΤΧΥ")
_FOLD_NAMES = False


def fold_lookalikes(name: str) -> str:
    return name.translate(_LOOKALIKE)


def set_fold_names(on: bool):
    global _FOLD_NAMES
    _FOLD_NAMES = bool(on)


def fold_names() -> bool:
    return _FOLD_NAMES


def to_upper_greek(text: str) -> str:
    """Κεφαλαία χωρίς τόνους (το ς γίνεται Σ)."""
    return normalize(text)


def transliterate_keyboard(word: str) -> str:
    """Τι θα είχε γραφτεί αν το πληκτρολόγιο ήταν στα ελληνικά (π.χ. «programma» → «προγραμμα»)."""
    return "".join(KEYBOARD_EN_TO_GR.get(ch.lower(), ch) for ch in word)


GREEKLISH_DIGRAPHS = [("ps", "ψ"), ("ks", "ξ"), ("th", "θ"), ("ch", "χ"), ("kh", "χ")]
GREEKLISH = {"a": "α", "b": "β", "v": "β", "g": "γ", "d": "δ", "e": "ε", "z": "ζ", "h": "η", "i": "ι",
             "k": "κ", "l": "λ", "m": "μ", "n": "ν", "o": "ο", "p": "π", "r": "ρ", "s": "σ", "t": "τ",
             "y": "υ", "u": "υ", "f": "φ", "w": "ω", "c": "κ", "q": "κ", "j": "τζ"}


def _phonetic(greek_upper: str) -> str:
    """Κλειδί «προφοράς»: τα Η/Υ/ΕΙ/ΟΙ ως Ι, Ω ως Ο, Ξ/Ψ ως ΚΣ/ΠΣ, ΕΥ/ΑΥ ως ΕΒ/ΑΒ."""
    t = greek_upper
    for a, b in (("ΕΙ", "Ι"), ("ΟΙ", "Ι"), ("ΕΥ", "ΕΒ"), ("ΑΥ", "ΑΒ"), ("Ξ", "ΚΣ"), ("Ψ", "ΠΣ")):
        t = t.replace(a, b)
    return t.translate(str.maketrans("ΗΥΩ", "ΙΙΟ"))


def _greeklish_variants(word: str) -> list[str]:
    w = word.lower()
    for a, b in GREEKLISH_DIGRAPHS:
        w = w.replace(a, b)
    variants = [""]
    for ch in w:
        if ch == "x":                       # το x είναι συνήθως χ, μερικές φορές ξ
            opts = ["χ", "ξ"]
        else:
            opts = [GREEKLISH.get(ch, ch)]
        variants = [v + o for v in variants for o in opts][:16]
    return [normalize(v) for v in variants]


# Λέξεις που γίνονται αυτόματα ΚΕΦΑΛΑΙΑ στο πρόγραμμα, ακόμη κι αν ο χρήστης γράφει τις μεταβλητές με μικρά
UPPER_WORDS = KEYWORDS | TYPES | WORD_OPERATORS | CONSTANTS | BUILTINS


def keyword_upper(word: str, final: bool) -> str | None:
    """Αν η λέξη (π.χ. «διάβασε») είναι δεσμευμένη, επιστρέφει τη μορφή της με κεφαλαία («ΔΙΑΒΑΣΕ»).
    final=False: η λέξη μόλις συμπληρώθηκε αλλά ο χρήστης μπορεί να συνεχίσει να γράφει — μετατρέπεται μόνο αν
    καμία άλλη δεσμευμένη λέξη δεν ξεκινά με αυτήν (π.χ. το «τελος» περιμένει, μπορεί να γίνει «τελος_αν»)."""
    w = normalize(word)
    words = UPPER_WORDS | GOTO_WORDS if GOTO["enabled"] else UPPER_WORDS
    if w not in words or w == word:
        return None
    if not final and (len(w) < 3 or any(o != w and o.startswith(w) for o in words)):
        return None
    return w


_RESERVED_FOR_FIX = KEYWORDS | TYPES | CONSTANTS | BUILTINS | {"ΚΑΙ", "ΟΧΙ"} | (ALG_KEYWORDS - {"ΤΕΛΟΣ"})
_PHONETIC_INDEX = {_phonetic(w): w for w in _RESERVED_FOR_FIX}


def latin_reserved_fix(word: str, algorithm: bool = False) -> str | None:
    """Αν μια λέξη γραμμένη με λατινικά είναι δεσμευμένη λέξη (ή ενσωματωμένη συνάρτηση) της ΓΛΩΣΣΑΣ —
    είτε επειδή το πληκτρολόγιο ήταν στα αγγλικά (π.χ. «grace») είτε γραμμένη σε greeklish
    (π.χ. «grapse») — επιστρέφει τη σωστή ελληνική. DIV/MOD και λέξεις ενός γράμματος μένουν ως έχουν."""
    if len(word) < 2 or not any("a" <= ch.lower() <= "z" for ch in word):
        return None
    if normalize(word) in ("DIV", "MOD"):
        return None
    reserved = _RESERVED_FOR_FIX | ({"ΤΕΛΟΣ"} if algorithm else set())
    cand = normalize(transliterate_keyboard(word))
    if cand in reserved:
        return cand
    for v in _greeklish_variants(word):
        ph = _phonetic(v)
        hit = _PHONETIC_INDEX.get(ph) or ("ΤΕΛΟΣ" if algorithm and ph == "ΤΕΛΟΣ" else None)
        if hit:
            return hit
    return None


def latin_prefix_forms(prefix: str) -> list[str]:
    """Φωνητικές μορφές ενός λατινικού προθέματος (πληκτρολόγιο + greeklish), για τη λίστα συμπλήρωσης."""
    if not any("a" <= ch.lower() <= "z" for ch in prefix):
        return []
    forms = {_phonetic(normalize(transliterate_keyboard(prefix)))}
    forms.update(_phonetic(v) for v in _greeklish_variants(prefix))
    return list(forms)


def phonetic_key(word: str) -> str:
    return _phonetic(normalize(word))


# Ορθογραφία των λέξεων όπως γράφονται στους αλγορίθμους (σχολικό βιβλίο)
ALG_SPELLING = {
    "ΑΛΓΟΡΙΘΜΟΣ": "Αλγόριθμος", "ΤΕΛΟΣ": "Τέλος", "ΔΕΔΟΜΕΝΑ": "Δεδομένα", "ΑΠΟΤΕΛΕΣΜΑΤΑ": "Αποτελέσματα",
    "ΔΙΑΒΑΣΕ": "Διάβασε", "ΑΝΤΙΜΕΤΑΘΕΣΕ": "Αντιμετάθεσε", "ΕΜΦΑΝΙΣΕ": "Εμφάνισε", "ΕΚΤΥΠΩΣΕ": "Εκτύπωσε", "ΓΡΑΨΕ": "Εμφάνισε",
    "ΑΝ": "Αν", "ΤΟΤΕ": "τότε", "ΑΛΛΙΩΣ_ΑΝ": "αλλιώς_αν", "ΑΛΛΙΩΣ": "αλλιώς", "ΤΕΛΟΣ_ΑΝ": "Τέλος_αν",
    "ΕΠΙΛΕΞΕ": "Επίλεξε", "ΠΕΡΙΠΤΩΣΗ": "Περίπτωση", "ΤΕΛΟΣ_ΕΠΙΛΟΓΩΝ": "Τέλος_επιλογών",
    "ΓΙΑ": "Για", "ΑΠΟ": "από", "ΜΕΧΡΙ": "μέχρι", "ΜΕ_ΒΗΜΑ": "με_βήμα", "ΤΕΛΟΣ_ΕΠΑΝΑΛΗΨΗΣ": "Τέλος_επανάληψης",
    "ΟΣΟ": "Όσο", "ΕΠΑΝΑΛΑΒΕ": "επανάλαβε", "ΑΡΧΗ_ΕΠΑΝΑΛΗΨΗΣ": "Αρχή_επανάληψης", "ΜΕΧΡΙΣ_ΟΤΟΥ": "Μέχρις_ότου",
    "ΚΑΛΕΣΕ": "Κάλεσε", "ΔΙΑΔΙΚΑΣΙΑ": "Διαδικασία", "ΣΥΝΑΡΤΗΣΗ": "Συνάρτηση",
    "ΤΕΛΟΣ_ΔΙΑΔΙΚΑΣΙΑΣ": "Τέλος_διαδικασίας", "ΤΕΛΟΣ_ΣΥΝΑΡΤΗΣΗΣ": "Τέλος_συνάρτησης",
    "ΚΑΙ": "και", "Η": "ή", "ΟΧΙ": "όχι", "ΑΛΗΘΗΣ": "Αληθής", "ΨΕΥΔΗΣ": "Ψευδής",
}


def alg_spell(text: str) -> str:
    """Μετατρέπει τις δεσμευμένες λέξεις ενός κειμένου στην ορθογραφία των αλγορίθμων."""
    import re as _re
    return _re.sub(r"[^\W\d]\w*", lambda m: ALG_SPELLING.get(normalize(m.group()), m.group()), text)
