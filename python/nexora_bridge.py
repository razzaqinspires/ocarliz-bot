from __future__ import annotations

import argparse
import json
import os
import re
import stat
import sys
import tempfile
import time
from importlib.metadata import PackageNotFoundError, version
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SESSION = ROOT / "data" / "nexora" / "auth_ig" / "instagrapi-settings.json"
PINNED_VERSION = (3, 2, 26)


def _safe_path(path: Path) -> Path:
    target = Path(os.path.abspath(path.expanduser()))
    current = Path(target.anchor)
    for part in target.parts[1:]:
        current /= part
        if current.is_symlink():
            raise ValueError("Session path contains a symbolic link.")
    return target


def _read_session() -> dict:
    target = _safe_path(SESSION)
    if not target.is_file():
        raise FileNotFoundError(f"Session file not found: {target}")
    data = json.loads(target.read_text(encoding="utf-8"))
    auth = data.get("authorization_data") if isinstance(data, dict) else None
    if (
        not isinstance(data, dict)
        or not isinstance(data.get("uuids"), dict)
        or not isinstance(data.get("device_settings"), dict)
        or not isinstance(auth, dict)
        or not isinstance(auth.get("sessionid"), str)
        or not auth["sessionid"].strip()
    ):
        raise ValueError("Session file is not a valid authenticated instagrapi settings file.")
    return data


def _save_settings(settings: dict) -> None:
    target = _safe_path(SESSION)
    target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    fd, temporary_name = tempfile.mkstemp(prefix=".instagrapi-settings.", suffix=".tmp", dir=target.parent)
    temporary = Path(temporary_name)
    try:
        if os.name != "nt":
            os.fchmod(fd, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(settings, handle, ensure_ascii=False, separators=(",", ":"))
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, target)
        if os.name != "nt":
            os.chmod(target, 0o600)
            os.chmod(target.parent, 0o700)
    except Exception:
        temporary.unlink(missing_ok=True)
        raise


def _client():
    _read_session()
    try:
        installed = version("instagrapi")
    except PackageNotFoundError as exc:
        raise RuntimeError("instagrapi is not installed; run pip install -r python/requirements.txt.") from exc
    numbers = tuple(int(value) for value in re.findall(r"\d+", installed)[:3])
    if numbers < PINNED_VERSION:
        raise RuntimeError(f"instagrapi {installed} is too old; version 3.2.26 or newer is required.")
    from instagrapi import Client
    client = Client()
    client.load_settings(str(SESSION))
    account = client.account_info()
    username = getattr(account, "username", None)
    if not isinstance(username, str) or not username:
        raise RuntimeError("Instagram did not return an authenticated account identity.")
    return client, username


def _status() -> int:
    try:
        data = _read_session()
        metadata = SESSION.stat()
        print("NEXORA_RESULT:" + json.dumps({
            "ok": True,
            "session": "present",
            "sessionBytes": metadata.st_size,
            "permissions": oct(stat.S_IMODE(metadata.st_mode)),
            "format": "instagrapi-settings",
        }, separators=(",", ":")))
        return 0
    except FileNotFoundError:
        print("NEXORA_RESULT:" + json.dumps({"ok": False, "session": "missing"}))
        return 1
    except Exception as error:
        print("NEXORA_RESULT:" + json.dumps({"ok": False, "session": "invalid", "error": type(error).__name__}))
        return 1


def _doctor() -> int:
    try:
        installed = version("instagrapi")
    except PackageNotFoundError:
        installed = "not-installed"
    supported = False
    if installed != "not-installed":
        supported = tuple(int(value) for value in re.findall(r"\d+", installed)[:3]) >= PINNED_VERSION
    print("NEXORA_RESULT:" + json.dumps({
        "ok": sys.version_info >= (3, 11) and supported,
        "python": sys.version.split()[0],
        "instagrapi": installed,
        "required": "3.2.26",
        "sessionPath": str(SESSION),
    }, separators=(",", ":")))
    return 0 if sys.version_info >= (3, 11) and supported else 1


