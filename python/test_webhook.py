"""Prueba contra los eventos comunes de fixtures/:  python test_webhook.py"""
import json
import pathlib
import unittest

from webhook import Deduper, describe_reply, reply_for, summarize, verify_signature

FX = pathlib.Path(__file__).resolve().parent.parent / "fixtures"
SIG = json.loads((FX / "signatures.json").read_text(encoding="utf-8"))
EXPECTED = json.loads((FX / "expected.json").read_text(encoding="utf-8"))
REPLIES = json.loads((FX / "replies.json").read_text(encoding="utf-8"))


class Conformance(unittest.TestCase):
    def test_todos_los_eventos(self):
        for name, summary in EXPECTED.items():
            raw = (FX / "events" / f"{name}.json").read_bytes()  # bytes crudos, como llegan
            self.assertTrue(verify_signature(raw, SIG["signatures"][name], SIG["secret"]), f"{name}: la firma debe verificar")
            envelope = json.loads(raw)
            self.assertEqual(summarize(envelope), summary, name)
            self.assertEqual(describe_reply(reply_for(envelope)), REPLIES[name], f"{name}: respuesta")
        self.assertEqual(len(EXPECTED), len(REPLIES))

    def test_responde_por_la_linea_del_evento(self):
        r = reply_for(json.loads((FX / "events" / "01-text.json").read_bytes()))
        self.assertEqual(r["instance_id"], "inst-uuid-1")
        self.assertEqual(r["to"], "000000000000")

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
