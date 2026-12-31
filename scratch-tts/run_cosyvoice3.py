"""Benchmark & sample synthesis for Fun-CosyVoice3-0.5B-2512 (Apache-2.0)."""

from __future__ import annotations

import gc
import sys
import time
import types
from pathlib import Path

import torch
import torchaudio

from corpus import (
    CASES,
    MODELS_DIR,
    SAMPLES_DIR,
    TOTAL_SITE_CHARS,
    TOTAL_SITE_LINES,
    VENDOR_DIR,
    patch_safetensors_no_mmap,
    save_benchmark,
    wav_to_mp3,
)

COSY_REPO = VENDOR_DIR / "CosyVoice"
MODEL_DIR = MODELS_DIR / "Fun-CosyVoice3-0.5B-2512"


def ensure_model() -> None:
    if (MODEL_DIR / "cosyvoice3.yaml").exists():
        return
    from huggingface_hub import snapshot_download

    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    print(f"[cosyvoice3] Downloading FunAudioLLM/Fun-CosyVoice3-0.5B-2512 -> {MODEL_DIR}")
    snapshot_download("FunAudioLLM/Fun-CosyVoice3-0.5B-2512", local_dir=str(MODEL_DIR), max_workers=2)


def run() -> None:
    patch_safetensors_no_mmap()
    sys.modules.setdefault("pyworld", types.ModuleType("pyworld"))
    sys.path.insert(0, str(COSY_REPO))
    sys.path.insert(0, str(COSY_REPO / "third_party" / "Matcha-TTS"))
    ensure_model()

    from cosyvoice.cli.cosyvoice import AutoModel

    # Use our Apache-2.0 synthetic Chinese female teacher reference from Qwen3-TTS Serena
    # (or fallback to CosyVoice's built-in asset if missing).
    ref_wav = SAMPLES_DIR / "teacher_ref_serena.wav"
    ref_txt_path = SAMPLES_DIR / "teacher_ref_serena.txt"
    if not ref_wav.exists():
        ref_wav = COSY_REPO / "asset" / "zero_shot_prompt.wav"
        ref_text = "希望你以后能够做的比我还好呦。"
    else:
        ref_text = ref_txt_path.read_text(encoding="utf-8").strip()

    torch.cuda.reset_peak_memory_stats()
    t_load_start = time.perf_counter()
    print(f"[cosyvoice3] Loading {MODEL_DIR} ...")
    cosyvoice = AutoModel(model_dir=str(MODEL_DIR))
    load_sec = time.perf_counter() - t_load_start
    print(f"[cosyvoice3] Loaded in {load_sec:.2f}s (sample_rate={cosyvoice.sample_rate}Hz)")

    # Warmup
    for _ in cosyvoice.inference_zero_shot(
        "你好，同学们！",
        f"You are a helpful assistant.<|endofprompt|>{ref_text}",
        str(ref_wav),
        stream=False,
    ):
        pass
    torch.cuda.synchronize()
    print("[cosyvoice3] Warmup complete.")

    out_dir = SAMPLES_DIR / "03_cosyvoice3_0.5b"
    out_dir.mkdir(parents=True, exist_ok=True)
    case_results = []
    total_gen_sec = 0.0
    total_audio_sec = 0.0
    total_chars = 0

    for case in CASES:
        torch.cuda.synchronize()
        t0 = time.perf_counter()
        chunks = []
        # For cases with inline emphasis/breath tags (<strong> / [breath]), use instruct2
        # which supports both natural-language instruction AND fine-grained tags!
        instruct_prompt = f"You are a helpful assistant. {case.instruct}<|endofprompt|>"
        for chunk in cosyvoice.inference_instruct2(
            case.cosy_text,
            instruct_prompt,
            str(ref_wav),
            stream=False,
        ):
            chunks.append(chunk["tts_speech"])
        torch.cuda.synchronize()
        gen_sec = time.perf_counter() - t0

        full_wav = torch.cat(chunks, dim=1) if len(chunks) > 1 else chunks[0]
        wav_path = out_dir / f"{case.id}.wav"
        mp3_path = out_dir / f"{case.id}.mp3"
        torchaudio.save(str(wav_path), full_wav.cpu(), cosyvoice.sample_rate)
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
        print(f"[cosyvoice3] {case.id}: gen={gen_sec:.2f}s audio={audio_sec:.2f}s rtf={rtf:.2f}")

    peak_vram_mib = torch.cuda.max_memory_allocated() / (1024 * 1024)
    avg_sec_per_char = total_gen_sec / total_chars
    est_2688_min_by_chars = (avg_sec_per_char * TOTAL_SITE_CHARS) / 60.0
    est_2688_min_by_lines = ((total_gen_sec / len(CASES)) * TOTAL_SITE_LINES) / 60.0

    summary = {
        "model": "FunAudioLLM/Fun-CosyVoice3-0.5B-2512",
        "sample_rate": cosyvoice.sample_rate,
        "mode": "inference_instruct2 + inline <strong>/[breath] tags",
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
    save_benchmark("03_cosyvoice3_0.5b", summary)
    print(
        f"[cosyvoice3] DONE | peak VRAM={peak_vram_mib:.0f} MiB | avg RTF={summary['avg_rtf']} | "
        f"est 2688 lines (by chars)={est_2688_min_by_chars:.1f} min"
    )
    del cosyvoice
    gc.collect()
    torch.cuda.empty_cache()


if __name__ == "__main__":
    run()
