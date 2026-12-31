"""Shared test corpus, ffmpeg MP3 helper, and benchmark utilities for issue #58."""

from __future__ import annotations

import json
import shutil
import struct
import subprocess
from dataclasses import dataclass
from pathlib import Path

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


class _NoMmapSlice:
    def __init__(self, parent: "_NoMmapSafeOpen", name: str):
        self._parent = parent
        self._name = name
        self._meta = parent._header[name]

    def get_dtype(self) -> str:
        return self._meta["dtype"]

    def get_shape(self) -> list[int]:
        return self._meta["shape"]

    def __getitem__(self, slices):
        return self._parent.get_tensor(self._name)[slices]


class _NoMmapSafeOpen:
    """Drop-in replacement for safetensors.safe_open using plain file I/O (avoids Windows error 1455)."""

    def __init__(self, filename, framework="pt", device="cpu", **_kwargs):
        self._filename = str(filename)
        self._device = device
        self._f = open(self._filename, "rb")
        header_len = struct.unpack("<Q", self._f.read(8))[0]
        self._header = json.loads(self._f.read(header_len).decode("utf-8"))
        self._data_offset = 8 + header_len
        self._metadata = self._header.get("__metadata__") or None
        self._keys = [k for k in self._header.keys() if k != "__metadata__"]

    def __enter__(self):
        return self

    def __exit__(self, *_exc):
        self._f.close()

    def keys(self):
        return self._keys

    def metadata(self):
        return self._metadata

    def get_tensor(self, name: str):
        import torch

        meta = self._header[name]
        start, end = meta["data_offsets"]
        dtype = getattr(torch, _ST_DTYPE_NAMES[meta["dtype"]])
        shape = meta["shape"]
        self._f.seek(self._data_offset + start)
        raw = bytearray(self._f.read(end - start))
        t = torch.empty(shape, dtype=dtype) if len(raw) == 0 else torch.frombuffer(raw, dtype=dtype).reshape(shape)
        return t.to(self._device) if str(self._device) != "cpu" else t.clone()

    def get_slice(self, name: str):
        return _NoMmapSlice(self, name)


def patch_safetensors_no_mmap() -> None:
    """Patch safetensors & transformers to avoid Windows mmap paging-file limit (os error 1455)."""
    import safetensors
    import safetensors.torch

    def _load_file(filename, device="cpu"):
        with _NoMmapSafeOpen(filename, framework="pt", device=device) as f:
            return {k: f.get_tensor(k) for k in f.keys()}

    safetensors.safe_open = _NoMmapSafeOpen
    safetensors.torch.safe_open = _NoMmapSafeOpen
    safetensors.torch.load_file = _load_file
    try:
        import transformers.modeling_utils as mu

        mu.safe_open = _NoMmapSafeOpen
    except Exception:
        pass

REPO_ROOT = Path(__file__).resolve().parent.parent
SCRATCH_ROOT = Path(__file__).resolve().parent
SAMPLES_DIR = SCRATCH_ROOT / "samples"
MODELS_DIR = SCRATCH_ROOT / "models"
VENDOR_DIR = SCRATCH_ROOT / "vendor"

# Total narration scale in content/ (verified on 2026-12-30):
# abrsm-theory-grade-5: 901 lines (22,291 chars)
# thinking-adventure-grade-6: 1,787 lines (76,443 chars)
TOTAL_SITE_LINES = 2688
TOTAL_SITE_CHARS = 98734


@dataclass(frozen=True)
class TestCase:
    id: str
    book: str
    label: str
    text: str
    # Text with inline CosyVoice3 fine-grained tags where helpful
    cosy_text: str
    # Natural-language style instruction for Qwen3-TTS / CosyVoice3
    instruct: str
    # Concise style prompt for VoxCPM2 controllable cloning
    voxcpm_style: str
    # Emotion/style text prompt for IndexTTS-2.5
    indextts_emo: str
    # Existing Edge-TTS MP3 in content/ (None for rewritten variants)
    existing_edge_mp3: str | None = None


