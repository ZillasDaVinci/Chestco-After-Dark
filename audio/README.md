# Chestco. After Dark — Prerecorded Audio Archive

This directory houses the documentary-style spoken narration scripts (`audio/scripts/`) and guides the offline/build-time generation of prerecorded **Kokoro-82M** MP3 audio files (`public/audio/`) for both narrator voices:

- **Michael** (`am_michael`)
- **Heart** (`af_heart`)

All generation uses free, open-source software (**Kokoro-82M ONNX `q8`** + **FFmpeg `libmp3lame`**) with **zero recurring operating cost** and **no visitor-side AI downloads**.

## Storage & Free Hosting Projection

Across **46 case files / 361 narration sections (722 MP3 recordings total, 34,082 spoken words)**:

- Audio format: **Mono, 24 kHz, 64 kbps CBR MP3**, loudness normalized to **-16 LUFS** (~0.48 MB/min).
- Estimated runtime: **~230.3 min** (single voice) / **~460.6 min** (both voices).
- Projected size for both voices: **~221.1 MB** at 64 kbps (**~276.3 MB** at 80 kbps, **~331.6 MB** at 96 kbps).
- Individual MP3 size: **~100 KB–900 KB** (well below GitHub's 100 MB file limit).
- GitHub Pages free limits: **1 GB published site limit**, **100 GB/month soft bandwidth limit**, **10 min build limit**.
- **Optional zero-cost offload for future growth**: If the archive expands past ~700 MB, upload `public/audio/` to a free **Cloudflare R2** bucket (10 GB storage, **zero egress bandwidth fees**) and set the GitHub Actions repository variable `VITE_AUDIO_BASE_URL` to your public R2 URL. No code changes are required.

## Commands

```bash
# 1. Regenerate documentary narration scripts from live case files
npm run generate:scripts

# 2. Preview pending recordings, word counts, and projected MB
npm run generate:audio -- --dry-run

# 3. Install isolated Kokoro runtime into .audio-tools/ (keeps web app clean)
npm run generate:audio -- --install-tools

# 4. Generate a single case file in both voices
npm run generate:audio -- --case CADA-0001

# 5. Generate a batch (uses content hashes — unchanged files are skipped)
npm run generate:audio -- --range 1-10 --voice both --bitrate 64k

# 6. Validate every MP3 file with ffprobe and rebuild public/audio/manifest.json
npm run validate:audio
```

## Parallel GitHub Actions Generation

Run **Actions → Generate Podcast Audio Archive → Run workflow** (`.github/workflows/generate-audio.yml`). It runs 4 parallel shards on free `ubuntu-latest` runners, caches the Kokoro model, validates outputs with `ffprobe`, updates `public/audio/manifest.json`, and commits results back to `main` without interrupting `.github/workflows/deploy.yml`.
