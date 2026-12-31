"""Synthesize 05d and 05e for VoxCPM2 2B using the existing teacher anchor voice."""

from __future__ import annotations

import gc
import time

import soundfile as sf
import torch
import voxcpm.model.voxcpm2 as voxcpm2_mod
from voxcpm import VoxCPM

from corpus import SAMPLES_DIR, wav_to_mp3
from run_voxcpm2 import MODEL_ID, _low_mem_load_file

ITEMS = [
    (
        "05d_voxcpm2_context_opt",
        "亲切生动的音乐女老师讲课，有停顿转折，重点加重强调“经过音”“不用管它”和“只有”",
        "D 和降 B，都在一级和弦里。可中间夹着的这个 C 呢——从 D 一步走到降 B，只是个经过音，不用管它！那么同时有 D 和降 B 的，就只有一级和弦！",
    ),
    (
        "05e_voxcpm2_keep_stress",
        "清晰干练的音乐女老师讲课，轻重分明，重点加重强调“经过音”“不用管它”和“只有”",
        "D 和降 B 都在一级和弦里。C 夹在它们中间，从 D 一步走到降 B，是经过音，不用管它。同时有 D 和降 B 的，只有一级和弦！",
    ),
]


def run() -> None:
    voxcpm2_mod.load_file = _low_mem_load_file
    prev_dtype = torch.get_default_dtype()
    torch.set_default_dtype(torch.bfloat16)
    try:
        model = VoxCPM.from_pretrained(MODEL_ID, load_denoiser=False, optimize=False, local_files_only=True)
    finally:
        torch.set_default_dtype(prev_dtype)

    sr = model.tts_model.sample_rate
    anchor_wav = str(SAMPLES_DIR / "teacher_ref_voxcpm2.wav")
    out_dir = SAMPLES_DIR / "02_voxcpm2_2b"

    for idx, (name, style, text) in enumerate(ITEMS):
        torch.manual_seed(200 + idx)
        t0 = time.perf_counter()
        wav = model.generate(
            text=f"({style}){text}",
            reference_wav_path=anchor_wav,
            cfg_value=2.0,
            inference_timesteps=10,
        )
        torch.cuda.synchronize()
        wav_path = out_dir / f"{name}.wav"
        mp3_path = out_dir / f"{name}.mp3"
        sf.write(str(wav_path), wav, sr)
        dur = wav_to_mp3(wav_path, mp3_path)
        wav_path.unlink(missing_ok=True)
        print(f"[voxcpm2] saved {mp3_path} (gen={time.perf_counter()-t0:.1f}s, audio={dur:.2f}s)")

    del model
    gc.collect()
    torch.cuda.empty_cache()


if __name__ == "__main__":
    run()
