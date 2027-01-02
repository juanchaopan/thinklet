"""Persistent local GPU Qwen3-TTS JSONL batch worker (decision 0043).

Run via:
    uv run --project tools/narration-tts --frozen python tools/narration-tts/synthesize.py

Protocol (UTF-8 JSONL on stdin/stdout; progress and diagnostics on stderr):
  Startup emits:
    {"event":"ready","model":...,"revision":...,"speaker":...,"device":...}
  Request:
    {"type":"synthesize","items":[{"id":...,"text":...,"segments":[{"text":...,"language":...}],"instruct":...,"outputPath":...}]}
    {"type":"shutdown"}
  Response:
    {"event":"result","results":[{"id":...,"outputPath":...,"durationSec":...,"effectiveChars":...,"secPerChar":...,"attempts":...,"flagged":...}]}
    {"event":"error","message":...}
"""

from __future__ import annotations

import argparse
import gc
import json
import math
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import time
import traceback
import unicodedata
from dataclasses import dataclass
from pathlib import Path
from typing import Any

DEFAULT_MODEL = "Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice"
DEFAULT_REVISION = "0c0e3051f131929182e2c023b9537f8b1c68adfe"
DEFAULT_SPEAKER = "Serena"
DEFAULT_LANGUAGE = "Chinese"
DEFAULT_BATCH_SIZE = 6
DEFAULT_BITRATE = "128k"
DEFAULT_MAX_RETRIES = 3

# Duration quality bounds (seconds per effective spoken character).
SHORT_TEXT_MAX_CHARS = 6
SHORT_MIN_SPC = 0.10
SHORT_MAX_SPC = 0.65
LONG_MIN_SPC = 0.11
LONG_MAX_SPC = 0.45
TARGET_SPC = 0.24

# Multi-segment waveform trimming and concatenation parameters.
SILENCE_THRESHOLD = 0.008
TRIM_PAD_MS = 30
SEGMENT_GAP_MS = 45

# Syllable-like scripts (CJK ideographs, Hiragana/Katakana, Hangul syllables)
# count 1 per character; alphabetic scripts (Latin, Cyrillic, etc.) estimate ~3
# letters per syllable so duration QC covers all 10 Qwen3-TTS languages.
_SYLLABLE_CHAR_RE = re.compile(
    r"[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff]"
)
_ALPHA_WORD_RE = re.compile(
    r"[^\W\d_\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\uf900-\ufaff]+"
)
_DIGIT_RE = re.compile(r"\d")

_ST_DTYPE_NAMES = {
    "F64": "float64",
    "F32": "float32",
    "F16": "float16",
    "BF16": "bfloat16",
    "I64": "int64",
    "I32": "int32",
    "I16": "int16",
    "I8": "int8",
    "U8": "uint8",
    "BOOL": "bool",
}


_PROTOCOL_OUT: Any = None


def log(message: str) -> None:
    """Write a diagnostic line to stderr without polluting stdout JSONL."""
    sys.stderr.write(f"[narration-tts] {message}\n")
    sys.stderr.flush()


def emit(payload: dict[str, Any]) -> None:
    """Write one UTF-8 JSON line to the dedicated protocol stdout and flush."""
    out = _PROTOCOL_OUT if _PROTOCOL_OUT is not None else sys.stdout
    out.write(json.dumps(payload, ensure_ascii=False, allow_nan=False) + "\n")
    out.flush()


def _isolate_protocol_stdout() -> None:
    """Redirect fd 1 and sys.stdout to stderr so third-party libraries cannot corrupt JSONL."""
    global _PROTOCOL_OUT
    if _PROTOCOL_OUT is not None:
        return
    sys.stdout.flush()
    proto_fd = os.dup(1)
    os.dup2(2, 1)
    _PROTOCOL_OUT = os.fdopen(proto_fd, "w", encoding="utf-8", buffering=1)
    sys.stdout = sys.stderr


class _NoMmapSlice:
    """Lazy tensor slice view backed by plain file I/O."""

    def __init__(self, parent: "_NoMmapSafeOpen", name: str) -> None:
        self._parent = parent
        self._name = name
        self._meta = parent._header[name]

    def get_dtype(self) -> str:
        return str(self._meta["dtype"])

    def get_shape(self) -> list[int]:
        return list(self._meta["shape"])

    def __getitem__(self, slices: Any) -> Any:
        return self._parent.get_tensor(self._name)[slices]


