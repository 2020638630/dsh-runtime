"""Business settlement for a completed Codex Inspector invocation."""

from .runtime.plugin import PluginResult


CODEX_INSPECTION_COMPLETE = "DSH_INSPECTION: COMPLETE"
CODEX_INSPECTION_INCONCLUSIVE = "DSH_INSPECTION: INCONCLUSIVE"


def codex_inspection_error(result: PluginResult) -> str | None:
    if not result.inspection_evidence_observed:
        return "Codex inspection could not confirm repository evidence"
    lines = [
        line.strip() for line in result.output.splitlines() if line.strip()
    ] if isinstance(result.output, str) else []
    markers = [line for line in lines if line.startswith("DSH_INSPECTION:")]
    # A model assertion by itself is not evidence. Conversely, a successful
    # read by itself doesn't mean the Inspector could answer the question.
    if markers != [CODEX_INSPECTION_COMPLETE] or len(lines) < 2 or lines[-1] != markers[0]:
        return "Codex inspection did not confirm an answer backed by evidence"
    return None
