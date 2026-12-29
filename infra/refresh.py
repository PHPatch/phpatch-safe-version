"""Every six hours: starts a build that collects fresh records, then has the app recheck every client site.

EventBridge Scheduler can't start an Amplify build itself yet, so it calls this function,
with {"do": "build"} and, half an hour later, {"do": "recheck"}. After a recheck it emails
the agencies whose clients stopped being safe, when ALERT_FROM names a confirmed sender.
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


def ask(path, body=None):
    url = f"https://{os.environ['APP']}.amplify.app/api/{path}"
    headers = {"Authorization": f"Bearer {os.environ['WATCH_TOKEN']}", "Content-Type": "application/json"}
    return urllib.request.Request(url, json.dumps(body or {}).encode(), headers, method="POST")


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


def handler(event, context):
    job = (event or {}).get("do")
    if job == "build":
        call = build(os.environ["AWS_REGION"], boto3.Session().get_credentials())
    elif job == "recheck":
        call = ask("watch")
    else:
        raise ValueError("Say what to do: build or recheck.")
    try:
        with urllib.request.urlopen(call, timeout=100) as answer:
            # A recheck answers with counts only: plugins read, plugins checked, holes found.
            done = {"do": job, "status": answer.status, **(json.load(answer) if job == "recheck" else {})}
    except urllib.error.HTTPError as error:
        raise RuntimeError(f"{job} answered {error.code}: {error.read(500).decode(errors='replace')}") from None
    return {**done, **send_alerts()} if job == "recheck" else done
