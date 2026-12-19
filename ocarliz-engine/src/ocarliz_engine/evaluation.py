"""Evaluate next-token loss/perplexity on a held-out UTF-8 text corpus."""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

from .config import ModelConfig
from .tokenizer import ByteTokenizer


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--dataset", type=Path, required=True, help="UTF-8 validation .txt file")
    parser.add_argument("--batch-size", type=int, default=8)
    parser.add_argument("--device", choices=("auto", "cpu", "cuda"), default="auto")
    args = parser.parse_args()

    try:
        import torch
        from .model import OcarlizTransformer
    except ImportError as exc:
        raise SystemExit("PyTorch is required. Install with: python -m pip install -e '.[training]'") from exc

    if not args.checkpoint.is_file() or not args.dataset.is_file():
        parser.error("checkpoint and dataset must both exist")
    if args.batch_size <= 0:
        parser.error("batch-size must be positive")
    if args.device == "cuda" and not torch.cuda.is_available():
        parser.error("CUDA was requested but is not available")
    device = torch.device("cuda" if args.device == "cuda" or (args.device == "auto" and torch.cuda.is_available()) else "cpu")

    checkpoint = torch.load(args.checkpoint, map_location=device, weights_only=True)
    model_config = ModelConfig(**checkpoint["model_config"])
    tokenizer = ByteTokenizer.from_dict(checkpoint["tokenizer"])
    model = OcarlizTransformer(model_config).to(device)
    model.load_state_dict(checkpoint["model_state_dict"])
    model.eval()

    tokens = tokenizer.encode(args.dataset.read_text(encoding="utf-8"))
    block = model_config.max_seq_len
    if len(tokens) <= block:
        parser.error("validation corpus must contain more tokens than model max_seq_len")
    data = torch.tensor(tokens, dtype=torch.long, device=device)
    window_starts = list(range(0, len(data) - block, block))
    weighted_loss = 0.0
    evaluated_windows = 0
    with torch.no_grad():
        for offset in range(0, len(window_starts), args.batch_size):
            starts = window_starts[offset:offset + args.batch_size]
            x = torch.stack([data[start:start + block] for start in starts])
            y = torch.stack([data[start + 1:start + block + 1] for start in starts])
            _, loss = model(x, y)
            weighted_loss += float(loss.item()) * len(starts)
            evaluated_windows += len(starts)
    mean_loss = weighted_loss / evaluated_windows
    report = {
        "checkpoint": str(args.checkpoint),
        "validation_dataset": str(args.dataset),
        "validation_windows": evaluated_windows,
        "validation_tokens": evaluated_windows * block,
        "cross_entropy": mean_loss,
        "perplexity": math.exp(min(mean_loss, 80.0)),
        "interpretation": "Perplexity is a next-token metric, not a measure of conversational quality or safety.",
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
