import unittest

from ocarliz_engine.config import ModelConfig, TrainingConfig


class ConfigTests(unittest.TestCase):
    def test_default_model_config_is_valid(self):
        config = ModelConfig()
        self.assertEqual(config.head_dim, 64)

    def test_model_width_must_divide_by_head_count(self):
        with self.assertRaises(ValueError):
            ModelConfig(d_model=250, n_heads=4)

    def test_dropout_range_is_checked(self):
        with self.assertRaises(ValueError):
            ModelConfig(dropout=1.0)

    def test_training_config_rejects_zero_steps(self):
        with self.assertRaises(ValueError):
            TrainingConfig(max_steps=0)


if __name__ == "__main__":
    unittest.main()
