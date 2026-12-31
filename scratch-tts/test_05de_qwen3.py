"""Synthesize 05d and 05e for Qwen3-TTS 1.7B (Serena) in a single batch=2 call."""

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
        "05d_qwen3_context_opt",
        "D 和降 B，都在一级和弦里。可中间夹着的这个 C 呢——从 D 一步走到降 B，只是个经过音，不用管它！那么同时有 D 和降 B 的，就只有一级和弦！",
        "用亲切生动、重点突出的音乐女老师讲课语气说，转折处停顿分明，把“经过音”“不用管它”和最后的“只有”明显加重读出强调感。",
    ),
    (
        "05e_qwen3_keep_stress",
        "D 和降 B 都在一级和弦里。C 夹在它们中间，从 D 一步走到降 B，是经过音，不用管它。同时有 D 和降 B 的，只有一级和弦！",
        "用清晰干练、轻重分明的音乐女老师讲课语气说，重点把“经过音”“不用管它”和“只有”这几个关键词读重音、语气突出。",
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
        language=["Chinese", "Chinese"],
        speaker=["Serena", "Serena"],
        instruct=[x[2] for x in ITEMS],
    )
    torch.cuda.synchronize()
    print(f"[qwen3-tts] batch=2 done in {time.perf_counter()-t0:.1f}s")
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
