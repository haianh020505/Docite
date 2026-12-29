"""Attack a running local API the way an outsider or a curious member would (plan 11).

Usage: python attack_review.py http://127.0.0.1:8000 <UPLOAD_DIR>
UPLOAD_DIR is that API's upload folder, two new folders deep, such as C:/temp/new/data/uploads.
Creates two organisations and leaves them, so run it only against a throwaway database.
Prints one PASS or FAIL per attack; the exit code is the number of failures.
"""

import base64
import json
import sys
import time
import uuid
from pathlib import Path

import httpx
import pymupdf

if len(sys.argv) != 3:
    sys.exit(__doc__)
BASE, UPLOADS = sys.argv[1], Path(sys.argv[2]).resolve()
if not BASE.startswith(("http://127.0.0.1:", "http://localhost:")):
    sys.exit("local servers only")
failures = 0


def check(name: str, passed: bool, detail: object = "") -> None:
    global failures
    failures += not passed
    print(f"{'PASS' if passed else 'FAIL'}  {name}  {detail}")


def register(path: str = "register", **fields) -> tuple[dict, dict, str]:
    """Return the body, the auth header and the refresh cookie of a new account."""
    body = {"email": f"{uuid.uuid4()}@attack.test", "password": "password-123", **fields}
    response = httpx.post(f"{BASE}/v1/auth/{path}", json=body)
    response.raise_for_status()
    data = response.json()
    cookie = response.cookies.get("docite_refresh")
    return data, {"Authorization": f"Bearer {data['access_token']}"}, cookie


def call(method: str, path: str, headers: dict | None = None, **options) -> httpx.Response:
    return httpx.request(method, f"{BASE}{path}", headers=headers, timeout=120, **options)


def encode(data: dict) -> str:
    return base64.urlsafe_b64encode(json.dumps(data).encode()).rstrip(b"=").decode()


victim, victim_auth, _ = register(tenant_name="Victim")
attacker, attacker_auth, _ = register(tenant_name="Attacker")

# 1. Change the tenant inside the token.
header, payload, signature = attacker["access_token"].split(".")
claims = json.loads(base64.urlsafe_b64decode(payload + "=="))
forged = encode({**claims, "tenant_id": victim["tenant"]["id"]})
for name, token in {
    "token with another tenant": f"{header}.{forged}.{signature}",
    "unsigned token": f"{encode({'alg': 'none', 'typ': 'JWT'})}.{forged}.",
}.items():
    status = call("GET", "/v1/documents", {"Authorization": f"Bearer {token}"}).status_code
    check(name, status == 401, status)

# 2. Guess a document id of another tenant.
pdf = b"%PDF-1.4 " + uuid.uuid4().bytes
uploaded = call("POST", "/v1/documents", victim_auth, files={"file": ("a.pdf", pdf)}).json()
target = f"/v1/documents/{uploaded['id']}"
for method, path, options in (
    ("GET", target, {}),
    ("GET", f"{target}/chunks", {}),
    ("GET", f"{target}/file", {}),
    ("PATCH", target, {"json": {"doc_type": "legal"}}),
    ("DELETE", target, {}),
):
    status = call(method, path, attacker_auth, **options).status_code
    check(f"foreign document: {method} {path.split('/')[-1][:8]}", status == 404, status)

# 3. Read a member's chat as the admin of the same tenant and as another tenant.
invite = call("POST", "/v1/members/invites", victim_auth, json={"role": "member"}).json()
_, member_auth, _ = register("register-with-invite", invite_code=invite["code"])
session = call("POST", "/v1/chat/sessions", member_auth).json()["id"]
for who, auth in (("own admin", victim_auth), ("other tenant", attacker_auth)):
    status = call("GET", f"/v1/chat/sessions/{session}/messages", auth).status_code
    check(f"chat of a member read by {who}", status == 404, status)

# 4. Replay a refresh token.
_, _, first = register(tenant_name="Replay")
rotated = call("POST", "/v1/auth/refresh", {"Cookie": f"docite_refresh={first}"})
second = rotated.cookies.get("docite_refresh")
replay = call("POST", "/v1/auth/refresh", {"Cookie": f"docite_refresh={first}"}).status_code
after = call("POST", "/v1/auth/refresh", {"Cookie": f"docite_refresh={second}"}).status_code
check("replayed refresh token", (rotated.status_code, replay, after) == (200, 401, 401), after)

# 5. Use an admin invite twice, and a revoked one.
admin_invite = call("POST", "/v1/members/invites", victim_auth, json={"role": "admin"}).json()
register("register-with-invite", invite_code=admin_invite["code"])
call("DELETE", f"/v1/members/invites/{invite['id']}", victim_auth)
for name, code in (("used admin", admin_invite["code"]), ("revoked member", invite["code"])):
    body = {"invite_code": code, "email": f"{uuid.uuid4()}@attack.test", "password": "password-123"}
    status = call("POST", "/v1/auth/register-with-invite", json=body).status_code
    check(f"{name} invite", status == 400, status)

# 6. Climb out of the upload folder with the file name, and send far more than 20 MB.
# The PDF must be readable: the API deletes the file of a document that it cannot process, and then
# "no stray file" would prove nothing.
for filename in ("../../evil.pdf", "..\\..\\evil.pdf"):
    page = pymupdf.open()
    page.new_page().insert_text((72, 72), f"Attack review {uuid.uuid4()}")
    body = {"file": (filename, page.tobytes())}
    document = call("POST", "/v1/documents", attacker_auth, files=body).json()
    for _ in range(120):
        document = call("GET", f"/v1/documents/{document['id']}", attacker_auth).json()
        if document["status"] != "processing":
            break
        time.sleep(1)
    expected = UPLOADS / attacker["tenant"]["id"] / f"{document['id']}.pdf"
    stray = [
        path
        for path in UPLOADS.parents[1].rglob("*.pdf")
        if path.parent.parent != UPLOADS or "evil" in path.name
    ]
    passed = document["status"] == "ready" and expected.is_file() and not stray
    check(f"file name {filename!r}", passed, [document["status"], *map(str, stray)])
big = {"file": ("big.pdf", b"%PDF-1.4 " + b"0" * 100_000_000)}
status = call("POST", "/v1/documents", attacker_auth, files=big).status_code
check("100 MB file", status == 413, status)

print(f"\n{failures} failed")
sys.exit(failures)
