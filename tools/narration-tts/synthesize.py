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

_CJK_RE = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]")
_ASCII_WORD_RE = re.compile(r"[A-Za-z]+")
_DIGIT_RE = re.compile(r"[0-9]")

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
    """Estimate spoken syllable/character count, ignoring punctuation and whitespace."""
    cjk_count = len(_CJK_RE.findall(text))
    ascii_count = sum(max(1, math.ceil(len(m.group(0)) / 3)) for m in _ASCII_WORD_RE.finditer(text))
    digit_count = len(_DIGIT_RE.findall(text))
    return max(1, cjk_count + ascii_count + digit_count)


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
    text: str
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
            seg_text = str(seg.get("text", "")).strip()
            seg_lang = str(seg.get("language", default_language)).strip() or default_language
            if seg_text:
                parsed.append({"text": seg_text, "language": seg_lang})
        if parsed:
            return parsed
    return [{"text": str(item["text"]), "language": default_language}]


def _item_effective_chars(item: dict[str, Any], default_language: str) -> int:
    """Estimate effective spoken characters over parsed segment texts (excluding inline tags)."""
    segments = _item_segments(item, default_language)
    return effective_chars("".join(seg["text"] for seg in segments))


def _is_plain_default_item(item: dict[str, Any], default_language: str) -> bool:
    """Return True when an item is a single segment in the worker's default language."""
    segments = _item_segments(item, default_language)
    return len(segments) == 1 and segments[0]["language"] == default_language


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


def _concat_segment_wavs(
    np_mod: Any,
    wavs: list[Any],
    sample_rate: int,
    gap_ms: int = SEGMENT_GAP_MS,
) -> Any:
    """Trim multi-segment waveforms and concatenate them with a short zero gap."""
    if len(wavs) == 1:
        return np_mod.asarray(wavs[0], dtype=np_mod.float32)
    trimmed = [_trim_near_silence(np_mod, wav, sample_rate) for wav in wavs]
    gap_samples = int(round(sample_rate * gap_ms / 1000.0))
    first = trimmed[0]
    gap_shape = (gap_samples,) if first.ndim == 1 else (gap_samples, first.shape[1])
    gap = np_mod.zeros(gap_shape, dtype=np_mod.float32)
    pieces: list[Any] = []
    for idx, piece in enumerate(trimmed):
        if idx > 0 and gap_samples > 0:
            pieces.append(gap)
        pieces.append(piece)
    return np_mod.concatenate(pieces, axis=0)


def _record_attempt(state: _ItemState, mp3_path: Path, duration: float) -> bool:
    """Track an attempt's MP3 candidate and return True when duration QC passes."""
    state.attempts += 1
    if is_valid_duration(duration, state.chars):
        if state.best_mp3 is not None:
            state.best_mp3.unlink(missing_ok=True)
        state.passed = True
        state.best_mp3 = mp3_path
        state.best_duration = duration
        return True

    if duration > 0.0:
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
    sf_mod: Any,
    chunk: list[dict[str, Any]],
    speaker: str,
    language: str,
    bitrate: str,
    max_retries: int,
) -> list[dict[str, Any]]:
    """Synthesize up to batch_size single-language items with duration QC and retries."""
    states: list[_ItemState] = []
    for item in chunk:
        seg_text = _item_segments(item, language)[0]["text"]
        states.append(
            _ItemState(
                item_id=str(item["id"]),
                text=seg_text,
                instruct=str(item["instruct"]),
                output_path=Path(str(item["outputPath"])),
                chars=effective_chars(seg_text),
            )
        )

    with tempfile.TemporaryDirectory(prefix="thinklet-tts-") as tmp_root_str:
        tmp_root = Path(tmp_root_str)
        pending = list(states)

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

            max_new_tokens = _max_new_tokens_for_chars(max(st.chars for st in pending))

            wavs, sample_rate = model.generate_custom_voice(
                text=[st.text for st in pending],
                language=[language] * len(pending),
                speaker=[speaker] * len(pending),
                instruct=[st.instruct for st in pending],
                max_new_tokens=max_new_tokens,
            )
            torch_mod.cuda.synchronize()

            next_pending: list[_ItemState] = []
            for idx, (state, wav) in enumerate(zip(pending, wavs)):
                wav_path = tmp_root / f"a{attempt_idx}_{idx}.wav"
                mp3_path = tmp_root / f"a{attempt_idx}_{idx}.mp3"
                sf_mod.write(str(wav_path), wav, sample_rate)
                duration = wav_to_mp3(wav_path, mp3_path, bitrate)
                wav_path.unlink(missing_ok=True)
                if not _record_attempt(state, mp3_path, duration):
                    next_pending.append(state)

            pending = next_pending

        return [_finalize_state(state) for state in states]


