"""Task state owned by the DSH controller."""

from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from typing import Any
from uuid import uuid4


class TaskStatus(str, Enum):
    PENDING = "pending"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    TIMED_OUT = "timed_out"
    MAX_ITERATIONS = "max_iterations"


class TaskKind(str, Enum):
    DEFAULT = "default"
    REPOSITORY_ANALYSIS = "repository_analysis"
    REPOSITORY_INSPECTION = "repository_inspection"
    REPOSITORY_CHANGE = "repository_change"


@dataclass(frozen=True)
class InvocationEvidence:
    """Runtime-owned metadata for the current invocation, without output text."""

    role: str
    adapter: str
    invocation_index: int
    allow_workspace_write: bool
    stop_reason: str | None = None
    success: bool = False
    cleanup_ok: bool = False
    output_bytes: int | None = None
    output_sha256: str | None = None
    codex_app_server_spawn_failed: bool = False


@dataclass(frozen=True)
class ModelObservation:
    """CLI model metadata for one completed workflow phase."""

    role: str
    adapter: str
    invocation_index: int
    requested_model: str | None
    reported_model: str | None


@dataclass
class TaskState:
    goal: str
    workspace_id: str = "dsh.main"
    max_iterations: int = 1
    timeout_seconds: float = 30.0
    task_id: str = field(default_factory=lambda: str(uuid4()))
    status: TaskStatus = TaskStatus.PENDING
    iteration: int = 0
    result: Any = None
    last_invocation_result: Any = None
    error: str | None = None
    artifacts: list[str] = field(default_factory=list)
    created_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    allow_workspace_write: bool = False
    task_kind: TaskKind = TaskKind.DEFAULT
    invocation_evidence: InvocationEvidence | None = field(default=None, init=False)
    model_observations: list[ModelObservation] = field(default_factory=list, init=False)

    def __post_init__(self) -> None:
        if not isinstance(self.task_kind, TaskKind):
            raise TypeError("task_kind must be a TaskKind")
        if (
            self.task_kind is TaskKind.REPOSITORY_ANALYSIS
            and self.allow_workspace_write
        ):
            raise ValueError("Repository Analysis tasks must be read-only")
        if self.task_kind is TaskKind.REPOSITORY_INSPECTION:
            if self.allow_workspace_write:
                raise ValueError("Repository Inspection tasks must be read-only")
            if self.max_iterations != 1:
                raise ValueError(
                    "Repository Inspection tasks require exactly 1 iteration"
                )
        if self.task_kind is TaskKind.REPOSITORY_CHANGE:
            if not self.allow_workspace_write:
                raise ValueError(
                    "Repository Change tasks require workspace write authority"
                )
            if self.max_iterations < 2:
                raise ValueError(
                    "Repository Change tasks require at least 2 iterations"
                )

    def apply_success(self, result: Any) -> None:
        self.result = result
        self.status = TaskStatus.COMPLETED

    def apply_failure(self, error: str) -> None:
        self.error = error
        self.status = TaskStatus.FAILED