CASES: list[TestCase] = [
    TestCase(
        id="01_g6_divisibility_raw",
        book="思维探险六级",
        label="整除拆百（原始 say 文本）",
        text="一百拆成了四乘二十五，前面的三十七乘一百天生就是四和二十五的倍数，可以直接放行！",
        cosy_text="一百拆成了四乘二十五，前面的三十七乘一百天生就是四和二十五的倍数，可以直接放行！",
        instruct="用温柔亲切、充满启发感的小学女老师讲课语气说，吐字清晰，节奏自然，不要像机器播报。",
        voxcpm_style="温柔亲切的小学女老师讲课语气，自然清晰，带启发感",
        indextts_emo="温柔亲切、耐心启发学生的小学女老师讲课语气，自然生动",
        existing_edge_mp3=(
            "content/books/thinking-adventure-grade-6/items/divisibility-rules/"
            "narration/parts-0-actions-2-after.mp3"
        ),
    ),
    TestCase(
        id="02_g6_divisibility_opt",
        book="思维探险六级",
        label="整除拆百（口语断句 + 强调「天生」）",
        text="你看，一百拆成了四乘二十五——所以前面的三十七乘一百，天生就是四和二十五的倍数，完全可以直接放行！",
        cosy_text=(
            "你看，一百拆成了四乘二十五，[breath]所以前面的三十七乘一百，"
            "<strong>天生</strong>就是四和二十五的倍数，完全可以直接放行！"
        ),
        instruct=(
            "用温柔亲切、生动启发的小学女老师讲课语气说，语速适中有呼吸停顿，"
            "重点把“天生”两个字读重音、带恍然大悟的惊喜感。"
        ),
        voxcpm_style="生动亲切的小学女老师讲课，有停顿气口，重点强调“天生”，带惊喜感",
        indextts_emo="开心惊喜、带着启发感给孩子讲通关键窍门的亲切女老师语气",
        existing_edge_mp3=None,
    ),
    TestCase(
        id="03_g6_3528_raw",
        book="思维探险六级",
        label="3528 整除表扬（原始 say 文本）",
        text="选得很准！三千五百二十八末两位二十八能被四整除，各位数字和三加五加二加八等于十八，也能被九整除。",
        cosy_text="选得很准！三千五百二十八末两位二十八能被四整除，各位数字和三加五加二加八等于十八，也能被九整除。",
        instruct="用温暖鼓励、表扬孩子答对了的小学女老师语气说，吐字清晰，数字读得清楚自然。",
        voxcpm_style="温暖鼓励的小学女老师表扬语气，数字清晰自然",
        indextts_emo="温暖开心、真心表扬孩子答对题目的女老师鼓励语气",
        existing_edge_mp3=(
            "content/books/thinking-adventure-grade-6/items/divisibility-rules/"
            "narration/parts-0-lines-choose-right.mp3"
        ),
    ),
    TestCase(
        id="04_g6_3528_opt",
        book="思维探险六级",
        label="3528 整除表扬（口语断句 + 气口改写）",
        text="选得很准！三千五百二十八，末两位是二十八，能被四整除；再算各位数字和，三加五、加二、加八，等于十八，也能被九整除！",
        cosy_text=(
            "<strong>选得很准</strong>！[breath]三千五百二十八，末两位是二十八，能被四整除；"
            "[breath]再算各位数字和，三加五、加二、加八，等于十八，也能被九整除！"
        ),
        instruct=(
            "用真诚开心、温暖鼓励的小学女老师语气表扬孩子，开头“选得很准”轻快上扬，"
            "后面报数字和算式时节奏从容、每步之间有自然停顿。"
        ),
        voxcpm_style="真诚开心表扬孩子的小学女老师，开头轻快，后面讲算式从容有停顿",
        indextts_emo="真诚欣喜、温柔表扬孩子并清晰复盘步骤的女老师语气",
        existing_edge_mp3=None,
    ),
    TestCase(
        id="05_abrsm_cadence_raw",
        book="英皇五级",
        label="乐理经过音（含音名 D/C/降 B 与一级和弦）",
        text="D 和降 B 都在一级和弦里。C 夹在它们中间，从 D 一步走到降 B，是经过音，不用管它。同时有 D 和降 B 的，只有一级和弦。",
        cosy_text="D 和降 B 都在一级和弦里。[breath]C 夹在它们中间，从 D 一步走到降 B，是<strong>经过音</strong>，不用管它。同时有 D 和降 B 的，只有一级和弦。",
        instruct="用温和耐心、专业清晰的音乐女老师讲课语气说，英文字母音名读得自然准确，逻辑停顿分明。",
        voxcpm_style="温和耐心的音乐女老师讲乐理，英文字母音名清晰自然，停顿分明",
        indextts_emo="温和耐心、条理清晰地讲解乐理知识的音乐女老师语气",
        existing_edge_mp3=(
            "content/books/abrsm-theory-grade-5/items/cadence-chords/"
            "narration/parts-0-points-0-lines-find-verdict.mp3"
        ),
    ),
    TestCase(
        id="06_abrsm_inversion_raw",
        book="英皇五级",
        label="乐理和弦转位（含四级 a、五级 c 与乐理术语）",
        text="题目要我们给每个和弦选出它的写法，比如四级 a、五级 c：罗马数字是第几级，后面的字母是哪种转位。办法是先认出是哪个和弦，再看最低的那个音。",
        cosy_text="题目要我们给每个和弦选出它的写法，比如四级 a、五级 c：[breath]罗马数字是第几级，后面的字母是哪种转位。办法是先认出是哪个和弦，再看<strong>最低</strong>的那个音。",
        instruct="用亲切从容、条理清晰的音乐女老师讲课语气说，中英文混读自然流畅，重点词略作强调。",
        voxcpm_style="亲切从容的音乐女老师讲课，中英字母混读流畅，条理清晰",
        indextts_emo="亲切从容、耐心引导孩子审题的音乐女老师讲课语气",
        existing_edge_mp3=(
            "content/books/abrsm-theory-grade-5/items/chord-inversions/"
            "narration/lines-read-ask.mp3"
        ),
    ),
]