def _search(hashtags: list[str], limit: int, delay_ms: int) -> int:
    if not 1 <= len(hashtags) <= 20:
        raise ValueError("Hashtag list must contain between 1 and 20 items.")
    if not 1 <= limit <= 50:
        raise ValueError("Limit per hashtag must be between 1 and 50.")
    if not 1000 <= delay_ms <= 60000:
        raise ValueError("Delay must be between 1000 and 60000 ms.")

    clean_hashtags: list[str] = []
    for value in hashtags:
        clean = str(value or "").strip().lstrip("#").strip()
        if not re.fullmatch(r"[\w]{1,100}", clean, flags=re.UNICODE):
            raise ValueError("Hashtag format is invalid.")
        if clean.casefold() not in {item.casefold() for item in clean_hashtags}:
            clean_hashtags.append(clean)

    client, username = _client()
    search_method = getattr(client, "fbsearch_reels_v2", None)
    if not callable(search_method):
        raise RuntimeError("instagrapi does not provide fbsearch_reels_v2.")

    grouped = []
    for index, hashtag in enumerate(clean_hashtags):
        if index:
            time.sleep(delay_ms / 1000)
        payload = search_method(f"#{hashtag}")
        if not isinstance(payload, dict) or not isinstance(payload.get("reels_serp_modules"), list):
            raise RuntimeError("Instagram Reels SERP response is not in the expected format.")

        rows, seen = [], set()
        raw_count = skipped_count = 0
        for module in payload["reels_serp_modules"]:
            if not isinstance(module, dict) or not isinstance(module.get("clips"), list):
                raise RuntimeError("Instagram Reels SERP contains a malformed module.")
            clips = module["clips"]
            raw_count += len(clips)
            for clip in clips:
                media = clip.get("media") if isinstance(clip, dict) else None
                if not isinstance(media, dict):
                    skipped_count += 1
                    continue
                code = str(media.get("code") or media.get("shortcode") or "").strip()
                if not code or not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", code) or code in seen:
                    skipped_count += 1
                    continue
                try:
                    media_type = int(media.get("media_type") or (2 if media.get("video_versions") else 0))
                except (TypeError, ValueError):
                    media_type = 0
                if media_type != 2:
                    skipped_count += 1
                    continue
                taken_at = media.get("taken_at") or media.get("taken_at_timestamp")
                timestamp = None
                try:
                    if callable(getattr(taken_at, "timestamp", None)):
                        timestamp = float(taken_at.timestamp())
                    elif isinstance(taken_at, (int, float)):
                        timestamp = float(taken_at)
                    elif isinstance(taken_at, str) and taken_at.strip():
                        from datetime import datetime
                        timestamp = float(datetime.fromisoformat(taken_at.replace("Z", "+00:00")).timestamp())
                except (OverflowError, OSError, TypeError, ValueError):
                    timestamp = None
                if timestamp is None or timestamp <= 0:
                    skipped_count += 1
                    continue
                user = media.get("user") if isinstance(media.get("user"), dict) else {}
                creator = str(user.get("username") or "")
                caption_value = media.get("caption")
                caption = str(caption_value.get("text") or "") if isinstance(caption_value, dict) else str(caption_value or media.get("caption_text") or "")
                title = caption.splitlines()[0][:120] if caption.strip() else (f"Reel by @{creator}" if creator else "Instagram Reel")
                views = media.get("view_count")
                if views is None:
                    views = media.get("video_view_count")
                if views is None:
                    views = media.get("play_count") or media.get("video_play_count")
                rows.append({
                    "url": f"https://www.instagram.com/reel/{code}/",
                    "shortcode": code,
                    "username": creator,
                    "title": title,
                    "caption": caption,
                    "timestamp": timestamp,
                    "viewCount": views,
                    "likeCount": media.get("like_count"),
                    "commentCount": media.get("comment_count"),
                    "isVideo": True,
                })
                seen.add(code)
                if len(rows) >= limit:
                    break
            if len(rows) >= limit:
                break
        grouped.append({
            "hashtag": f"#{hashtag}",
            "query": f"#{hashtag}",
            "results": rows,
            "status": "ok" if rows else ("empty" if raw_count == 0 else "filtered"),
            "rawClipCount": raw_count,
            "resultCount": len(rows),
            "skippedCount": skipped_count,
        })

    _save_settings(client.get_settings())
    print("NEXORA_RESULT:" + json.dumps({"username": username, "hashtags": grouped}, ensure_ascii=False, separators=(",", ":")))
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="OCARLIZ NEXORA Instagram command bridge")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("status")
    commands.add_parser("doctor")
    search = commands.add_parser("search-hashtag-reels")
    search.add_argument("--hashtags", nargs="+", required=True)
    search.add_argument("--limit", type=int, default=8)
    search.add_argument("--delay-ms", type=int, default=5000)
    args = parser.parse_args(argv)
    try:
        if args.command == "status":
            return _status()
        if args.command == "doctor":
            return _doctor()
        return _search(args.hashtags, args.limit, args.delay_ms)
    except KeyboardInterrupt:
        print("NEXORA_RESULT:" + json.dumps({"ok": False, "error": "interrupted"}))
        return 130
    except Exception as error:
        name = type(error).__name__
        message = "Instagram rate limited the request; stop and do not retry now." if name in {"PleaseWaitFewMinutes", "RateLimitError", "ClientThrottledError"} else f"{name}: operation failed."
        print("NEXORA_RESULT:" + json.dumps({"ok": False, "error": message}, ensure_ascii=False))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