class _NoMmapSafeOpen:
    """Drop-in replacement for safetensors.safe_open using plain file I/O.

    Avoids the Windows mmap paging-file limit (os error 1455) when loading
    multi-gigabyte model checkpoints.
    """

    def __init__(
        self,
        filename: str | os.PathLike[str],
        framework: str = "pt",
        device: str = "cpu",
        **_kwargs: Any,
    ) -> None:
        self._filename = str(filename)
        self._framework = framework
        self._device = device
        self._f = open(self._filename, "rb")
        header_len = struct.unpack("<Q", self._f.read(8))[0]
        self._header = json.loads(self._f.read(header_len).decode("utf-8"))
        self._data_offset = 8 + header_len
        self._metadata = self._header.get("__metadata__") or None
        self._keys = [k for k in self._header.keys() if k != "__metadata__"]

    def __enter__(self) -> "_NoMmapSafeOpen":
        return self

    def __exit__(self, *_exc: Any) -> None:
        self._f.close()

    def keys(self) -> list[str]:
        return self._keys

    def metadata(self) -> dict[str, Any] | None:
        return self._metadata

    def get_tensor(self, name: str) -> Any:
        import torch

        meta = self._header[name]
        start, end = meta["data_offsets"]
        size = end - start
        dtype = getattr(torch, _ST_DTYPE_NAMES[meta["dtype"]])
        shape = meta["shape"]
        if size == 0:
            return torch.empty(shape, dtype=dtype, device=self._device)
        self._f.seek(self._data_offset + start)
        raw = bytearray(size)
        bytes_read = self._f.readinto(raw)
        if bytes_read != size:
            raise EOFError(
                f"Unexpected EOF reading tensor {name!r} from {self._filename}: "
                f"expected {size} bytes, got {bytes_read}"
            )
        tensor = torch.frombuffer(raw, dtype=dtype).reshape(shape)
        return tensor if str(self._device) == "cpu" else tensor.to(self._device)

    def get_slice(self, name: str) -> _NoMmapSlice:
        return _NoMmapSlice(self, name)


def patch_safetensors_no_mmap() -> None:
    """Patch safetensors and transformers to read checkpoints without mmap on Windows."""
    import safetensors
    import safetensors.torch

    def _load_file(filename: str | os.PathLike[str], device: str = "cpu") -> dict[str, Any]:
        with _NoMmapSafeOpen(filename, framework="pt", device=device) as handle:
            return {key: handle.get_tensor(key) for key in handle.keys()}

    safetensors.safe_open = _NoMmapSafeOpen  # type: ignore[assignment]
    safetensors.torch.safe_open = _NoMmapSafeOpen  # type: ignore[assignment]
    safetensors.torch.load_file = _load_file  # type: ignore[assignment]
    try:
        import transformers.modeling_utils as modeling_utils

        modeling_utils.safe_open = _NoMmapSafeOpen  # type: ignore[attr-defined]
    except Exception:
        pass


def effective_chars(text: str) -> int:
    """Estimate spoken syllable/character count across all 10 supported languages."""
    normalized = unicodedata.normalize("NFC", text)
    syllable_count = len(_SYLLABLE_CHAR_RE.findall(normalized))
    alpha_count = sum(
        max(1, math.ceil(len(m.group(0)) / 3)) for m in _ALPHA_WORD_RE.finditer(normalized)
    )
    digit_count = len(_DIGIT_RE.findall(normalized))
    return max(1, syllable_count + alpha_count + digit_count)


def duration_bounds(char_count: int) -> tuple[float, float]:
    """Return allowed (min_spc, max_spc) bounds for a line's effective character count."""
    if char_count <= SHORT_TEXT_MAX_CHARS:
        return SHORT_MIN_SPC, SHORT_MAX_SPC
    return LONG_MIN_SPC, LONG_MAX_SPC


def is_valid_duration(duration_sec: float, char_count: int) -> bool:
    """Return True when duration is finite, positive, and within per-character bounds."""
    if not math.isfinite(duration_sec) or duration_sec <= 0.0:
        return False
    min_spc, max_spc = duration_bounds(char_count)
    spc = duration_sec / char_count
    return min_spc <= spc <= max_spc


