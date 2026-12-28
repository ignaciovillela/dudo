import pathlib
import re

import pytest
from starlette.testclient import TestClient

import main
from game.audio_clips import ALLOWED_AUDIO_EXTENSIONS, AUDIO_MIME_TYPES



@pytest.fixture
def client(monkeypatch):
    async def no_persist(self, room_id):
        return None
    monkeypatch.setattr(type(main.manager), "_persist_room_state", no_persist)
    # Sin `with`: no corre el lifespan, así que no se necesita base de datos.
    return TestClient(main.app)


def test_every_audio_extension_is_served_as_audio():
    """El tipo que declara quien sube el archivo no se usa: permitiría servir HTML."""
    assert set(AUDIO_MIME_TYPES) == ALLOWED_AUDIO_EXTENSIONS
    assert all(mime.startswith("audio/") for mime in AUDIO_MIME_TYPES.values())


def test_healthz(client):
    assert client.get("/healthz").json()["ok"] is True


def test_websocket_survives_garbage(client):
    with client.websocket_connect("/ws/basura") as ws:
        assert ws.receive_json()["type"] == "connected"
        for junk in ("no es json", "[]", "3", '{"type": ["x"]}', "x" * 9000):
            ws.send_text(junk)
        ws.send_json({"type": "join", "name": "Ana", "anon_id": "anon-1"})
        joined = ws.receive_json()
        assert joined["type"] == "joined"
        assert "anon-1" not in str(joined)


def test_home_versions_every_own_asset(client):
    """Sin ?v= el navegador puede mezclar archivos viejos y nuevos tras un deploy."""
    import re
    html = client.get("/").text
    assets = re.findall(r'(?:src|href)="(/static/[^"]+\.(?:js|css)[^"]*)"', html)
    assert len(assets) >= 4
    assert all("?v=" in a for a in assets), assets


def test_heartbeat_is_answered(client):
    with client.websocket_connect("/ws/latido") as ws:
        ws.receive_json()
        ws.send_json({"type": "ping"})
        assert ws.receive_json() == {"type": "pong"}


def test_every_icon_used_is_in_the_trimmed_font():
    """static/icons.css trae solo los íconos en uso: al agregar uno hay que correr scripts/build-icons.py."""
    static = pathlib.Path(main.__file__).parent / "static"
    css = (static / "icons.css").read_text(encoding="utf-8")
    for path in [static / "index.html", *static.glob("*.js")]:
        for name in set(re.findall(r"fa-(?:solid|regular)\s+fa-([a-z0-9-]+)", path.read_text(encoding="utf-8"))):
            assert f".fa-{name}::before" in css, f"falta fa-{name} ({path.name})"


def test_assets_are_versioned_only_once(client):
    assert not re.search(r"\?v=\d+\?v=", client.get("/").text)
