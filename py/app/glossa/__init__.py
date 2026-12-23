"""Ο πυρήνας της ΓΛΩΣΣΑΣ: λεκτική/συντακτική ανάλυση και εκτέλεση."""
from .errors import GlossaError, GlossaRuntimeError, GlossaSyntaxError
from .interpreter import InputRequest, Interpreter, OutputEvent, StepEvent, StopProgram, format_value
from .parser import parse
from .analyzer import Diagnostic, analyze
