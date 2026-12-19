# OCARLIZ Engine

A self-contained research and model-development workspace embedded in the OCARLIZ BOT monorepo. The directory is intentionally isolated so it can later be extracted into a dedicated repository with Git subtree.

## Current status

This is the initial foundation, not a trained or production-ready language model. It contains:
- A byte-level UTF-8 tokenizer with a fixed vocabulary contract.
- A decoder-only Transformer language-model architecture implemented independently in PyTorch. It starts from random initialization and loads no LLaMA, Qwen, or other pretrained weights.
- A small from-scratch training entry point for explicitly prepared plain-text corpora.
- Configuration validation, tests, dataset provenance rules, and an engineering roadmap.

It is not connected to WhatsApp message handling or the production OCARLIZ AI endpoint. The bot remains operational through its existing provider adapter until this engine has trained checkpoints, evaluation results, and a stable inference contract. Do not route user conversations into an untrained checkpoint.

## Runtime requirements

Python 3.11 or later. Core tokenizer and configuration tests use only the Python standard library. PyTorch is an optional dependency for model training and inference.

Install the engine in editable mode with training support:

    cd ocarliz-engine
    python -m venv .venv
    . .venv/bin/activate
    python -m pip install --upgrade pip
    python -m pip install -e ".[training]"

Place approved, UTF-8 plain-text training material under datasets/raw or datasets/processed. The repository intentionally ignores dataset contents and model checkpoints.

Start a small experimental training run:

    python -m ocarliz_engine.training.train --dataset-dir datasets/processed --output-dir artifacts/checkpoints --steps 1000 --sequence-length 256

The training script expects train.txt. It uses validation.txt when supplied; otherwise it creates a deterministic holdout split from train.txt. Real training needs a carefully curated corpus, sufficient compute, checkpoints, and evaluation. The default configuration is an architecture smoke-test scale, not an assertion of useful conversational quality.

## Design boundary

The engine must not depend on Baileys, WhatsApp, the bot's JSON database, or the root Node.js runtime. The future integration boundary should be a versioned local HTTP/gRPC API or an explicit Node-to-Python adapter. Keep identity, conversation authorization, rate limits, and user-data policy in OCARLIZ BOT; keep tokenization, model execution, training, and model evaluation here.

## Dataset rules

Only use material whose source, license, and permitted use are documented. Do not automatically ingest WhatsApp chats, private user messages, credentials, personal identifiers, or private project files. See datasets/README.md.

## Tests

From the repository root:

    python -m compileall -q ocarliz-engine/src ocarliz-engine/tests
    PYTHONPATH=ocarliz-engine/src python -m unittest discover -s ocarliz-engine/tests -v

The model test is skipped when PyTorch is not installed.
