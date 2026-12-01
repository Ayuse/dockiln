"""Execute the shipped workflow against a disposable Compose stack and local SMTP sink."""
import io
import json
import os
import subprocess
import tarfile
import urllib.request
import uuid
from pathlib import Path

origin = os.environ.get("SMOKE_ORIGIN", "http://127.0.0.1:3100")
network = os.environ.get("SMOKE_NETWORK", "dockiln_default")
cookie = ""

def call(path, body=None):
    global cookie
    request = urllib.request.Request(
        origin + "/v1" + path,
        data=None if body is None else json.dumps(body).encode(),
        headers={"Content-Type": "application/json", "Cookie": cookie},
    )
    with urllib.request.urlopen(request, timeout=12) as result:
        if path == "/auth/register":
            cookie = result.headers["Set-Cookie"].split(";")[0]
        return json.load(result)

def docker(*args, **kwargs):
    return subprocess.run(["docker", *args], check=True, **kwargs)

call("/auth/register", {"email": str(uuid.uuid4()) + "@example.test", "password": str(uuid.uuid4())})
template = call("/templates", call("/library")[0])
call("/templates/" + template["id"] + "/publish", {})
key = call("/keys", {"name": "Local n8n fixture"})
workflow = json.loads(Path("examples/n8n-order-email.json").read_text())
workflow["id"] = "dockilnfixture001"
nodes = workflow["nodes"]
# CLI execution supplies a synthetic order in place of a live form submission.
nodes[0].update(type="n8n-nodes-base.manualTrigger", typeVersion=1, parameters={})
assignments = nodes[1]["parameters"]["assignments"]["assignments"]
assignments[0]["value"] = "http://web:3000"
assignments[1]["value"] = template["id"]
for name, value in [("Customer", "Test Studio"), ("Order reference", "DK-209")]:
    assignments.append({"id": str(uuid.uuid4()), "name": name, "value": value, "type": "string"})

sink = "dockiln-smtp-" + uuid.uuid4().hex[:8]
credentials = []
for kind, value in [
    ("httpHeaderAuth", {"name": "Authorization", "value": "Bearer " + key["secret"]}),
    ("smtp", {"host": sink, "port": 2525, "secure": False, "disableStartTls": True}),
]:
    identity = {"id": kind + "fixture", "name": "Local " + kind}
    credentials.append({**identity, "type": kind, "data": value})
    for node in nodes:
        if kind in node.get("credentials", {}):
            node["credentials"][kind] = identity

archive = io.BytesIO()
with tarfile.open(fileobj=archive, mode="w") as tar:
    for name, value in [("workflow.json", workflow), ("credentials.json", credentials)]:
        data = json.dumps(value).encode()
        entry = tarfile.TarInfo(name)
        entry.size = len(data)
        tar.addfile(entry, io.BytesIO(data))

try:
    docker("run", "-d", "--name", sink, "--network", network, "--read-only", "--cap-drop",
           "ALL", "dockiln-web", "node", "--input-type=module", "-e",
           Path("fixtures/smtp-sink.mjs").read_text(), stdout=subprocess.DEVNULL)
    docker("run", "--rm", "-i", "--network", network, "-e", "NO_PROXY=web," + sink,
           "-e", "no_proxy=web," + sink, "-e", "N8N_DIAGNOSTICS_ENABLED=false",
           "-e", "N8N_VERSION_NOTIFICATIONS_ENABLED=false", "--entrypoint", "sh",
           "n8nio/n8n:1.123.17", "-c",
           "cd /tmp && tar x && n8n import:credentials --input=credentials.json && "
           "n8n import:workflow --input=workflow.json && n8n execute --id=dockilnfixture001 >/tmp/result",
           input=archive.getvalue())
    output = docker("logs", sink, capture_output=True).stdout
    assert b"PDF attachment received" in output
    print("n8n delivered the generated attachment to the local SMTP sink.")
finally:
    subprocess.run(["docker", "rm", "-f", sink], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
