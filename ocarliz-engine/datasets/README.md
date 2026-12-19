# Dataset policy

Training data is deliberately kept outside Git. Use datasets/raw for immutable source files and datasets/processed for normalized training/validation text.

Before adding any source, record:
- Source name and exact origin.
- Collection date and responsible maintainer.
- License, terms, and evidence of permission.
- Language, domain, and known quality limitations.
- Transformations, filtering, deduplication, and redaction steps.
- Whether personal or sensitive information could be present.

Do not place WhatsApp exports, private conversations, credentials, API keys, account identifiers, private documents, or data obtained without permission in these directories. Never assume that publicly reachable content is automatically licensed for model training.

The initial trainer reads UTF-8 .txt files. Prefer one curated train.txt and an optional validation.txt. Keep validation material disjoint from training sources where possible. Store dataset cards and hashes separately from the private corpus so experiments can be reproduced without publishing the source text.
