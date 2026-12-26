"""Starts a production build of the app. EventBridge Scheduler can't call this Amplify action itself yet."""
import json
import os
import urllib.error
import urllib.request

import boto3
from botocore.auth import SigV4Auth
from botocore.awsrequest import AWSRequest


def request(region, credentials):
    url = f"https://amplifygen3.{region}.api.aws/apps/{os.environ['APP']}/environments/production/deployments"
    body = json.dumps({"Description": "Daily data refresh", "SourceConfig": {"GitSource": {"GitRef": "live"}}})
    signed = AWSRequest("POST", url, data=body, headers={"Content-Type": "application/json"})
    SigV4Auth(credentials, "amplifygen3", region).add_auth(signed)
    return urllib.request.Request(url, body.encode(), dict(signed.headers), method="POST")


def handler(event, context):
    call = request(os.environ["AWS_REGION"], boto3.Session().get_credentials())
    try:
        with urllib.request.urlopen(call, timeout=20) as answer:
            return {"status": answer.status}
    except urllib.error.HTTPError as error:
        raise RuntimeError(f"Amplify answered {error.code}: {error.read(500).decode(errors='replace')}") from None
