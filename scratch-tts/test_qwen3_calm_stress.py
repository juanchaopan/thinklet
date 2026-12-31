"""Verify Qwen3-TTS 1.7B (Serena) with 05e-style clear stress instruct at a slightly calmer pace."""

from __future__ import annotations

import gc
import time

import soundfile as sf
import torch
from huggingface_hub import snapshot_download
from qwen_tts import Qwen3TTSModel

from corpus import SAMPLES_DIR, patch_safetensors_no_mmap, wav_to_mp3

ITEMS = [
    (
        "05f_qwen3_calm_stress",
        "D 和降 B 都在一级和弦里。C 夹在它们中间，从 D 一步走到降 B，是经过音，不用管它。同时有 D 和降 B 的，只有一级和弦！",
        "用清晰从容、语速适中不赶、轻重分明的音乐女老师讲课语气说，句间停顿自然，重点把“经过音”“不用管它”和“只有”这几个关键词读重音、语气突出。",
    ),
    (
        "01f_qwen3_calm_stress",
        "一百拆成了四乘二十五，前面的三十七乘一百天生就是四和二十五的倍数，可以直接放行！",
        "用清晰从容、语速适中不赶、轻重分明的小学女老师讲课语气说，句间停顿自然，重点把“四乘二十五”“天生”和“直接放行”读重音、语气突出。",
    ),
    (
        "03f_qwen3_calm_stress",
        "选得很准！三千五百二十八末两位二十八能被四整除，各位数字和三加五加二加八等于十八，也能被九整除。",
        "用温暖鼓励、语速适中不赶、轻重分明的小学女老师讲课语气说，开头“选得很准”轻快肯定，报数字和算式时节奏从容，重点突出“二十八”和“十八”。",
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
    print(f"[qwen3-tts] batch=3 done in {time.perf_counter()-t0:.1f}s")
    for (name, _, _), wav in zip(ITEMS, wavs):
        wav_path = out_dir / f"{name}.wav"
        mp3_path = out_dir / f"{name}.mp3"
        sf.write(str(wav_path), wav, sr)
        dur = wav_to_mp3(wav_path, mp3_path)
        wav_path.unlink(missing_ok=True)
        print(f"[qwen3-tts] saved {mp3_path} ({dur:.2f}s)")
    del model
    gc.collect()
    torch.cuda.empty_cache()


if __name__ == "__main__":
    run()
