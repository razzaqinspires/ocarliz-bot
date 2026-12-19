import importlib.util
import unittest


@unittest.skipUnless(importlib.util.find_spec("torch"), "PyTorch training extra is not installed")
class ModelSmokeTests(unittest.TestCase):
    def test_forward_pass_shape_and_loss(self):
        import torch
        from ocarliz_engine.config import ModelConfig
        from ocarliz_engine.model import OcarlizTransformer

        config = ModelConfig(vocab_size=259, max_seq_len=16, d_model=32, n_layers=2, n_heads=4, dropout=0.0)
        model = OcarlizTransformer(config)
        inputs = torch.randint(0, config.vocab_size, (2, 8))
        targets = torch.randint(0, config.vocab_size, (2, 8))
        logits, loss = model(inputs, targets)
        self.assertEqual(tuple(logits.shape), (2, 8, config.vocab_size))
        self.assertIsNotNone(loss)
        self.assertTrue(torch.isfinite(loss))


if __name__ == "__main__":
    unittest.main()
