"""Benchmark & sample synthesis for Qwen3-TTS (1.7B CustomVoice, Apache-2.0)."""

from __future__ import annotations

import gc
import time
from pathlib import Path

import soundfile as sf
import torch
from qwen_tts import Qwen3TTSModel

from corpus import (
    CASES,
    SAMPLES_DIR,
    TOTAL_SITE_CHARS,
    TOTAL_SITE_LINES,
    patch_safetensors_no_mmap,
    save_benchmark,
    wav_to_mp3,
)

MODEL_ID = "Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice"
SPEAKERS = ["Serena", "Vivian"]


def run() -> None:
    patch_safetensors_no_mmap()
    from huggingface_hub import snapshot_download

    print(f"[qwen3-tts] Ensuring {MODEL_ID} weights are cached locally...")
    local_dir = snapshot_download(MODEL_ID, local_files_only=True)

    torch.cuda.reset_peak_memory_stats()
    t_load_start = time.perf_counter()
    print(f"[qwen3-tts] Loading {local_dir} on cuda:0 (bfloat16, sdpa)...")
    model = Qwen3TTSModel.from_pretrained(
        local_dir,
        device_map="cuda:0",
        dtype=torch.bfloat16,
        attn_implementation="sdpa",
        low_cpu_mem_usage=True,
    )
    load_sec = time.perf_counter() - t_load_start
    print(f"[qwen3-tts] Loaded in {load_sec:.2f}s")

    # Warmup (excluded from per-case latency)
    _w, _sr = model.generate_custom_voice(
        text="你好，同学们！",
        language="Chinese",
        speaker="Serena",
        instruct="用温柔亲切的小学女老师语气说。",
    )
    torch.cuda.synchronize()
    print("[qwen3-tts] Warmup complete.")

    # Full 6-case benchmark on Serena (warm gentle young female voice)
    out_dir = SAMPLES_DIR / "01_qwen3_tts_1.7b_serena"
    out_dir.mkdir(parents=True, exist_ok=True)
    case_results = []
    total_gen_sec = 0.0
    total_audio_sec = 0.0
    total_chars = 0

    for case in CASES:
        torch.cuda.synchronize()
        t0 = time.perf_counter()
        wavs, sr = model.generate_custom_voice(
            text=case.text,
            language="Chinese",
            speaker="Serena",
            instruct=case.instruct,
        )
        torch.cuda.synchronize()
        gen_sec = time.perf_counter() - t0

        wav_path = out_dir / f"{case.id}.wav"
        mp3_path = out_dir / f"{case.id}.mp3"
        sf.write(str(wav_path), wavs[0], sr)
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
        print(
            f"[qwen3-tts/Serena] {case.id}: gen={gen_sec:.2f}s audio={audio_sec:.2f}s rtf={rtf:.2f}"
        )

    # Also save a reference anchor WAV of Serena (purely synthetic, Apache-2.0!)
    # for zero-shot / controllable cloning models (CosyVoice3, IndexTTS-2.5) so we can
    # compare prosody on the exact same copyright-free teacher timbre as well.
    ref_wav_path = SAMPLES_DIR / "teacher_ref_serena.wav"
    ref_text = "同学们好，今天我们一起来一步一步把这道题的规律看明白，其实一点都不难，跟着老师慢慢来！"
    ref_wavs, ref_sr = model.generate_custom_voice(
        text=ref_text,
        language="Chinese",
        speaker="Serena",
        instruct="用温柔亲切、明亮清晰、富有耐心的中国小学女老师讲课语气说，吐字标准，节奏从容自然。",
    )
    sf.write(str(ref_wav_path), ref_wavs[0], ref_sr)
    (SAMPLES_DIR / "teacher_ref_serena.txt").write_text(ref_text, encoding="utf-8")
    print(f"[qwen3-tts] Saved synthetic Apache-2.0 teacher reference: {ref_wav_path}")

    # Also generate 2 quick comparison samples with Vivian (brighter young female voice)
    vivian_dir = SAMPLES_DIR / "01b_qwen3_tts_1.7b_vivian"
    vivian_dir.mkdir(parents=True, exist_ok=True)
    for case in [CASES[1], CASES[3]]:
        wavs, sr = model.generate_custom_voice(
            text=case.text,
            language="Chinese",
            speaker="Vivian",
            instruct=case.instruct,
        )
        wav_path = vivian_dir / f"{case.id}.wav"
        mp3_path = vivian_dir / f"{case.id}.mp3"
        sf.write(str(wav_path), wavs[0], sr)
        wav_to_mp3(wav_path, mp3_path)
        wav_path.unlink(missing_ok=True)
        print(f"[qwen3-tts/Vivian] {case.id} saved.")

    peak_vram_mib = torch.cuda.max_memory_allocated() / (1024 * 1024)
    avg_sec_per_char = total_gen_sec / total_chars
    est_2688_min_by_chars = (avg_sec_per_char * TOTAL_SITE_CHARS) / 60.0
    est_2688_min_by_lines = ((total_gen_sec / len(CASES)) * TOTAL_SITE_LINES) / 60.0

    summary = {
        "model": MODEL_ID,
        "speaker": "Serena",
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
    save_benchmark("01_qwen3_tts_1.7b_serena", summary)
    print(
        f"[qwen3-tts] DONE | peak VRAM={peak_vram_mib:.0f} MiB | avg RTF={summary['avg_rtf']} | "
        f"est 2688 lines (by chars)={est_2688_min_by_chars:.1f} min"
    )
    del model
    gc.collect()
    torch.cuda.empty_cache()


if __name__ == "__main__":
    run()