def wav_to_mp3(wav_path: Path, mp3_path: Path, bitrate: str) -> float:
    """Convert WAV to MP3 via ffmpeg and probe duration in seconds via ffprobe."""
    mp3_path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-loglevel",
            "error",
            "-i",
            str(wav_path),
            "-codec:a",
            "libmp3lame",
            "-b:a",
            bitrate,
            str(mp3_path),
        ],
        check=True,
    )
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(mp3_path),
        ],
        text=True,
    ).strip()
    try:
        dur = float(out)
    except ValueError:
        return 0.0
    return dur if math.isfinite(dur) and dur > 0.0 else 0.0


@dataclass
class _ItemState:
    """Tracks retry attempts and best candidate MP3 for one synthesis item."""

    item_id: str
    segments: list[dict[str, str]]
    instruct: str
    output_path: Path
    chars: int
    attempts: int = 0
    passed: bool = False
    best_mp3: Path | None = None
    best_duration: float = 0.0
    best_diff: float = float("inf")


def _reseed_for_retry(torch_mod: Any, attempt_idx: int) -> int:
    """Reseed CPU and CUDA generators with fresh entropy before a retry batch."""
    entropy = int.from_bytes(os.urandom(4), "little")
    seed = (entropy ^ (attempt_idx * 2654435761)) & 0x7FFFFFFF
    torch_mod.manual_seed(seed)
    torch_mod.cuda.manual_seed_all(seed)
    return seed


def _item_segments(item: dict[str, Any], default_language: str) -> list[dict[str, str]]:
    """Return validated non-empty language segments for a request item."""
    raw_segments = item.get("segments")
    if isinstance(raw_segments, list) and raw_segments:
        parsed: list[dict[str, str]] = []
        for seg in raw_segments:
            if not isinstance(seg, dict):
                continue
            raw_text = seg.get("text")
            seg_text = raw_text.strip() if isinstance(raw_text, str) else ""
            raw_lang = seg.get("language")
            stripped_lang = raw_lang.strip() if isinstance(raw_lang, str) else ""
            seg_lang = stripped_lang or default_language
            if seg_text:
                parsed.append({"text": seg_text, "language": seg_lang})
        if parsed:
            return parsed
    raw_fallback = item.get("text")
    fallback_text = raw_fallback.strip() if isinstance(raw_fallback, str) else ""
    return [{"text": fallback_text, "language": default_language}]


def _max_new_tokens_for_chars(max_chars: int) -> int:
    """Cap autoregressive decode length at 12.5 codec tokens/sec (~3.5x normal speech)."""
    return max(128, min(1024, int(max_chars * 0.85 * 12.5) + 64))


def _trim_near_silence(
    np_mod: Any,
    wav: Any,
    sample_rate: int,
    threshold: float = SILENCE_THRESHOLD,
    pad_ms: int = TRIM_PAD_MS,
) -> Any:
    """Trim leading and trailing near-silence while keeping a short natural pad."""
    arr = np_mod.asarray(wav, dtype=np_mod.float32)
    magnitude = np_mod.max(np_mod.abs(arr), axis=-1) if arr.ndim > 1 else np_mod.abs(arr)
    active = np_mod.flatnonzero(magnitude > threshold)
    if active.size == 0:
        return arr
    pad = int(round(sample_rate * pad_ms / 1000.0))
    start = max(0, int(active[0]) - pad)
    end = min(arr.shape[0], int(active[-1]) + 1 + pad)
    return arr[start:end]


def _concat_trimmed_wavs(
    np_mod: Any,
    trimmed_wavs: list[Any],
    sample_rate: int,
    gap_ms: int = SEGMENT_GAP_MS,
) -> Any:
    """Concatenate pre-trimmed segment waveforms with a short zero gap."""
    if len(trimmed_wavs) == 1:
        return np_mod.asarray(trimmed_wavs[0], dtype=np_mod.float32)
    gap_samples = int(round(sample_rate * gap_ms / 1000.0))
    first = trimmed_wavs[0]
    gap_shape = (gap_samples,) if first.ndim == 1 else (gap_samples, first.shape[1])
    gap = np_mod.zeros(gap_shape, dtype=np_mod.float32)
    pieces: list[Any] = []
    for idx, piece in enumerate(trimmed_wavs):
        if idx > 0 and gap_samples > 0:
            pieces.append(gap)
        pieces.append(piece)
    return np_mod.concatenate(pieces, axis=0)


