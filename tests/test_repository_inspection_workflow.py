import asyncio
import hashlib
import shutil
from pathlib import Path

import pytest

from dsh_runtime.bootstrap import build_repository_inspection_task
from dsh_runtime.controller import DSHController
from dsh_runtime.entrypoint import _serialize_task
from dsh_runtime.plugins.codex import CodexPlugin
from dsh_runtime.role_config import RoleConfig, RoleSelection
from dsh_runtime.planner import SimplePlanner
from dsh_runtime.runtime.plugin import PluginResult
from dsh_runtime.runtime.registry import PluginRegistry
from dsh_runtime.state import TaskKind, TaskStatus
from dsh_runtime.workspace.manager import Workspace, WorkspaceManager


def _snapshot(root: Path) -> dict[str, bytes]:
    return {
        path.relative_to(root).as_posix(): path.read_bytes()
        for path in root.rglob("*")
        if path.is_file()
    }


class RecordingPlugin:
    def __init__(
        self,
        name: str,
        *,
        output: str | None = None,
        error: str | None = None,
    ):
        self.name = name
        self.output = output
        self.error = error
        self.calls = 0
        self.contexts = []
        self.params = []

    async def execute(self, ctx, params):
        self.calls += 1
        self.contexts.append(ctx)
        self.params.append(params)
        if self.error is not None:
            return PluginResult(success=False, error=self.error)
        return PluginResult(success=True, output=self.output, inspection_evidence_observed=True)


class RecordingPlanner(SimplePlanner):
    def __init__(self):
        super().__init__()
        self.calls = []

    def next_action(self, task):
        decision = super().next_action(task)
        self.calls.append((task.iteration, decision.plugin, decision.is_terminal))
        return decision


def _controller_for(workspace: Path, planner: RecordingPlanner, *plugins):
    registry = PluginRegistry()
    for plugin in plugins:
        registry.register(plugin)
    manager = WorkspaceManager(
        {"workspace.inspection": Workspace("workspace.inspection", workspace)}
    )
    return DSHController(registry, planner=planner, workspace_manager=manager)


def test_repository_inspection_is_one_codex_read_only_action_without_mutation(
    tmp_path: Path,
) -> None:
    (tmp_path / "src").mkdir()
    (tmp_path / "src" / "runtime.py").write_text("controller", encoding="utf-8")
    (tmp_path / "README.md").write_text("runtime notes", encoding="utf-8")
    before = _snapshot(tmp_path)
    report = "The runtime loop is owned by the controller. Evidence: src/runtime.py.\nDSH_INSPECTION: COMPLETE"
    codex = RecordingPlugin("codex", output=report)
    codebuddy = RecordingPlugin("codebuddy", output="unexpected")
    planner = RecordingPlanner()
    task = build_repository_inspection_task(
        "Trace the runtime loop and report the relevant evidence.",
        "workspace.inspection",
    )

    result = asyncio.run(
        _controller_for(tmp_path, planner, codex, codebuddy).run(task)
    )

    assert result is task
    assert task.task_kind is TaskKind.REPOSITORY_INSPECTION
    assert task.allow_workspace_write is False
    assert task.max_iterations == 1
    assert task.timeout_seconds == 900.0
    assert codex.calls == 1
    assert codebuddy.calls == 0
    assert codex.contexts[0].cwd == str(tmp_path.resolve())
    assert codex.contexts[0].allow_workspace_write is False
    assert codex.params[0]["prompt"].startswith(
        "Inspect the current logical workspace/repository"
    )
    assert task.goal in codex.params[0]["prompt"]
    assert "DSH_VERIFICATION" not in codex.params[0]["prompt"]
    assert planner.calls == [(0, "codex", False), (1, None, True)]
    assert task.iteration == 1
    assert task.status is TaskStatus.COMPLETED
    assert task.result == report
    assert task.last_invocation_result == report
    assert task.error is None
    assert _snapshot(tmp_path) == before


