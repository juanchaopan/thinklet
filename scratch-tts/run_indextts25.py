"""Benchmark & sample synthesis for IndexTTS-2.5 (Bilibili Model License)."""

from __future__ import annotations

import gc
import sys
import time
from pathlib import Path

import torch

from corpus import (
    CASES,
    MODELS_DIR,
    SAMPLES_DIR,
    TOTAL_SITE_CHARS,
    TOTAL_SITE_LINES,
    VENDOR_DIR,
    save_benchmark,
    wav_to_mp3,
)

INDEX_REPO = VENDOR_DIR / "index-tts"
MODEL_DIR = MODELS_DIR / "IndexTTS-2.5"


def ensure_model() -> None:
    if (MODEL_DIR / "config.yaml").exists():
        return
    from huggingface_hub import snapshot_download

    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    print(f"[indextts2.5] Downloading IndexTeam/IndexTTS-2.5 -> {MODEL_DIR}")
    snapshot_download("IndexTeam/IndexTTS-2.5", local_dir=str(MODEL_DIR))


def run() -> None:
    sys.path.insert(0, str(INDEX_REPO))
    ensure_model()

    from indextts.infer_v2_5 import IndexTTS2

    ref_wav = SAMPLES_DIR / "teacher_ref_serena.wav"
    if not ref_wav.exists():
        raise FileNotFoundError(f"Missing teacher reference audio: {ref_wav}")

    torch.cuda.reset_peak_memory_stats()
    t_load_start = time.perf_counter()
    print(f"[indextts2.5] Loading {MODEL_DIR} (use_bf16=True, use_qwen_emo=True)...")
    tts = IndexTTS2(
        cfg_path=str(MODEL_DIR / "config.yaml"),
        model_dir=str(MODEL_DIR),
        use_bf16=True,
        use_qwen_emo=True,
    )
    load_sec = time.perf_counter() - t_load_start
    print(f"[indextts2.5] Loaded in {load_sec:.2f}s")

    # Warmup
    warm_wav = SAMPLES_DIR / "_warm_indextts.wav"
    tts.infer(
        spk_audio_prompt=str(ref_wav),
        text="你好，同学们！",
        lang="ZH",
        output_path=str(warm_wav),
        verbose=False,
    )
    warm_wav.unlink(missing_ok=True)
    torch.cuda.synchronize()
    print("[indextts2.5] Warmup complete.")

    out_dir = SAMPLES_DIR / "04_indextts_2.5"
    out_dir.mkdir(parents=True, exist_ok=True)
    case_results = []
    total_gen_sec = 0.0
    total_audio_sec = 0.0
    total_chars = 0

    for case in CASES:
        wav_path = out_dir / f"{case.id}.wav"
        mp3_path = out_dir / f"{case.id}.mp3"

        torch.cuda.synchronize()
        t0 = time.perf_counter()
        tts.infer(
            spk_audio_prompt=str(ref_wav),
            text=case.text,
            lang="ZH",
            output_path=str(wav_path),
            use_emo_text=True,
            emo_text=case.indextts_emo,
            emo_alpha=0.55,
            use_random=False,
            verbose=False,
        )
        torch.cuda.synchronize()
        gen_sec = time.perf_counter() - t0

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
        print(f"[indextts2.5] {case.id}: gen={gen_sec:.2f}s audio={audio_sec:.2f}s rtf={rtf:.2f}")

    peak_vram_mib = torch.cuda.max_memory_allocated() / (1024 * 1024)
    avg_sec_per_char = total_gen_sec / total_chars
    est_2688_min_by_chars = (avg_sec_per_char * TOTAL_SITE_CHARS) / 60.0
    est_2688_min_by_lines = ((total_gen_sec / len(CASES)) * TOTAL_SITE_LINES) / 60.0

    summary = {
        "model": "IndexTeam/IndexTTS-2.5",
        "mode": "Zero-shot voice cloning + use_emo_text (emo_alpha=0.55)",
        "license": "bilibili Model Use License (<1亿 MAU & <1亿 RMB/yr free commercial)",
        "load_sec": round(load_sec, 2),
        "peak_vram_mib": round(peak_vram_mib, 1),
        "avg_rtf": round(total_gen_sec / total_audio_sec, 3),
        "avg_sec_per_line": round(total_gen_sec / len(CASES), 2),
        "avg_sec_per_char": round(avg_sec_per_char, 4),
        "est_total_min_by_chars": round(est_2688_min_by_chars, 1),
        "est_total_min_by_lines": round(est_2688_min_by_lines, 1),
        "cases": case_results,
    }
    save_benchmark("04_indextts_2.5", summary)
    print(
        f"[indextts2.5] DONE | peak VRAM={peak_vram_mib:.0f} MiB | avg RTF={summary['avg_rtf']} | "
        f"est 2688 lines (by chars)={est_2688_min_by_chars:.1f} min"
    )
    del tts
    gc.collect()
    torch.cuda.empty_cache()


if __name__ == "__main__":
    run()
