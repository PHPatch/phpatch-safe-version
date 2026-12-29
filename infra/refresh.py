"""Every six hours: starts a build that collects fresh records, then has the app recheck every client site.

EventBridge Scheduler can't start an Amplify build itself yet, so it calls this function,
with {"do": "build"} and, half an hour later, {"do": "recheck"}.
"""
import json
import os
import urllib.error
import urllib.request

import boto3
from botocore.auth import SigV4Auth
from botocore.awsrequest import AWSRequest


def build(region, credentials):
    url = f"https://amplifygen3.{region}.api.aws/apps/{os.environ['APP']}/environments/production/deployments"
    body = json.dumps({"Description": "Data refresh", "SourceConfig": {"GitSource": {"GitRef": "live"}}})
    signed = AWSRequest("POST", url, data=body, headers={"Content-Type": "application/json"})
    SigV4Auth(credentials, "amplifygen3", region).add_auth(signed)
    return urllib.request.Request(url, body.encode(), dict(signed.headers), method="POST")


def recheck():
    url = f"https://{os.environ['APP']}.amplify.app/api/watch"
    return urllib.request.Request(url, b"", {"Authorization": f"Bearer {os.environ['WATCH_TOKEN']}"}, method="POST")


def handler(event, context):
    job = (event or {}).get("do")
    if job == "build":
        call = build(os.environ["AWS_REGION"], boto3.Session().get_credentials())
    elif job == "recheck":
        call = recheck()
    else:
        raise ValueError("Say what to do: build or recheck.")
    try:
        with urllib.request.urlopen(call, timeout=100) as answer:
            # A recheck answers with counts only: plugins read, plugins checked, holes found.
            return {"do": job, "status": answer.status, **(json.load(answer) if job == "recheck" else {})}
    except urllib.error.HTTPError as error:
        raise RuntimeError(f"{job} answered {error.code}: {error.read(500).decode(errors='replace')}") from None
