"""Benchmark & sample synthesis for VoxCPM2 (2B, 48kHz, Apache-2.0)."""

from __future__ import annotations

import gc
import json
import struct
import time

import soundfile as sf
import torch
import voxcpm.model.voxcpm2 as voxcpm2_mod
from voxcpm import VoxCPM

from corpus import CASES, SAMPLES_DIR, TOTAL_SITE_CHARS, TOTAL_SITE_LINES, save_benchmark, wav_to_mp3

MODEL_ID = "openbmb/VoxCPM2"
VOICE_DESIGN_DESC = "温柔亲切、声音清澈甜美的中国年轻小学女老师，普通话标准，讲课耐心有活力，自然不播音腔"

_ST_DTYPES = {
    "F64": torch.float64,
    "F32": torch.float32,
    "F16": torch.float16,
    "BF16": torch.bfloat16,
    "I64": torch.int64,
    "I32": torch.int32,
    "I16": torch.int16,
    "I8": torch.int8,
    "U8": torch.uint8,
    "BOOL": torch.bool,
}


def _low_mem_load_file(path: str, device: str = "cpu") -> dict[str, torch.Tensor]:
    """Stream safetensors without mmap to avoid Windows paging-file os error 1455."""
    gc.collect()
    target = "cuda" if path.endswith("model.safetensors") else device
    tensors: dict[str, torch.Tensor] = {}
    with open(path, "rb") as f:
        header_len = struct.unpack("<Q", f.read(8))[0]
        header = json.loads(f.read(header_len).decode("utf-8"))
        data_offset = 8 + header_len
        for name, meta in header.items():
            if name == "__metadata__":
                continue
            start, end = meta["data_offsets"]
            dtype = _ST_DTYPES[meta["dtype"]]
            shape = meta["shape"]
            f.seek(data_offset + start)
            raw = bytearray(f.read(end - start))
            if len(raw) == 0:
                t = torch.empty(shape, dtype=dtype)
            else:
                t = torch.frombuffer(raw, dtype=dtype).reshape(shape)
            tensors[name] = t.to(target, non_blocking=False) if target != "cpu" else t.clone()
    return tensors


def run() -> None:
    torch.cuda.reset_peak_memory_stats()
    t_load_start = time.perf_counter()
    print(f"[voxcpm2] Loading {MODEL_ID} (load_denoiser=False, optimize=False, streaming loader)...")
    voxcpm2_mod.load_file = _low_mem_load_file
    prev_dtype = torch.get_default_dtype()
    torch.set_default_dtype(torch.bfloat16)
    try:
        model = VoxCPM.from_pretrained(MODEL_ID, load_denoiser=False, optimize=False, local_files_only=True)
    finally:
        torch.set_default_dtype(prev_dtype)
    load_sec = time.perf_counter() - t_load_start
    sr = model.tts_model.sample_rate
    print(f"[voxcpm2] Loaded in {load_sec:.2f}s (sample_rate={sr}Hz)")

    # Step 1: Create a copyright-free synthetic teacher anchor voice using VoxCPM2 Voice Design
    # so every course sentence keeps a 100% locked consistent teacher timbre while still accepting
    # per-sentence style control prompts.
    anchor_wav = SAMPLES_DIR / "teacher_ref_voxcpm2.wav"
    anchor_text = "同学们好，今天我们一起来一步一步把这道题的规律看明白，跟着老师慢慢来！"
    print("[voxcpm2] Designing synthetic teacher anchor voice...")
    torch.manual_seed(42)
    wav_anchor = model.generate(
        text=f"({VOICE_DESIGN_DESC}){anchor_text}",
        cfg_value=2.0,
        inference_timesteps=10,
    )
    sf.write(str(anchor_wav), wav_anchor, sr)
    torch.cuda.synchronize()
    print(f"[voxcpm2] Anchor voice saved: {anchor_wav}")

    # Step 2: Benchmark all 6 cases using Controllable Voice Cloning (anchor timbre + per-line style)
    out_dir = SAMPLES_DIR / "02_voxcpm2_2b"
    out_dir.mkdir(parents=True, exist_ok=True)
    case_results = []
    total_gen_sec = 0.0
    total_audio_sec = 0.0
    total_chars = 0

    for idx, case in enumerate(CASES):
        torch.manual_seed(100 + idx)
        torch.cuda.synchronize()
        t0 = time.perf_counter()
        wav = model.generate(
            text=f"({case.voxcpm_style}){case.text}",
            reference_wav_path=str(anchor_wav),
            cfg_value=2.0,
            inference_timesteps=10,
        )
        torch.cuda.synchronize()
        gen_sec = time.perf_counter() - t0

        wav_path = out_dir / f"{case.id}.wav"
        mp3_path = out_dir / f"{case.id}.mp3"
        sf.write(str(wav_path), wav, sr)
        audio_sec = wav_to_mp3(wav_path, mp3_path)
        wav_path.unlink(missing_ok=True)

        rtf = gen_sec / audio_sec if audio_sec > 0 else 0.0
        total_gen_sec += gen_sec
        total_audio_sec += audio_sec
        total_chars += len(case.text)
        case_results.append(
            {
                "id": case.id,
                "chars": len(case.text),
                "gen_sec": round(gen_sec, 3),
                "audio_sec": round(audio_sec, 3),
                "rtf": round(rtf, 3),
                "mp3": str(mp3_path),
            }
        )
        print(f"[voxcpm2] {case.id}: gen={gen_sec:.2f}s audio={audio_sec:.2f}s rtf={rtf:.2f}")

    peak_vram_mib = torch.cuda.max_memory_allocated() / (1024 * 1024)
    avg_sec_per_char = total_gen_sec / total_chars
    est_2688_min_by_chars = (avg_sec_per_char * TOTAL_SITE_CHARS) / 60.0
    est_2688_min_by_lines = ((total_gen_sec / len(CASES)) * TOTAL_SITE_LINES) / 60.0

    summary = {
        "model": MODEL_ID,
        "sample_rate": sr,
        "mode": "VoiceDesign anchor + Controllable Voice Cloning",
        "license": "Apache-2.0",
        "load_sec": round(load_sec, 2),
        "peak_vram_mib": round(peak_vram_mib, 1),
        "avg_rtf": round(total_gen_sec / total_audio_sec, 3),
        "avg_sec_per_line": round(total_gen_sec / len(CASES), 2),
        "avg_sec_per_char": round(avg_sec_per_char, 4),
        "est_total_min_by_chars": round(est_2688_min_by_chars, 1),
        "est_total_min_by_lines": round(est_2688_min_by_lines, 1),
        "cases": case_results,
    }
    save_benchmark("02_voxcpm2_2b", summary)
    print(
        f"[voxcpm2] DONE | peak VRAM={peak_vram_mib:.0f} MiB | avg RTF={summary['avg_rtf']} | "
        f"est 2688 lines (by chars)={est_2688_min_by_chars:.1f} min"
    )
    del model
    gc.collect()
    torch.cuda.empty_cache()


if __name__ == "__main__":
    run()
