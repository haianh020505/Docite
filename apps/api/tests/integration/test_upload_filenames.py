"""An uploaded file name is only shown, never used as a path."""

import uuid

import pytest

from app.core.config import settings

from .test_document_delete import context  # noqa: F401

pytestmark = [pytest.mark.integration, pytest.mark.asyncio]


@pytest.mark.parametrize(
    "filename",
    ["../../evil.pdf", "..\\..\\evil.pdf", "/etc/evil.pdf", "C:\\Windows\\evil.pdf"],
)
async def test_hostile_filename_stays_in_the_tenant_folder(context, tmp_path, filename):  # noqa: F811
    client, _, headers, tenant_id, _, monkeypatch = context
    # Two levels down, so a name that climbs out still lands inside tmp_path.
    uploads = tmp_path / "data" / "uploads"
    monkeypatch.setattr(settings, "upload_dir", uploads)
    content = b"%PDF-1.4 " + uuid.uuid4().bytes

    created = await client.post(
        "/v1/documents", headers=headers, files={"file": (filename, content, "application/pdf")}
    )

    assert created.status_code == 201
    document_id = created.json()["id"]
    assert list(tmp_path.rglob("*.pdf")) == [uploads / tenant_id / f"{document_id}.pdf"]
    served = await client.get(f"/v1/documents/{document_id}/file", headers=headers)
    assert served.content == content
    assert "/" not in created.json()["filename"]
