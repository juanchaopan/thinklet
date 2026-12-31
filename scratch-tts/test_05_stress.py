"""Focused stress-detection blind test on ABRSM sentence 05 (Edge-TTS vs CosyVoice3)."""

from __future__ import annotations

import subprocess
import sys
import time
import types
from pathlib import Path

import torch
import torchaudio

from corpus import MODELS_DIR, SAMPLES_DIR, VENDOR_DIR, patch_safetensors_no_mmap, wav_to_mp3

VARIANTS = [
    {
        "id": "05b_abrsm_cadence_stress_keep",
        "edge_text": (
            "D 和降 B，都在一级和弦里。C 夹在它们中间，从 D 一步走到降 B，是经过音，不用管它。"
            "同时有 D 和降 B 的，只有一级和弦！"
        ),
        "cosy_text": (
            "D 和降 B，<strong>都</strong>在一级和弦里。[breath]"
            "C 夹在它们中间，从 D 一步走到降 B，是<strong>经过音</strong>，<strong>不用管它</strong>。[breath]"
            "同时有 D 和降 B 的，<strong>只有</strong>一级和弦！"
        ),
        "instruct": (
            "用清晰干练、重点分明的音乐女老师讲课语气说，逻辑转折处有自然停顿，"
            "把“都”“经过音”“不用管它”“只有”这几处关键词读出轻重对比。"
        ),
    },
    {
        "id": "05c_abrsm_cadence_stress_opt",
        "edge_text": (
            "D 和降 B，都在一级和弦里；至于 C 呢，它夹在中间，从 D 一步走到降 B，是个经过音，不用管它。"
            "那同时有 D 和降 B 的，就只有一级和弦！"
        ),
        "cosy_text": (
            "D 和降 B，<strong>都</strong>在一级和弦里。[breath]"
            "至于 C 呢，它夹在中间，从 D 一步走到降 B，是个<strong>经过音</strong>，<strong>不用管它</strong>。[breath]"
            "那同时有 D 和降 B 的，就<strong>只有</strong>一级和弦！"
        ),
        "instruct": (
            "用亲切自然、像面对面给孩子讲题的音乐女老师语气说，讲到“至于 C 呢”稍微放缓停顿，"
            "重点强调“经过音”“不用管它”和最后的“只有”。"
        ),
    },
]


def run() -> None:
    # 1. Edge-TTS Xiaoxiao
    edge_dir = SAMPLES_DIR / "00_edge_tts_xiaoxiao"
    for v in VARIANTS:
        dst = edge_dir / f"{v['id']}.mp3"
        subprocess.run(
            [
                "uvx",
                "--python",
                "3.12",
                "edge-tts==7.3.1",
                "--voice",
                "zh-CN-XiaoxiaoNeural",
                "--text",
                v["edge_text"],
                "--write-media",
                str(dst),
            ],
            check=True,
        )
        print(f"[edge-tts] generated {dst}")

    # 2. Fun-CosyVoice3-0.5B-2512
    patch_safetensors_no_mmap()
    sys.modules.setdefault("pyworld", types.ModuleType("pyworld"))
    cosy_repo = VENDOR_DIR / "CosyVoice"
    sys.path.insert(0, str(cosy_repo))
    sys.path.insert(0, str(cosy_repo / "third_party" / "Matcha-TTS"))
    from cosyvoice.cli.cosyvoice import AutoModel

    cosyvoice = AutoModel(model_dir=str(MODELS_DIR / "Fun-CosyVoice3-0.5B-2512"))
    ref_wav = str(SAMPLES_DIR / "teacher_ref_serena.wav")
    cosy_dir = SAMPLES_DIR / "03_cosyvoice3_0.5b"

    for v in VARIANTS:
        t0 = time.perf_counter()
        chunks = [
            c["tts_speech"]
            for c in cosyvoice.inference_instruct2(
                v["cosy_text"],
                f"You are a helpful assistant. {v['instruct']}<|endofprompt|>",
                ref_wav,
                stream=False,
            )
        ]
        full_wav = torch.cat(chunks, dim=1) if len(chunks) > 1 else chunks[0]
        wav_path = cosy_dir / f"{v['id']}.wav"
        mp3_path = cosy_dir / f"{v['id']}.mp3"
        torchaudio.save(str(wav_path), full_wav.cpu(), cosyvoice.sample_rate)
        audio_sec = wav_to_mp3(wav_path, mp3_path)
        wav_path.unlink(missing_ok=True)
        print(f"[cosyvoice3] generated {mp3_path} (gen={time.perf_counter()-t0:.1f}s, audio={audio_sec:.2f}s)")


if __name__ == "__main__":
    run()
