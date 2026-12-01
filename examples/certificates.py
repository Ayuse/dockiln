"""Export certificates from a UTF-8 spreadsheet CSV with name,course,date columns."""
import csv
import json
import os
import pathlib
import sys
import time
import urllib.request

def request(path, payload=None):
    base = os.environ.get("DOCKILN_URL", "http://localhost:3000")
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(base + path, data=data, headers={
        "Authorization": "Bearer " + os.environ["DOCKILN_API_KEY"],
        "Content-Type": "application/json",
    })
    with urllib.request.urlopen(req, timeout=12) as response:
        return response.read()

def generate(row, template):
    data = {"recipient": {"name": row["name"]}, "items": [
        {"field1": row["course"], "field2": row["date"], "field3": "Completed"}]}
    job = json.loads(request("/v1/documents", {"templateId": template, "data": data}))
    for _ in range(30):
        result = json.loads(request("/v1/documents/" + job["id"]))
        if result["status"] == "completed":
            return request(result["download"])
        if result["status"] == "failed":
            raise RuntimeError(result["error"])
        time.sleep(2)
    raise TimeoutError(job["id"])

if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8-sig", newline="") as source:
        for index, row in enumerate(csv.DictReader(source), 1):
            pathlib.Path(f"certificate-{index}.pdf").write_bytes(generate(row, os.environ["CERTIFICATE_TEMPLATE_ID"]))
