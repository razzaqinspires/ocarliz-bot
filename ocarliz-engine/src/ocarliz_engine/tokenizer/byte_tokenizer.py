"""Small deterministic UTF-8 byte tokenizer used for first pipeline experiments."""

from __future__ import annotations

PAD_ID = 256
BOS_ID = 257
EOS_ID = 258
VOCAB_SIZE = 259


class ByteTokenizer:
    """Maps UTF-8 bytes to token IDs without external pretrained vocabulary files."""

    vocab_size = VOCAB_SIZE
    pad_id = PAD_ID
    bos_id = BOS_ID
    eos_id = EOS_ID

    def encode(self, text: str, *, add_bos: bool = True, add_eos: bool = True) -> list[int]:
        if not isinstance(text, str):
            raise TypeError("text must be a string")
        tokens = list(text.encode("utf-8"))
        if add_bos:
            tokens.insert(0, BOS_ID)
        if add_eos:
            tokens.append(EOS_ID)
        return tokens

    def decode(self, token_ids: list[int]) -> str:
        raw = bytearray()
        for token in token_ids:
            value = int(token)
            if 0 <= value <= 255:
                raw.append(value)
        return raw.decode("utf-8", errors="replace")

    def to_dict(self) -> dict[str, int | str]:
        return {
            "type": "byte-utf8-v1",
            "vocab_size": self.vocab_size,
            "pad_id": self.pad_id,
            "bos_id": self.bos_id,
            "eos_id": self.eos_id,
        }

    @classmethod
    def from_dict(cls, spec: dict[str, object]) -> "ByteTokenizer":
        expected = cls().to_dict()
        if spec != expected:
            raise ValueError("Unsupported or incompatible tokenizer specification")
        return cls()
