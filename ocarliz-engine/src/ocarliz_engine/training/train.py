"""Train the experimental OCARLIZ decoder-only model from random initialization."""

from __future__ import annotations

import argparse
import json
import math
import random
from dataclasses import asdict
from pathlib import Path

from ..config import ModelConfig, TrainingConfig
from ..tokenizer import ByteTokenizer


def _load_corpus(dataset_dir: Path, sequence_length: int):
    tokenizer = ByteTokenizer()
    train_path = dataset_dir / "train.txt"
    validation_path = dataset_dir / "validation.txt"
    if not train_path.is_file():
        raise FileNotFoundError(f"Expected curated UTF-8 corpus at {train_path}")

    train_text = train_path.read_text(encoding="utf-8")
    if validation_path.is_file():
        validation_text = validation_path.read_text(encoding="utf-8")
        train_ids = tokenizer.encode(train_text)
        validation_ids = tokenizer.encode(validation_text)
    else:
        all_ids = tokenizer.encode(train_text)
        split = int(len(all_ids) * 0.9)
        train_ids, validation_ids = all_ids[:split], all_ids[split:]

    if len(train_ids) <= sequence_length + 1:
        raise ValueError("Training corpus is too small for the selected sequence length")
    if len(validation_ids) <= sequence_length + 1:
        raise ValueError("Validation corpus is too small; add validation.txt or more data")
    return tokenizer, train_ids, validation_ids


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset-dir", type=Path, default=Path("datasets/processed"))
    parser.add_argument("--output-dir", type=Path, default=Path("artifacts/checkpoints"))
    parser.add_argument("--steps", type=int, default=1000)
    parser.add_argument("--batch-size", type=int, default=16)
    parser.add_argument("--sequence-length", type=int, default=256)
    parser.add_argument("--eval-interval", type=int, default=100)
    parser.add_argument("--layers", type=int, default=4)
    parser.add_argument("--width", type=int, default=256)
    parser.add_argument("--heads", type=int, default=4)
    parser.add_argument("--learning-rate", type=float, default=3e-4)
    parser.add_argument("--seed", type=int, default=1337)
    parser.add_argument("--device", choices=("auto", "cpu", "cuda"), default="auto")
    args = parser.parse_args()

    try:
        import torch
    except ImportError as exc:
        raise SystemExit(
            "PyTorch is not installed. Run: python -m pip install -e '.[training]'"
        ) from exc

    from ..model import OcarlizTransformer

    if args.steps <= 0 or args.batch_size <= 0 or args.sequence_length <= 0:
        parser.error("steps, batch-size, and sequence-length must be positive")
    if args.device == "cuda" and not torch.cuda.is_available():
        parser.error("CUDA was requested but is not available")
    device = torch.device(
        "cuda" if args.device == "cuda" or (args.device == "auto" and torch.cuda.is_available()) else "cpu"
    )

    random.seed(args.seed)
    torch.manual_seed(args.seed)
    if device.type == "cuda":
        torch.cuda.manual_seed_all(args.seed)

    tokenizer, train_ids, validation_ids = _load_corpus(args.dataset_dir, args.sequence_length)
    train_data = torch.tensor(train_ids, dtype=torch.long, device=device)
    validation_data = torch.tensor(validation_ids, dtype=torch.long, device=device)

    model_config = ModelConfig(
        vocab_size=tokenizer.vocab_size,
        max_seq_len=args.sequence_length,
        d_model=args.width,
        n_layers=args.layers,
        n_heads=args.heads,
    )
    training_config = TrainingConfig(
        batch_size=args.batch_size,
        learning_rate=args.learning_rate,
        max_steps=args.steps,
        eval_interval=args.eval_interval,
        seed=args.seed,
    )
    model = OcarlizTransformer(model_config).to(device)
    optimizer = torch.optim.AdamW(
        model.parameters(),
        lr=training_config.learning_rate,
        weight_decay=training_config.weight_decay,
    )

    def get_batch(data):
        starts = torch.randint(
            0, len(data) - model_config.max_seq_len - 1,
            (training_config.batch_size,),
            device=device,
        )
        x = torch.stack([data[start:start + model_config.max_seq_len] for start in starts])
        y = torch.stack([data[start + 1:start + model_config.max_seq_len + 1] for start in starts])
        return x, y

    @torch.no_grad()
    def estimate_loss():
        model.eval()
        results = {}
        for label, data in (("train", train_data), ("validation", validation_data)):
            losses = []
            for _ in range(min(training_config.eval_batches, 20)):
                x, y = get_batch(data)
                _, loss = model(x, y)
                losses.append(float(loss.item()))
            results[label] = sum(losses) / max(1, len(losses))
        model.train()
        return results

    args.output_dir.mkdir(parents=True, exist_ok=True)
    best_validation = math.inf
    for step in range(1, training_config.max_steps + 1):
        model.train()
        x, y = get_batch(train_data)
        _, loss = model(x, y)
        optimizer.zero_grad(set_to_none=True)
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), training_config.grad_clip)
        optimizer.step()

        if step == 1 or step % training_config.eval_interval == 0 or step == training_config.max_steps:
            metrics = estimate_loss()
            print(json.dumps({"step": step, "train_loss": metrics["train"], "validation_loss": metrics["validation"], "device": str(device)}))
            if metrics["validation"] < best_validation:
                best_validation = metrics["validation"]
                checkpoint = {
                    "model_config": asdict(model_config),
                    "training_config": asdict(training_config),
                    "model_state_dict": model.state_dict(),
                    "tokenizer": tokenizer.to_dict(),
                    "step": step,
                    "metrics": metrics,
                    "initialization": "random",
                }
                temporary = args.output_dir / "best.pt.tmp"
                torch.save(checkpoint, temporary)
                temporary.replace(args.output_dir / "best.pt")

    print(json.dumps({"status": "completed", "checkpoint": str(args.output_dir / "best.pt"), "best_validation_loss": best_validation}))
