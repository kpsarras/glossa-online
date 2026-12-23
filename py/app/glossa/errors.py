"""Λάθη της ΓΛΩΣΣΑΣ, με αριθμό γραμμής για να φωτίζεται στον επεξεργαστή."""


class GlossaError(Exception):
    kind = "Λάθος"

    def __init__(self, message: str, line: int | None = None):
        super().__init__(message)
        self.message = message
        self.line = line

    def __str__(self) -> str:
        where = f" (γραμμή {self.line})" if self.line else ""
        return f"{self.kind}{where}: {self.message}"


class GlossaSyntaxError(GlossaError):
    kind = "Συντακτικό λάθος"


class GlossaRuntimeError(GlossaError):
    kind = "Λάθος εκτέλεσης"
