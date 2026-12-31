"""Diagnostic test: does CosyVoice3 actually produce audible stress via cross_lingual <strong> / [accent]?"""

from __future__ import annotations

import subprocess
import sys
import time
import types
from pathlib import Path

import torch
import torchaudio

from corpus import MODELS_DIR, SAMPLES_DIR, VENDOR_DIR, patch_safetensors_no_mmap, wav_to_mp3


def run() -> None:
    patch_safetensors_no_mmap()
    sys.modules.setdefault("pyworld", types.ModuleType("pyworld"))
    cosy_repo = VENDOR_DIR / "CosyVoice"
    sys.path.insert(0, str(cosy_repo))
    sys.path.insert(0, str(cosy_repo / "third_party" / "Matcha-TTS"))
    from cosyvoice.cli.cosyvoice import AutoModel

    cosyvoice = AutoModel(model_dir=str(MODELS_DIR / "Fun-CosyVoice3-0.5B-2512"))
    ref_wav = str(SAMPLES_DIR / "teacher_ref_serena.wav")
    out_dir = SAMPLES_DIR / "03_cosyvoice3_0.5b"

    # Context-aware phrasing right after: "先看第 1 个框，第 3 小节：D、C、降 B。"
    # Test A: CosyVoice3 inference_cross_lingual with <strong> (official fine-grained control mode!)
    # Test B: CosyVoice3 inference_cross_lingual with [accent] + <strong>
    # Test C: Edge-TTS with context-aware Mandarin phrasing (pause right before focus words)
    tests = [
        (
            "05d_cosy_crosslingual_strong",
            "You are a helpful assistant.<|endofprompt|>"
            "D和降B，都在一级和弦里。[breath]"
            "可中间夹着的这个C呢，从D一步走到降B，只是个<strong>经过音</strong>，<strong>不用管它</strong>。[breath]"
            "同时有D和降B的，<strong>只有</strong>一级和弦！",
        ),
        (
            "05e_cosy_crosslingual_keep_strong",
            "You are a helpful assistant.<|endofprompt|>"
            "D和降B都在一级和弦里。[breath]"
            "C夹在它们中间，从D一步走到降B，是<strong>经过音</strong>，<strong>不用管它</strong>。[breath]"
            "同时有D和降B的，<strong>只有</strong>一级和弦！",
        ),
    ]

    for name, txt in tests:
        t0 = time.perf_counter()
        chunks = [
            c["tts_speech"]
            for c in cosyvoice.inference_cross_lingual(txt, ref_wav, stream=False)
        ]
        full_wav = torch.cat(chunks, dim=1) if len(chunks) > 1 else chunks[0]
        wav_path = out_dir / f"{name}.wav"
        mp3_path = out_dir / f"{name}.mp3"
        torchaudio.save(str(wav_path), full_wav.cpu(), cosyvoice.sample_rate)
        audio_sec = wav_to_mp3(wav_path, mp3_path)
        wav_path.unlink(missing_ok=True)
        print(f"[cosyvoice3 cross_lingual] {name}: gen={time.perf_counter()-t0:.1f}s audio={audio_sec:.2f}s -> {mp3_path}")

    # Also test Edge-TTS with context-aware phrasing
    edge_dst = SAMPLES_DIR / "00_edge_tts_xiaoxiao" / "05d_edge_context_opt.mp3"
    edge_text = (
        "D 和降 B，都在一级和弦里。"
        "可中间夹着的这个 C 呢——从 D 一步走到降 B，只是个经过音，不用管它！"
        "那么同时有 D 和降 B 的，就只有一级和弦！"
    )
    subprocess.run(
        [
            "uvx",
            "--python",
            "3.12",
            "edge-tts==7.3.1",
            "--voice",
            "zh-CN-XiaoxiaoNeural",
            "--text",
            edge_text,
            "--write-media",
            str(edge_dst),
        ],
        check=True,
    )
    print(f"[edge-tts] generated {edge_dst}")


if __name__ == "__main__":
    run()
