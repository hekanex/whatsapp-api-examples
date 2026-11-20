"""Prueba contra los eventos comunes de fixtures/:  python test_webhook.py"""
import json
import pathlib
import unittest

from webhook import Deduper, summarize, verify_signature

FX = pathlib.Path(__file__).resolve().parent.parent / "fixtures"
SIG = json.loads((FX / "signatures.json").read_text(encoding="utf-8"))
EXPECTED = json.loads((FX / "expected.json").read_text(encoding="utf-8"))


class Conformance(unittest.TestCase):
    def test_todos_los_eventos(self):
        for name, summary in EXPECTED.items():
            raw = (FX / "events" / f"{name}.json").read_bytes()  # bytes crudos, como llegan
            self.assertTrue(verify_signature(raw, SIG["signatures"][name], SIG["secret"]), f"{name}: la firma debe verificar")
            self.assertEqual(summarize(json.loads(raw)), summary, name)

    def test_rechazos(self):
        raw = (FX / "events" / "02-button.json").read_bytes()
        sig, secret = SIG["signatures"]["02-button"], SIG["secret"]
        self.assertFalse(verify_signature(raw + b" ", sig, secret))
        self.assertFalse(verify_signature(raw, sig, "otro-secreto"))
        self.assertFalse(verify_signature(raw, "sha256=00", secret))
        self.assertFalse(verify_signature(raw, None, secret))

    def test_reintentos(self):
        d = Deduper(2)
        self.assertFalse(d.seen("a")); self.assertTrue(d.seen("a")); self.assertFalse(d.seen("b"))


if __name__ == "__main__":
    unittest.main(verbosity=0)