def _synthesize_multilingual_item(
    *,
    model: Any,
    torch_mod: Any,
    np_mod: Any,
    sf_mod: Any,
    item: dict[str, Any],
    speaker: str,
    default_language: str,
    bitrate: str,
    max_retries: int,
) -> dict[str, Any]:
    """Synthesize a multi-segment or non-default-language item in one batched call per attempt."""
    segments = _item_segments(item, default_language)
    joined_text = "".join(seg["text"] for seg in segments)
    state = _ItemState(
        item_id=str(item["id"]),
        text=joined_text,
        instruct=str(item["instruct"]),
        output_path=Path(str(item["outputPath"])),
        chars=effective_chars(joined_text),
    )
    seg_texts = [seg["text"] for seg in segments]
    seg_langs = [seg["language"] for seg in segments]
    max_new_tokens = _max_new_tokens_for_chars(max(effective_chars(text) for text in seg_texts))

    with tempfile.TemporaryDirectory(prefix="thinklet-tts-") as tmp_root_str:
        tmp_root = Path(tmp_root_str)
        for attempt_idx in range(max_retries + 1):
            if attempt_idx > 0:
                seed = _reseed_for_retry(torch_mod, attempt_idx)
                log(
                    f"retrying multilingual item "
                    f"(retry {attempt_idx}/{max_retries}, seed={seed}): {state.item_id}"
                )

            wavs, sample_rate = model.generate_custom_voice(
                text=seg_texts,
                language=seg_langs,
                speaker=[speaker] * len(segments),
                instruct=[state.instruct] * len(segments),
                max_new_tokens=max_new_tokens,
            )
            torch_mod.cuda.synchronize()

            combined = _concat_segment_wavs(np_mod, wavs, sample_rate)
            wav_path = tmp_root / f"a{attempt_idx}.wav"
            mp3_path = tmp_root / f"a{attempt_idx}.mp3"
            sf_mod.write(str(wav_path), combined, sample_rate)
            duration = wav_to_mp3(wav_path, mp3_path, bitrate)
            wav_path.unlink(missing_ok=True)
            if _record_attempt(state, mp3_path, duration):
                break

        return _finalize_state(state)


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

                # Separate plain default-language lines (fast length-bucketed batching)
                # from multilingual / non-default-language lines, then restore original order.
                plain_indices = [
                    idx
                    for idx, item in enumerate(items)
                    if _is_plain_default_item(item, args.language)
                ]
                multilingual_indices = [
                    idx
                    for idx, item in enumerate(items)
                    if not _is_plain_default_item(item, args.language)
                ]
                ordered_plain_indices = sorted(
                    plain_indices,
                    key=lambda idx: (_item_effective_chars(items[idx], args.language), idx),
                )
                all_results: list[dict[str, Any] | None] = [None] * len(items)
                for start in range(0, len(ordered_plain_indices), args.batch_size):
                    chunk_indices = ordered_plain_indices[start : start + args.batch_size]
                    chunk = [items[idx] for idx in chunk_indices]
                    chunk_results = _synthesize_chunk(
                        model=model,
                        torch_mod=torch_mod,
                        sf_mod=sf_mod,
                        chunk=chunk,
                        speaker=args.speaker,
                        language=args.language,
                        bitrate=args.bitrate,
                        max_retries=args.max_retries,
                    )
                    for orig_idx, result in zip(chunk_indices, chunk_results):
                        all_results[orig_idx] = result
                    torch_mod.cuda.empty_cache()
                for orig_idx in multilingual_indices:
                    all_results[orig_idx] = _synthesize_multilingual_item(
                        model=model,
                        torch_mod=torch_mod,
                        np_mod=np_mod,
                        sf_mod=sf_mod,
                        item=items[orig_idx],
                        speaker=args.speaker,
                        default_language=args.language,
                        bitrate=args.bitrate,
                        max_retries=args.max_retries,
                    )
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