def wav_to_mp3(wav_path: Path, mp3_path: Path, bitrate: str = "128k") -> float:
    """Convert WAV to MP3 via ffmpeg and return audio duration in seconds."""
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
    return float(out)


def save_benchmark(model_key: str, data: dict) -> Path:
    """Write benchmark metrics JSON next to the model's samples."""
    out_path = SAMPLES_DIR / model_key / "benchmark.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return out_path


def prepare_edge_baseline() -> None:
    """Copy existing Edge-TTS MP3s and synthesize the 2 rewritten variants for A/B comparison."""
    out_dir = SAMPLES_DIR / "00_edge_tts_xiaoxiao"
    out_dir.mkdir(parents=True, exist_ok=True)
    for case in CASES:
        dst = out_dir / f"{case.id}.mp3"
        if case.existing_edge_mp3:
            src = REPO_ROOT / case.existing_edge_mp3
            if src.exists():
                shutil.copy2(src, dst)
                print(f"[edge-tts] copied {dst.name}")
                continue
        subprocess.run(
            [
                "uvx",
                "--python",
                "3.12",
                "edge-tts==7.3.1",
                "--voice",
                "zh-CN-XiaoxiaoNeural",
                "--text",
                case.text,
                "--write-media",
                str(dst),
            ],
            check=True,
        )
        print(f"[edge-tts] generated {dst.name}")


if __name__ == "__main__":
    prepare_edge_baseline()