def _record_attempt(
    state: _ItemState,
    mp3_path: Path,
    duration: float,
    *,
    segments_ok: bool = True,
) -> bool:
    """Track an attempt's MP3 candidate and return True when duration QC passes."""
    state.attempts += 1
    if segments_ok and is_valid_duration(duration, state.chars):
        if state.best_mp3 is not None:
            state.best_mp3.unlink(missing_ok=True)
        state.passed = True
        state.best_mp3 = mp3_path
        state.best_duration = duration
        return True

    if math.isfinite(duration) and duration > 0.0:
        diff = abs((duration / state.chars) - TARGET_SPC)
        if state.best_mp3 is None or diff < state.best_diff:
            if state.best_mp3 is not None:
                state.best_mp3.unlink(missing_ok=True)
            state.best_mp3 = mp3_path
            state.best_duration = duration
            state.best_diff = diff
        else:
            mp3_path.unlink(missing_ok=True)
    else:
        mp3_path.unlink(missing_ok=True)
    return False


def _finalize_state(state: _ItemState) -> dict[str, Any]:
    """Move the best candidate MP3 to outputPath and format the protocol result."""
    if state.best_mp3 is None or not state.best_mp3.exists() or state.best_duration <= 0.0:
        raise RuntimeError(
            f"Synthesis produced no valid non-empty MP3 output for item {state.item_id}"
        )

    state.output_path.parent.mkdir(parents=True, exist_ok=True)
    shutil.move(str(state.best_mp3), str(state.output_path))
    return {
        "id": state.item_id,
        "outputPath": str(state.output_path),
        "durationSec": round(state.best_duration, 3),
        "effectiveChars": state.chars,
        "secPerChar": round(state.best_duration / state.chars, 4),
        "attempts": state.attempts,
        "flagged": not state.passed,
    }


def _synthesize_chunk(
    *,
    model: Any,
    torch_mod: Any,
    np_mod: Any,
    sf_mod: Any,
    chunk: list[_ItemState],
    speaker: str,
    batch_size: int,
    bitrate: str,
    max_retries: int,
) -> list[dict[str, Any]]:
    """Synthesize single- or multi-segment items with strict batch_size capping and QC retries."""
    if batch_size < 1:
        raise ValueError("batch_size must be >= 1")

    with tempfile.TemporaryDirectory(prefix="thinklet-tts-") as tmp_root_str:
        tmp_root = Path(tmp_root_str)
        pending = list(chunk)

        for attempt_idx in range(max_retries + 1):
            if not pending:
                break
            if attempt_idx > 0:
                seed = _reseed_for_retry(torch_mod, attempt_idx)
                retry_ids = ", ".join(st.item_id for st in pending)
                log(
                    f"retrying {len(pending)} item(s) "
                    f"(retry {attempt_idx}/{max_retries}, seed={seed}): {retry_ids}"
                )

            flat_segments: list[tuple[int, str, str, str]] = [
                (item_idx, seg["text"], seg["language"], state.instruct)
                for item_idx, state in enumerate(pending)
                for seg in state.segments
            ]
            if not flat_segments:
                raise ValueError("Chunk contains no segments to synthesize")

            item_wavs: list[list[Any]] = [[] for _ in pending]
            item_sample_rate: int | None = None

            for seg_start in range(0, len(flat_segments), batch_size):
                sub_batch = flat_segments[seg_start : seg_start + batch_size]
                sub_texts = [entry[1] for entry in sub_batch]
                sub_langs = [entry[2] for entry in sub_batch]
                sub_instructs = [entry[3] for entry in sub_batch]
                max_new_tokens = _max_new_tokens_for_chars(
                    max(effective_chars(text) for text in sub_texts)
                )

                wavs, sample_rate = model.generate_custom_voice(
                    text=sub_texts,
                    language=sub_langs,
                    speaker=[speaker] * len(sub_batch),
                    instruct=sub_instructs,
                    max_new_tokens=max_new_tokens,
                )
                torch_mod.cuda.synchronize()

                if len(wavs) != len(sub_batch):
                    raise RuntimeError(
                        f"Expected {len(sub_batch)} waveform(s) from generate_custom_voice, "
                        f"got {len(wavs)}"
                    )
                if item_sample_rate is None:
                    item_sample_rate = sample_rate
                elif sample_rate != item_sample_rate:
                    raise RuntimeError(
                        f"Inconsistent sample rate across sub-batches: "
                        f"expected {item_sample_rate}, got {sample_rate}"
                    )

                for (item_idx, _text, _lang, _instruct), wav in zip(sub_batch, wavs):
                    item_wavs[item_idx].append(wav)

            if item_sample_rate is None:
                raise RuntimeError("No waveforms produced for chunk")

            next_pending: list[_ItemState] = []
            for idx, (state, wavs_for_item) in enumerate(zip(pending, item_wavs)):
                if len(state.segments) > 1:
                    trimmed_wavs = [
                        _trim_near_silence(np_mod, wav, item_sample_rate) for wav in wavs_for_item
                    ]
                    segments_ok = item_sample_rate > 0 and all(
                        is_valid_duration(
                            trimmed.shape[0] / item_sample_rate,
                            effective_chars(seg["text"]),
                        )
                        for trimmed, seg in zip(trimmed_wavs, state.segments)
                    )
                    combined = _concat_trimmed_wavs(np_mod, trimmed_wavs, item_sample_rate)
                else:
                    segments_ok = True
                    combined = wavs_for_item[0]
                wav_path = tmp_root / f"a{attempt_idx}_{idx}.wav"
                mp3_path = tmp_root / f"a{attempt_idx}_{idx}.mp3"
                sf_mod.write(str(wav_path), combined, item_sample_rate)
                duration = wav_to_mp3(wav_path, mp3_path, bitrate)
                wav_path.unlink(missing_ok=True)
                if not _record_attempt(state, mp3_path, duration, segments_ok=segments_ok):
                    next_pending.append(state)

            pending = next_pending

        return [_finalize_state(state) for state in chunk]


