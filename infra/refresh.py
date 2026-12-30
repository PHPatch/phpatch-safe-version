"""Every eight hours: starts a build that collects fresh records, then has the app recheck every client site.

EventBridge Scheduler can't start an Amplify build itself yet, so it calls this function with
{"do": "build"}. The function watches the app until the fresh records are up, then rechecks at
once. Half an hour later {"do": "recheck"} runs as well, in case a build was slow or failed.
After a recheck it emails the agencies whose clients stopped being safe, when ALERT_FROM names
a confirmed sender. An alert goes out once: what was sent is no longer due.
"""
import json
import os
import time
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


def ask(path, body=None):
    url = f"https://{os.environ['APP']}.amplify.app/api/{path}"
    headers = {"Authorization": f"Bearer {os.environ['WATCH_TOKEN']}", "Content-Type": "application/json"}
    return urllib.request.Request(url, json.dumps(body or {}).encode(), headers, method="POST")


def data_time():
    """When the records the app is using now were collected."""
    page = f"{os.environ.get('APP_URL') or 'https://' + os.environ['APP'] + '.amplify.app'}/api/data"
    with urllib.request.urlopen(urllib.request.Request(page, headers={"User-Agent": "patch-doublecheck-refresh"}), timeout=20) as answer:
        return json.load(answer)["builtAt"]


def wait_for_fresh(before, limit=480, pause=10):
    """True once two looks in a row show newer records, so the old version has been swapped out."""
    end, seen = time.monotonic() + limit, 0
    while time.monotonic() < end:
        time.sleep(pause)
        try:
            seen = seen + 1 if data_time() > before else 0
        except (OSError, ValueError, KeyError):
            seen = 0
        if seen == 2:
            return True
    return False


def send_alerts():
    """Sends what is due. An email that fails stays due, so the next recheck tries it again."""
    sender = os.environ.get("ALERT_FROM")
    if not sender:
        return {}
    with urllib.request.urlopen(ask("alerts", {"do": "due"}), timeout=30) as answer:
        due = json.load(answer)["emails"]
    reply = [a for a in [os.environ.get("ALERT_REPLY_TO")] if a]
    ses, sent, failed = boto3.client("sesv2"), 0, 0
    for mail in due:
        one_click = mail["stop"].replace("/stop?", "/api/stop?")
        try:
            ses.send_email(
                FromEmailAddress=f"Patch Doublecheck <{sender}>",
                Destination={"ToAddresses": [mail["to"]]},
                ReplyToAddresses=reply,
                Content={"Simple": {
                    "Subject": {"Data": mail["subject"], "Charset": "UTF-8"},
                    "Body": {"Text": {"Data": mail["text"], "Charset": "UTF-8"}},
                    "Headers": [
                        {"Name": "List-Unsubscribe", "Value": f"<{one_click}>"},
                        {"Name": "List-Unsubscribe-Post", "Value": "List-Unsubscribe=One-Click"},
                    ],
                }},
            )
        except Exception as error:
            # The kind of error only: its message can hold an agency's address.
            print("An alert was not sent:", type(error).__name__)
            failed += 1
            continue
        with urllib.request.urlopen(ask("alerts", {"do": "sent", "ids": mail["ids"]}), timeout=30):
            sent += 1
    return {"emails_sent": sent, "emails_failed": failed}


def call(job, request):
    try:
        with urllib.request.urlopen(request, timeout=100) as answer:
            # A recheck answers with counts only: plugins read, plugins checked, holes found.
            return {"do": job, "status": answer.status, **(json.load(answer) if job == "recheck" else {})}
    except urllib.error.HTTPError as error:
        raise RuntimeError(f"{job} answered {error.code}: {error.read(500).decode(errors='replace')}") from None


def recheck():
    return {**call("recheck", ask("watch")), **send_alerts()}


def handler(event, context):
    job = (event or {}).get("do")
    if job == "recheck":
        return recheck()
    if job != "build":
        raise ValueError("Say what to do: build or recheck.")
    try:
        before = data_time()
    except (OSError, ValueError, KeyError):
        before = None  # The build matters more. The later recheck still runs.
    done = call("build", build(os.environ["AWS_REGION"], boto3.Session().get_credentials()))
    started = time.monotonic()
    if before is None or not wait_for_fresh(before):
        return {**done, "fresh": False}
    return {**done, "fresh": True, "seconds": round(time.monotonic() - started), "then": recheck()}
