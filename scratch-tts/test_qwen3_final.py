"""Final audition of the 4 de-overfitted, symmetric Qwen3-TTS 1.7B (Serena) presets (batch=6)."""

from __future__ import annotations

import gc
import time

import soundfile as sf
import torch
from huggingface_hub import snapshot_download
from qwen_tts import Qwen3TTSModel

from corpus import SAMPLES_DIR, patch_safetensors_no_mmap, wav_to_mp3

PRESETS = {
    "explain": "用亲切清晰、语速适中不赶、轻重分明的女老师讲课语气说，句间停顿自然。",
    "ask": "用亲切启发、语速适中不赶、轻重分明的女老师提问语气说，句间停顿自然。",
    "praise": "用温暖开心、语速适中不赶、轻重分明的女老师表扬语气说，句间停顿自然。",
    "hint": "用温和耐心、语速适中不赶、轻重分明的女老师引导语气说，句间停顿自然。",
}


def make_instruct(preset: str, focus_words: list[str] | None = None) -> str:
    base = PRESETS[preset]
    if not focus_words:
        return base
    quoted = "".join(f"“{w}”" for w in focus_words)
    return f"{base}重点把{quoted}读重音、语气突出。"


ITEMS = [
    (
        "final_01_explain_math",
        "一百拆成了四乘二十五，前面的三十七乘一百，天生就是四和二十五的倍数，可以直接放行！",
        make_instruct("explain", ["四乘二十五", "天生", "直接放行"]),
    ),
    (
        "final_02_explain_music",
        "D 和降 B 都在一级和弦里。C 夹在它们中间，从 D 一步走到降 B，是经过音，不用管它。同时有 D 和降 B 的，只有一级和弦！",
        make_instruct("explain", ["经过音", "不用管它", "只有"]),
    ),
    (
        "final_03_ask",
        "轮到你来试一试：下面四个四位数里，哪一个能同时被四和九整除？",
        make_instruct("ask"),
    ),
    (
        "final_04_praise_long",
        "选得很准！三千五百二十八，末两位二十八能被四整除，各位数字和，三加五加二加八等于十八，也能被九整除。",
        make_instruct("praise", ["二十八", "十八"]),
    ),
    (
        "final_05_praise_short",
        "对了，第 1 个框是一级和弦。",
        make_instruct("praise"),
    ),
    (
        "final_06_hint",
        "两关都要过哦：先看末两位能不能被四整除，再把四个数字加起来看是不是九的倍数，再试一次！",
        make_instruct("hint", ["两关都要过", "末两位", "四个数字加起来"]),
    ),
]


def run() -> None:
    patch_safetensors_no_mmap()
    local_dir = snapshot_download("Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice", local_files_only=True)
    model = Qwen3TTSModel.from_pretrained(
        local_dir,
        device_map="cuda:0",
        dtype=torch.bfloat16,
        attn_implementation="sdpa",
        low_cpu_mem_usage=True,
    )
    out_dir = SAMPLES_DIR / "01_qwen3_tts_1.7b_serena"
    t0 = time.perf_counter()
    wavs, sr = model.generate_custom_voice(
        text=[x[1] for x in ITEMS],
        language=["Chinese"] * len(ITEMS),
        speaker=["Serena"] * len(ITEMS),
        instruct=[x[2] for x in ITEMS],
    )
    torch.cuda.synchronize()
    print(f"[qwen3-tts final] batch=6 done in {time.perf_counter()-t0:.1f}s")
    for (name, _, _), wav in zip(ITEMS, wavs):
        wav_path = out_dir / f"{name}.wav"
        mp3_path = out_dir / f"{name}.mp3"
        sf.write(str(wav_path), wav, sr)
        dur = wav_to_mp3(wav_path, mp3_path)
        wav_path.unlink(missing_ok=True)
        print(f"[qwen3-tts final] saved {mp3_path} ({dur:.2f}s)")
    del model
    gc.collect()
    torch.cuda.empty_cache()


if __name__ == "__main__":
    run()