def _resolve_model_dir(model_id: str, revision: str) -> str:
    """Resolve model snapshot from local cache first, downloading if absent."""
    from huggingface_hub import snapshot_download

    try:
        return snapshot_download(
            repo_id=model_id,
            revision=revision,
            local_files_only=True,
        )
    except Exception:
        log(f"local cache miss for {model_id}@{revision}; downloading from HuggingFace...")
        return snapshot_download(repo_id=model_id, revision=revision)


def _positive_int(raw: str) -> int:
    value = int(raw)
    if value < 1:
        raise argparse.ArgumentTypeError("must be an integer >= 1")
    return value


def _non_negative_int(raw: str) -> int:
    value = int(raw)
    if value < 0:
        raise argparse.ArgumentTypeError("must be an integer >= 0")
    return value


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Persistent GPU Qwen3-TTS JSONL batch worker for thinklet narration."
    )
    parser.add_argument("--model", default=DEFAULT_MODEL)
    parser.add_argument("--revision", default=DEFAULT_REVISION)
    parser.add_argument("--speaker", default=DEFAULT_SPEAKER)
    parser.add_argument("--language", default=DEFAULT_LANGUAGE)
    parser.add_argument("--batch-size", type=_positive_int, default=DEFAULT_BATCH_SIZE)
    parser.add_argument("--bitrate", default=DEFAULT_BITRATE)
    parser.add_argument("--max-retries", type=_non_negative_int, default=DEFAULT_MAX_RETRIES)
    return parser.parse_args(argv)


def _configure_stdio_utf8() -> None:
    """Force UTF-8 on stdin/stdout/stderr so Chinese JSONL works on Windows."""
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")


def _verify_runtime_dependencies() -> Any:
    """Fail fast when ffmpeg, ffprobe, or CUDA GPU is missing."""
    for binary in ("ffmpeg", "ffprobe"):
        if shutil.which(binary) is None:
            raise RuntimeError(
                f"Required binary '{binary}' was not found on PATH. "
                "Install ffmpeg (including ffprobe) before running task narrate."
            )

    import torch

    if not torch.cuda.is_available():
        raise RuntimeError(
            "CUDA GPU is not available (torch.cuda.is_available() is False). "
            "Local Qwen3-TTS narration requires an NVIDIA CUDA GPU."
        )
    return torch


