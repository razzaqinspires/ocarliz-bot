# OCARLIZ Engine research roadmap

## Phase 0 — Reproducible foundation
- Separate the engine from the WhatsApp adapter.
- Define model, tokenizer, dataset, checkpoint, and evaluation contracts.
- Establish dataset provenance, licensing, privacy, and retention rules.
- Keep training data, weights, and secrets out of Git.

## Phase 1 — Data and tokenizer
- Build approved Indonesian and multilingual corpora.
- Deduplicate, normalize, filter, and document each dataset.
- Benchmark the byte-level tokenizer against a learned subword tokenizer.
- Establish train/validation/test separation and data-quality checks.

## Phase 2 — First independently initialized model
- Train the decoder-only Transformer implemented in this directory from random initialization.
- Start with a tiny model to validate the end-to-end pipeline.
- Record hardware, tokens processed, throughput, loss curves, checkpoints, and experiment configuration.
- Do not describe a randomly initialized or undertrained checkpoint as a capable chatbot.

## Phase 3 — Pretraining experiments
- Scale sequence length, model width, layer count, and dataset size only when compute and validation results justify it.
- Track token count, training stability, validation loss, and resource consumption.
- Compare architecture and tokenizer experiments using identical evaluation splits.

## Phase 4 — Instruction tuning
- Create licensed, reviewed instruction-response datasets.
- Add supervised fine-tuning and preference/safety evaluation.
- Prevent training/test contamination and measure regressions.

## Phase 5 — Evaluation and serving
- Establish multilingual, Indonesian, reasoning, factuality, refusal, privacy, and robustness evaluations.
- Package versioned checkpoints and model cards.
- Add a stable inference API and bounded resource controls.
- Integrate with OCARLIZ BOT only after release gates are met.

## Release gates
A model cannot become the default bot provider until its dataset lineage is documented, training is reproducible, evaluation is reviewed, inference latency and memory are measured on the intended host, and rollback is available.
