"""Λεκτικός αναλυτής: μετατρέπει τον κώδικα σε λεκτικές μονάδες (tokens)."""
import re
from dataclasses import dataclass

from ..keywords import ALG_KEYWORDS, CONSTANTS, GOTO_WORDS, KEYWORDS, TYPES, WORD_OPERATORS, fold_lookalikes, fold_names, goto_enabled, normalize
from .errors import GlossaSyntaxError

RESERVED = KEYWORDS | TYPES | WORD_OPERATORS | CONSTANTS


@dataclass
class Token:
    kind: str      # NUM, STR, ID, KW, OP, NL, EOF
    value: object  # για ID/KW: κανονικοποιημένο όνομα
    text: str      # όπως γράφτηκε
    line: int


TOKEN_RE = re.compile(
    r"""(?P<ws>[ \t\r]+)"""
    r"""|(?P<cmt>!.*)"""
    r"""|(?P<str>'[^'\n]*'|"[^"\n]*")"""
    r"""|(?P<badstr>['"][^\n]*)"""
    r"""|(?P<num>\d+\.\d+|\d+)"""
    r"""|(?P<word>[^\W\d]\w*)"""
    r"""|(?P<op><-|←|<=|>=|<>|≤|≥|≠|//|\.\.|[+\-*/^=<>()\[\],:])"""
    r"""|(?P<other>.)"""
)


OP_ALIASES = {"←": "<-", "≤": "<=", "≥": ">=", "≠": "<>"}


def tokenize(source: str, algorithm: bool = False) -> list[Token]:
    reserved = RESERVED | ALG_KEYWORDS if algorithm else RESERVED
    if goto_enabled():
        reserved = reserved | GOTO_WORDS
    tokens: list[Token] = []
    for lineno, raw in enumerate(source.split("\n"), start=1):
        line = raw
        # Συνέχεια εντολής: γραμμή που ξεκινά με & συνεχίζει την προηγούμενη
        if line.lstrip().startswith("&"):
            if tokens and tokens[-1].kind == "NL":
                tokens.pop()
            line = line.replace("&", " ", 1)
        for m in TOKEN_RE.finditer(line):
            kind, text = m.lastgroup, m.group()
            if kind in ("ws", "cmt"):
                continue
            if kind == "str":
                tokens.append(Token("STR", text[1:-1], text, lineno))
            elif kind == "badstr":
                raise GlossaSyntaxError(
                    "Το αλφαριθμητικό δεν κλείνει. Βάλε εισαγωγικό ( ' ) και στο τέλος του κειμένου.",
                    lineno)
            elif kind == "num":
                value = float(text) if "." in text else int(text)
                tokens.append(Token("NUM", value, text, lineno))
            elif kind == "word":
                norm = normalize(text)
                if norm not in reserved:
                    # λατινικά γράμματα που μοιάζουν με ελληνικά: στις λέξεις-κλειδιά ίδια (π.χ. «ΑN» με λατινικό N),
                    # στα ονόματα διαφορετικά (A ≠ Α), εκτός αν ζητηθεί αλλιώς στις Ρυθμίσεις
                    folded = fold_lookalikes(norm)
                    if folded in reserved or fold_names():
                        norm = folded
                tokens.append(Token("KW" if norm in reserved else "ID", norm, text, lineno))
            elif kind == "op":
                if text == "//" and not algorithm:
                    raise GlossaSyntaxError("Το «//» χρησιμοποιείται μόνο στους αλγορίθμους (Δεδομένα // … //).", lineno)
                tokens.append(Token("OP", OP_ALIASES.get(text, text), text, lineno))
            elif text == ";":
                raise GlossaSyntaxError("Η ΓΛΩΣΣΑ δεν χρησιμοποιεί «;» στο τέλος των εντολών· "
                                        "κάθε εντολή γράφεται απλά σε δική της γραμμή.", lineno)
            elif text == ".":
                raise GlossaSyntaxError("Μη αποδεκτή τελεία «.». Για δεκαδικούς γράψε π.χ. 3.5 "
                                        "και για διαστήματα στο ΕΠΙΛΕΞΕ 1..5", lineno)
            else:
                raise GlossaSyntaxError(f"Μη αποδεκτός χαρακτήρας «{text}».", lineno)
        if tokens and tokens[-1].kind != "NL":
            tokens.append(Token("NL", None, "τέλος γραμμής", lineno))
    last = tokens[-1].line if tokens else 1
    tokens.append(Token("EOF", None, "τέλος αρχείου", last))
    return tokens
