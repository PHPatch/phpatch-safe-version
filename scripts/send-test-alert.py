"""Sends one sample alert through Amazon SES, with the same code the schedule uses.

  FROM=alerts@example.com REPLY_TO=help@example.com TO=you@example.com python3 scripts/send-test-alert.py

The app is replaced by a stand-in that hands over scripts/sample-alert.json, so no agency's data is read.
"""
import io
import json
import os
import sys
from pathlib import Path

here = Path(__file__).parent
sys.path.insert(0, str(here.parent / "infra"))
import refresh  # noqa: E402

mail = {**json.loads((here / "sample-alert.json").read_text()), "to": os.environ["TO"], "ids": []}
os.environ.update(APP="stand-in", WATCH_TOKEN="none", ALERT_FROM=os.environ["FROM"], ALERT_REPLY_TO=os.environ["REPLY_TO"])
refresh.urllib.request.urlopen = lambda request, timeout: io.BytesIO(json.dumps({"emails": [mail]}).encode())
print(refresh.send_alerts())
