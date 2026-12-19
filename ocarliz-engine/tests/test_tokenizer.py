import unittest

from ocarliz_engine.tokenizer import ByteTokenizer


class ByteTokenizerTests(unittest.TestCase):
    def test_round_trip_indonesian_and_multibyte_unicode(self):
        tokenizer = ByteTokenizer()
        text = "Selamat datang di OCARLIZ — Medan. AI: cerdas 🤖"
        tokens = tokenizer.encode(text)
        self.assertEqual(tokenizer.decode(tokens), text)

    def test_special_tokens_are_stable(self):
        tokenizer = ByteTokenizer()
        self.assertEqual(tokenizer.encode("A"), [257, 65, 258])
        self.assertEqual(tokenizer.vocab_size, 259)

    def test_tokenizer_spec_round_trip(self):
        tokenizer = ByteTokenizer()
        restored = ByteTokenizer.from_dict(tokenizer.to_dict())
        self.assertEqual(restored.decode(restored.encode("uji")), "uji")

    def test_unknown_token_spec_is_rejected(self):
        with self.assertRaises(ValueError):
            ByteTokenizer.from_dict({"type": "unknown"})


if __name__ == "__main__":
    unittest.main()
