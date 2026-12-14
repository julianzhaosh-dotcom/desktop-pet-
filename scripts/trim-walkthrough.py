#!/usr/bin/env python3
"""Trim lead-in/out empty frames from the raw walkthrough recording."""
import re, subprocess, sys

raw, out, crf = sys.argv[1], sys.argv[2], (sys.argv[3] if len(sys.argv) > 3 else "19")
dur = float(subprocess.check_output([
    "ffprobe", "-v", "error", "-show_entries", "format=duration",
    "-of", "default=noprint_wrappers=1:nokey=1", raw
], text=True).strip())

log = subprocess.check_output([
    "ffmpeg", "-hide_banner", "-i", raw,
    "-vf", "blackdetect=d=0.12:pix_th=0.12", "-an", "-f", "null", "-"
], stderr=subprocess.STDOUT, text=True)
intervals = []
for line in log.splitlines():
    m = re.search(r"black_start:\s*([0-9.]+).*black_end:\s*([0-9.]+)", line)
    if m:
        intervals.append((float(m.group(1)), float(m.group(2))))
print("black intervals", intervals, "dur", dur)

start, end = 0.0, dur
# Drop an early black/blank flash even if a short non-black Xvfb color precedes it.
early = [iv for iv in intervals if iv[0] <= 4.0]
if early:
    start = max(0.0, early[-1][1])
late = [iv for iv in intervals if iv[1] >= dur - 0.6 or iv[0] >= dur - 1.5]
if late:
    end = min(dur, late[0][0])

if end - start < 40:
    print("trim too aggressive, using almost full clip", start, end)
    start, end = (start if start <= 8 else 0.0), dur

print(f"trim {start:.3f} -> {end:.3f} ({end-start:.2f}s)")
subprocess.check_call([
    "ffmpeg", "-y", "-hide_banner", "-loglevel", "warning",
    "-ss", f"{start:.3f}", "-to", f"{end:.3f}", "-i", raw,
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "medium", "-crf", crf,
    "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2",
    "-movflags", "+faststart", out
])
