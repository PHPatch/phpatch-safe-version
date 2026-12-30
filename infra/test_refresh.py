"""python3 -m unittest infra/test_refresh.py, with no AWS account and no network."""
import os
import sys
import unittest
import urllib.error
from unittest import mock

sys.path.insert(0, os.path.dirname(__file__))
import refresh

OLD, NEW = "2026-12-29T15:18:00.000Z", "2026-12-29T21:18:00.000Z"


class Refresh(unittest.TestCase):
    def run_build(self, looks):
        """Runs a build in which the app shows these data times, one for each look."""
        clock, did, looks = [0], [], iter(looks)

        def look():
            seen = next(looks, OLD)
            if isinstance(seen, Exception):
                raise seen
            return seen

        def sleep(seconds):
            clock[0] += seconds

        with mock.patch.dict(os.environ, {"AWS_REGION": "us-east-2", "APP": "x"}), \
             mock.patch.object(refresh, "data_time", look), \
             mock.patch.object(refresh, "build", lambda *a: "request"), \
             mock.patch.object(refresh, "ask", lambda *a: "request"), \
             mock.patch.object(refresh, "send_alerts", lambda: {"emails_sent": 0}), \
             mock.patch.object(refresh.boto3, "Session"), \
             mock.patch.object(refresh, "call", lambda job, _: did.append((job, clock[0])) or {"do": job}), \
             mock.patch.object(refresh.time, "sleep", sleep), \
             mock.patch.object(refresh.time, "monotonic", lambda: clock[0]):
            return refresh.handler({"do": "build"}, None), did

    def test_rechecks_as_soon_as_the_new_data_is_up(self):
        answer, did = self.run_build([OLD, OLD, OLD, OLD, NEW, NEW])
        self.assertTrue(answer["fresh"])
        self.assertEqual(did, [("build", 0), ("recheck", 50)])

    def test_waits_while_old_and_new_take_turns(self):
        _, did = self.run_build([OLD, NEW, OLD, NEW, NEW])
        self.assertEqual(did[-1], ("recheck", 40))

    def test_a_failed_build_rechecks_nothing(self):
        answer, did = self.run_build([OLD] * 60)
        self.assertFalse(answer["fresh"])
        self.assertEqual(did, [("build", 0)])

    def test_a_look_that_fails_is_tried_again(self):
        _, did = self.run_build([OLD, urllib.error.URLError("down"), NEW, NEW])
        self.assertEqual(did[-1], ("recheck", 30))

    def test_the_build_starts_even_if_the_first_look_fails(self):
        answer, did = self.run_build([urllib.error.URLError("down")])
        self.assertEqual(did, [("build", 0)])
        self.assertFalse(answer["fresh"])


if __name__ == "__main__":
    unittest.main()
