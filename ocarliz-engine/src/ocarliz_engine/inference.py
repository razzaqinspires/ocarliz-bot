"""Generate text from a trained OCARLIZ checkpoint."""

from __future__ import annotations

import argparse
from pathlib import Path

from .config import ModelConfig
from .tokenizer import ByteTokenizer


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--prompt", required=True)
    parser.add_argument("--max-new-tokens", type=int, default=120)
    parser.add_argument("--temperature", type=float, default=0.8)
    parser.add_argument("--top-k", type=int, default=40)
    parser.add_argument("--device", choices=("auto", "cpu", "cuda"), default="auto")
    args = parser.parse_args()

    try:
        import torch
        from .model import OcarlizTransformer
    except ImportError as exc:
        raise SystemExit("PyTorch is required. Install with: python -m pip install -e '.[training]'") from exc

    if not args.checkpoint.is_file():
        parser.error(f"Checkpoint does not exist: {args.checkpoint}")
    if args.max_new_tokens <= 0 or args.temperature <= 0:
        parser.error("max-new-tokens and temperature must be positive")
    if args.device == "cuda" and not torch.cuda.is_available():
        parser.error("CUDA was requested but is not available")
    device = torch.device("cuda" if args.device == "cuda" or (args.device == "auto" and torch.cuda.is_available()) else "cpu")

    checkpoint = torch.load(args.checkpoint, map_location=device, weights_only=True)
    model_config = ModelConfig(**checkpoint["model_config"])
    tokenizer = ByteTokenizer.from_dict(checkpoint["tokenizer"])
    model = OcarlizTransformer(model_config).to(device)
    model.load_state_dict(checkpoint["model_state_dict"])
    model.eval()

    prompt_ids = tokenizer.encode(args.prompt, add_bos=True, add_eos=False)
    input_ids = torch.tensor([prompt_ids], dtype=torch.long, device=device)
    output_ids = model.generate(
        input_ids,
        max_new_tokens=args.max_new_tokens,
        temperature=args.temperature,
        top_k=args.top_k if args.top_k > 0 else None,
    )[0].tolist()
    generated = output_ids[len(prompt_ids):]
    print(tokenizer.decode(generated))


if __name__ == "__main__":
    main()