def test_repository_inspection_codex_failure_does_not_fallback_or_retry(
    tmp_path: Path,
) -> None:
    (tmp_path / "existing.txt").write_text("stable", encoding="utf-8")
    before = _snapshot(tmp_path)
    codex = RecordingPlugin("codex", error="bounded inspection failure")
    codebuddy = RecordingPlugin("codebuddy", output="unexpected")
    planner = RecordingPlanner()
    task = build_repository_inspection_task(
        "Inspect the repository and report the relevant evidence.",
        "workspace.inspection",
    )

    asyncio.run(_controller_for(tmp_path, planner, codex, codebuddy).run(task))

    assert codex.calls == 1
    assert codebuddy.calls == 0
    assert planner.calls == [(0, "codex", False)]
    assert task.iteration == 1
    assert task.status is TaskStatus.FAILED
    assert task.result is None
    assert task.last_invocation_result is None
    assert task.error == "bounded inspection failure"
    assert _snapshot(tmp_path) == before

@pytest.mark.parametrize(("mode", "terminal"), [
    ("failed-read", TaskStatus.FAILED),
    ("recovered", TaskStatus.COMPLETED),
    ("early", TaskStatus.COMPLETED),
    ("foreign-turn", TaskStatus.FAILED),
    ("foreign-thread", TaskStatus.FAILED),
    ("generic-command", TaskStatus.FAILED),
    ("foreign-read", TaskStatus.FAILED),
    ("nonzero-exit", TaskStatus.FAILED),
    ("empty-output", TaskStatus.FAILED),
    ("inconclusive", TaskStatus.FAILED),
    ("no-marker", TaskStatus.FAILED),
    ("conflicting", TaskStatus.FAILED),
])
def test_codex_inspection_settles_from_native_evidence_and_keeps_report(
    tmp_path: Path, monkeypatch, mode: str, terminal: TaskStatus,
) -> None:
    node = shutil.which("node")
    if not node:
        pytest.skip("node is required for the app-server fixture")
    (tmp_path / "README.md").write_text("repository fact from README", encoding="utf-8")
    before = _snapshot(tmp_path)
    plugin = CodexPlugin(
        command=(node, str(Path(__file__).with_name("codex_app_server_stub.mjs"))),
        environment={"DSH_CODEX_STUB_MODE": f"inspection-{mode}"},
    )
    task = build_repository_inspection_task(
        "Read README.md and identify the repository fact.", "workspace.inspection",
    )
    monkeypatch.setenv("DSH_RUNTIME_RUN_ID", "dsh-runtime-11111111-2222-4333-8444-555555555555")
    monkeypatch.setenv("DSH_RUNTIME_INVOCATION_EVIDENCE", "1")
    asyncio.run(_controller_for(tmp_path, RecordingPlanner(), plugin).run(task))
    serialized = _serialize_task(task)

    assert task.iteration == 1
    assert task.status is terminal and serialized["status"] == terminal.value
    report = task.last_invocation_result
    if terminal is TaskStatus.COMPLETED:
        assert task.result == report and task.error is None
        assert "README.md: repository fact from README" in report
    else:
        assert task.result is None and "could not verify" in report
        assert task.error == (
            "Codex inspection did not confirm an answer backed by evidence"
            if mode in {"inconclusive", "no-marker", "conflicting"}
            else "Codex inspection could not confirm repository evidence"
        )
    binding = serialized["invocation_evidence"]
    assert binding["role"] == "inspector" and binding["stop_reason"] == "completed"
    assert binding["success"] is True and binding["cleanup_ok"] is True
    assert binding["allow_workspace_write"] is False
    assert binding["output_bytes"] == len(report.encode())
    assert binding["output_sha256"] == hashlib.sha256(report.encode()).hexdigest()
    assert serialized["last_invocation_result"] == report
    assert _snapshot(tmp_path) == before


def test_api_agent_inspector_keeps_its_existing_contract(tmp_path: Path) -> None:
    planner = RecordingPlanner()
    planner.roles = RoleConfig(
        worker=RoleSelection("codebuddy"),
        reviewer=RoleSelection("codex"),
        inspector=RoleSelection("api_agent"),
    )
    report = "API agent repository report without a Codex marker"
    inspector = RecordingPlugin("api_agent", output=report)
    task = build_repository_inspection_task("Inspect repository", "workspace.inspection")
    asyncio.run(_controller_for(tmp_path, planner, inspector).run(task))
    assert task.status is TaskStatus.COMPLETED and task.result == report
    assert "DSH_INSPECTION" not in inspector.params[0]["prompt"]
