"""Sentry is a no-op without a DSN, and starts (without sending anything here) when one is set."""
import sentry_sdk

from staffsync.core import observability
from staffsync.core.config import Settings


def _settings(monkeypatch, **over):
    s = Settings(_env_file=None, **over)
    monkeypatch.setattr(observability, "get_settings", lambda: s)


def test_no_dsn_means_no_sentry(monkeypatch):
    calls = []
    monkeypatch.setattr(sentry_sdk, "init", lambda *a, **k: calls.append(k))
    _settings(monkeypatch, sentry_dsn=None)
    assert observability.init_sentry("api") is False
    _settings(monkeypatch, sentry_dsn="")
    assert observability.init_sentry("worker") is False
    assert calls == []


def test_dsn_starts_sentry(monkeypatch):
    calls = []
    monkeypatch.setattr(sentry_sdk, "init", lambda *a, **k: calls.append(k))
    monkeypatch.setattr(sentry_sdk, "set_tag", lambda *a: None)
    _settings(monkeypatch, sentry_dsn="http://key@127.0.0.1:9/1")
    assert observability.init_sentry("worker") is True
    assert calls[0]["dsn"] == "http://key@127.0.0.1:9/1" and calls[0]["send_default_pii"] is False


def test_worker_runs_the_startup_hook():
    from staffsync.workers.settings import WorkerSettings, startup

    assert WorkerSettings.on_startup is startup