def main(argv: list[str] | None = None) -> int:
    _configure_stdio_utf8()
    args = parse_args(argv)
    _isolate_protocol_stdout()

    try:
        torch_mod = _verify_runtime_dependencies()
        if sys.platform == "win32":
            patch_safetensors_no_mmap()

        import numpy as np_mod
        import soundfile as sf_mod
        from qwen_tts import Qwen3TTSModel

        t0 = time.perf_counter()
        log(f"loading {args.model}@{args.revision} (speaker={args.speaker})...")
        local_dir = _resolve_model_dir(args.model, args.revision)
        model = Qwen3TTSModel.from_pretrained(
            local_dir,
            device_map="cuda:0",
            dtype=torch_mod.bfloat16,
            attn_implementation="sdpa",
            low_cpu_mem_usage=True,
        )
        device_name = torch_mod.cuda.get_device_name(0)
        log(f"model ready on {device_name} in {time.perf_counter() - t0:.1f}s")
        emit(
            {
                "event": "ready",
                "model": args.model,
                "revision": args.revision,
                "speaker": args.speaker,
                "device": device_name,
            }
        )
    except Exception as exc:
        log(f"startup failed: {exc}")
        emit({"event": "error", "message": str(exc)})
        return 1

    exit_code = 0
    try:
        for raw_line in sys.stdin:
            line = raw_line.strip()
            if not line:
                continue
            try:
                request = json.loads(line)
                req_type = request.get("type")
                if req_type == "shutdown":
                    break
                if req_type != "synthesize":
                    raise ValueError(f"Unknown request type: {req_type!r}")
                items = request.get("items")
                if not isinstance(items, list):
                    raise ValueError("'items' must be a list")

                # Parse each item's segments once, splitting plain default-language lines
                # (fast length-bucketed batching) from multilingual / non-default lines.
                plain_entries: list[tuple[int, _ItemState]] = []
                multilingual_entries: list[tuple[int, _ItemState]] = []
                for idx, item in enumerate(items):
                    segments = _item_segments(item, args.language)
                    state = _ItemState(
                        item_id=str(item["id"]),
                        segments=segments,
                        instruct=str(item["instruct"]),
                        output_path=Path(str(item["outputPath"])),
                        chars=effective_chars(" ".join(seg["text"] for seg in segments)),
                    )
                    if len(segments) == 1 and segments[0]["language"] == args.language:
                        plain_entries.append((idx, state))
                    else:
                        multilingual_entries.append((idx, state))

                plain_entries.sort(key=lambda entry: (entry[1].chars, entry[0]))
                all_results: list[dict[str, Any] | None] = [None] * len(items)
                for start in range(0, len(plain_entries), args.batch_size):
                    batch = plain_entries[start : start + args.batch_size]
                    chunk_results = _synthesize_chunk(
                        model=model,
                        torch_mod=torch_mod,
                        np_mod=np_mod,
                        sf_mod=sf_mod,
                        chunk=[state for _, state in batch],
                        speaker=args.speaker,
                        batch_size=args.batch_size,
                        bitrate=args.bitrate,
                        max_retries=args.max_retries,
                    )
                    for (orig_idx, _), result in zip(batch, chunk_results):
                        all_results[orig_idx] = result
                    torch_mod.cuda.empty_cache()
                for orig_idx, state in multilingual_entries:
                    all_results[orig_idx] = _synthesize_chunk(
                        model=model,
                        torch_mod=torch_mod,
                        np_mod=np_mod,
                        sf_mod=sf_mod,
                        chunk=[state],
                        speaker=args.speaker,
                        batch_size=args.batch_size,
                        bitrate=args.bitrate,
                        max_retries=args.max_retries,
                    )[0]
                    torch_mod.cuda.empty_cache()
                emit({"event": "result", "results": all_results})
            except Exception as exc:
                log(f"request failed: {exc}\n{traceback.format_exc()}")
                emit({"event": "error", "message": str(exc)})
                if "CUDA" in str(exc) or "out of memory" in str(exc).lower():
                    exit_code = 1
                    break
    finally:
        del model
        gc.collect()
        try:
            torch_mod.cuda.empty_cache()
        except Exception:
            pass

    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
