"""Εκφράσεις της ΓΛΩΣΣΑΣ ξανά σε κείμενο (για διαγράμματα και μηνύματα)."""
from . import ast as A

PREC = {"Η": 1, "ΚΑΙ": 2, "=": 4, "<>": 4, "<": 4, ">": 4, "<=": 4, ">=": 4,
        "+": 5, "-": 5, "*": 6, "/": 6, "DIV": 6, "MOD": 6, "^": 8}
SYMBOL = {"<=": "≤", ">=": "≥", "<>": "≠"}


def expr_text(e, parent: int = 0) -> str:
    t = type(e)
    if t is A.Num:
        return str(e.value)
    if t is A.Str:
        return f"'{e.value}'"
    if t is A.Bool:
        return "ΑΛΗΘΗΣ" if e.value else "ΨΕΥΔΗΣ"
    if t is A.Name:
        return e.text
    if t is A.Index:
        return f"{e.text}[{', '.join(expr_text(i) for i in e.indices)}]"
    if t is A.Call:
        return f"{e.text}({', '.join(expr_text(a) for a in e.args)})"
    if t is A.Unary:
        if e.op == "ΟΧΙ":
            s, p = "ΟΧΙ " + expr_text(e.operand, 3), 3
        else:
            s, p = e.op + expr_text(e.operand, 7), 7
        return f"({s})" if p < parent else s
    if t is A.Binary:
        p = PREC[e.op]
        if e.op == "^":
            s = f"{expr_text(e.left, p + 1)}^{expr_text(e.right, p)}"
        else:
            s = f"{expr_text(e.left, p)} {SYMBOL.get(e.op, e.op)} {expr_text(e.right, p + 1)}"
        return f"({s})" if p < parent else s
    return "?"


def target_text(t) -> str:
    return expr_text(t)


