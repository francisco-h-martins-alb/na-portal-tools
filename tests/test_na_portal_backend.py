import contextlib
import io
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import requests

import create_new_catalog
from na_portal_backend import NaPortalBackend, REQUEST_TIMEOUT


class NaPortalBackendTests(unittest.TestCase):
    def setUp(self):
        self.portal = NaPortalBackend("localhost")

    @patch("na_portal_backend.requests.request")
    def test_requests_use_timeout_and_raise_http_errors(self, request):
        response = Mock()
        response.raise_for_status.side_effect = requests.HTTPError("HTTP 500")
        request.return_value = response

        with self.assertRaises(requests.HTTPError):
            self.portal.get_entities()

        request.assert_called_once_with(
            "GET",
            "http://localhost:9015/netwin/nacatalogs/entities-tree/6",
            timeout=REQUEST_TIMEOUT,
        )

    @patch("na_portal_backend.requests.request")
    def test_insert_entity_checks_response_status(self, request):
        response = Mock()
        response.raise_for_status.side_effect = requests.HTTPError("HTTP 400")
        request.return_value = response

        with tempfile.TemporaryDirectory() as directory:
            Path(directory, "entity.json").write_text("{}", encoding="utf-8")
            with self.assertRaises(requests.HTTPError):
                self.portal.insert_entity(directory, "entity")

        request.assert_called_once()
        self.assertEqual(request.call_args.kwargs["timeout"], REQUEST_TIMEOUT)

    @patch("na_portal_backend.subprocess.run")
    def test_restart_uses_absolute_command_and_reports_failure(self, run):
        run.return_value.returncode = 1
        output = io.StringIO()

        with contextlib.redirect_stdout(output):
            self.portal.restart()

        run.assert_called_once_with(
            ["sudo", "/etc/init.d/play-portal", "restart"],
            check=False,
        )
        self.assertIn("restart failed with exit code 1", output.getvalue())

    @patch("create_new_catalog.NaPortalBackend")
    def test_catalog_creation_returns_failure_for_http_errors(self, backend):
        backend.return_value.insert_entity.side_effect = requests.HTTPError("HTTP 400")
        error = io.StringIO()

        with patch.object(sys, "argv", ["create_new_catalog.py", "localhost", ".", "entity"]):
            with contextlib.redirect_stderr(error):
                result = create_new_catalog.main()

        self.assertEqual(result, 1)
        self.assertIn("Catalog entity creation failed: HTTP 400", error.getvalue())


if __name__ == "__main__":
    unittest.main()
