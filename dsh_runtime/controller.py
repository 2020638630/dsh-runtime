"""DSH-owned bounded task loop."""

import hashlib
import time
from dataclasses import replace

from .inspection import codex_inspection_error
from .observability.logger import record
from .observability.progress import record_phase
from .observability.activity import invocation_activity
from .planner import SimplePlanner
from .runtime.executor import Executor
from .runtime.plugin import ExecutionContext, StopReason
from .runtime.registry import PluginRegistry
from .state import InvocationEvidence, ModelObservation, TaskKind, TaskState, TaskStatus
from .workspace.manager import WorkspaceManager, WorkspaceResolutionError


class DSHController:
    def __init__(
        self,
        registry: PluginRegistry,
        planner: SimplePlanner | None = None,
        workspace_manager: WorkspaceManager | None = None,
    ) -> None:
        self.executor = Executor(registry)
        self.planner = planner or SimplePlanner()
        self.workspace_manager = workspace_manager or WorkspaceManager()

    async def run(self, task: TaskState) -> TaskState:
        started = time.perf_counter()
        task.status = TaskStatus.RUNNING
        task.invocation_evidence = None
        task.model_observations.clear()
        record("task_started", task_id=task.task_id, workspace_id=task.workspace_id)

        # Invocation budget is checked before the initial Planner evaluation.
        if task.iteration >= task.max_iterations:
            return self._max_iterations(task, started)

        decision = self.planner.next_action(task)
        if decision.is_terminal:
            task.error = "planner returned terminal decision before invocation"
            task.status = TaskStatus.FAILED
            record(
                "task_failed",
                task_id=task.task_id,
                workspace_id=task.workspace_id,
                error=task.error,
                stop_reason=StopReason.FAILED.value,
            )
            return task

        while True:
            task.invocation_evidence = None
            try:
                cwd = self.workspace_manager.resolve_cwd(task.workspace_id)
            except WorkspaceResolutionError as exc:
                task.error = str(exc)
                task.status = TaskStatus.FAILED
                record(
                    "task_failed",
                    task_id=task.task_id,
                    workspace_id=task.workspace_id,
                    error=task.error,
                    stop_reason=StopReason.FAILED.value,
                )
                return task
            if decision.allow_workspace_write is None:
                allow_workspace_write = task.allow_workspace_write
            else:
                allow_workspace_write = (
                    task.allow_workspace_write
                    and decision.allow_workspace_write
                )
            if decision.role is not None:
                task.invocation_evidence = InvocationEvidence(
                    role=decision.role,
                    adapter=decision.plugin,
                    invocation_index=task.iteration + 1,
                    allow_workspace_write=allow_workspace_write,
                )
                record_phase(task.workspace_id, decision.role, decision.plugin)
            with invocation_activity(task.workspace_id, decision.role, decision.plugin, task.iteration + 1):
                result = await self.executor.execute(
                    decision.plugin,
                    ExecutionContext(
                        task.task_id,
                        task.workspace_id,
                        task.goal,
                        cwd=str(cwd),
                        allow_workspace_write=allow_workspace_write,
                        role=decision.role,
                    ),
                    decision.params,
                    task.timeout_seconds,
                )
            task.iteration += 1
            completed = result.stop_reason is StopReason.COMPLETED and result.success
            invocation = (decision.role, decision.plugin, task.iteration)
            if (
                completed and result.cleanup_error is None
                and (
                    (task.task_kind is TaskKind.REPOSITORY_INSPECTION
                     and invocation == ("inspector", "codex", 1))
                    or (task.task_kind is TaskKind.REPOSITORY_CHANGE and invocation in {
                        ("worker", "codex", 1), ("worker", "codebuddy", 1), ("reviewer", "codex", 2),
                    })
                )
            ):
                task.model_observations.append(ModelObservation(
                    role=decision.role,
                    adapter=decision.plugin,
                    invocation_index=task.iteration,
                    requested_model=decision.params.get("model"),
                    reported_model=result.reported_model,
                ))
            if task.invocation_evidence is not None:
                output_bytes = None
                if (
                    completed and result.cleanup_error is None
                    and isinstance(result.output, str)
                ):
                    try:
                        output_bytes = result.output.encode("utf-8")
                    except UnicodeEncodeError:
                        pass  # Leave output unbound if it cannot be encoded exactly.
                task.invocation_evidence = replace(
                    task.invocation_evidence,
                    stop_reason=result.stop_reason.value if result.stop_reason else None,
                    success=result.success,
                    cleanup_ok=result.cleanup_error is None,
                    codex_app_server_spawn_failed=(
                        invocation == ("reviewer", "codex", 2)
                        and result.codex_app_server_spawn_failed is True
                        and not result.success and result.stop_reason is StopReason.FAILED
                        and result.cleanup_error is None and result.output is None
                    ),
                    output_bytes=len(output_bytes) if output_bytes is not None else None,
                    output_sha256=(
                        hashlib.sha256(output_bytes).hexdigest()
                        if output_bytes is not None else None
                    ),
                )
            record("plugin_executed", task_id=task.task_id, plugin=decision.plugin,
                   iteration=task.iteration, success=result.success)
            if completed:
                task.last_invocation_result = result.output
            else:
                error = result.error or "plugin execution failed"
                if result.stop_reason is StopReason.TIMED_OUT:
                    task.status = TaskStatus.TIMED_OUT
                    task.error = error
                    record(
                        "task_timed_out",
                        task_id=task.task_id,
                        workspace_id=task.workspace_id,
                        iteration=task.iteration,
                        duration_ms=int((time.perf_counter() - started) * 1000),
                        error=error,
                        cleanup_error=result.cleanup_error,
                        stop_reason=result.stop_reason.value,
                    )
                else:
                    task.apply_failure(error)
                    record(
                        "task_failed",
                        task_id=task.task_id,
                        workspace_id=task.workspace_id,
                        iteration=task.iteration,
                        duration_ms=int((time.perf_counter() - started) * 1000),
                        error=error,
                        cleanup_error=result.cleanup_error,
                        stop_reason=(
                            result.stop_reason.value
                            if result.stop_reason is not None
                            else StopReason.FAILED.value
                        ),
                    )

                return task

            next_decision = self.planner.next_action(task)
            if next_decision.is_terminal:
                terminal_error = None if next_decision.terminal_success else next_decision.terminal_error
                if (next_decision.terminal_success
                    and task.task_kind is TaskKind.REPOSITORY_INSPECTION
                    and invocation == ("inspector", "codex", 1)):
                    # Keep the transport result and its output binding intact:
                    # the Host can still deliver the Inspector's explanation.
                    terminal_error = codex_inspection_error(result)
                if next_decision.terminal_success and terminal_error is None:
                    task.apply_success(task.last_invocation_result)
                    record(
                        "task_completed",
                        task_id=task.task_id,
                        workspace_id=task.workspace_id,
                        iteration=task.iteration,
                        duration_ms=int((time.perf_counter() - started) * 1000),
                    )
                else:
                    task.apply_failure(
                        terminal_error
                        or "planner returned terminal failure"
                    )
                    record(
                        "task_failed",
                        task_id=task.task_id,
                        workspace_id=task.workspace_id,
                        iteration=task.iteration,
                        duration_ms=int((time.perf_counter() - started) * 1000),
                        error=task.error,
                        stop_reason=StopReason.FAILED.value,
                    )
                return task

            if task.iteration >= task.max_iterations:
                return self._max_iterations(task, started)

            decision = next_decision

    @staticmethod
    def _max_iterations(task: TaskState, started: float) -> TaskState:
        task.status = TaskStatus.MAX_ITERATIONS
        task.error = "maximum iterations reached"
        record(
            "task_failed",
            task_id=task.task_id,
            workspace_id=task.workspace_id,
            iteration=task.iteration,
            duration_ms=int((time.perf_counter() - started) * 1000),
            error=task.error,
        )
        return task
