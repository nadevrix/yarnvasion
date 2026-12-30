#!/bin/sh
# Packs the recorded effects into one file, public/art/sounds.wav. Usage: sh art/sounds.sh <folder with the downloads>
# Plain WAV on purpose: compressed formats add a small silence at the start, and a clock must be on time.
set -e; src=$1; here=$(dirname "$0")/..; t=$(mktemp -d); n=0
cut() { # name file start length
  ffmpeg -loglevel error -y -ss "$3" -t "$4" -i "$src/$2" -af "aformat=channel_layouts=mono,aresample=32000,afade=t=out:st=$(awk "BEGIN{print $4-0.03}"):d=0.03,apad=whole_dur=$4" -t "$4" -c:a pcm_f32le "$t/$1.wav"; }
cut splash  "in/cannon_miss_0.ogg" 0 1.60
cut drop1   "in/ws.mp3" 0.14 1.15
cut drop2   "in/ws.mp3" 1.36 1.20
cut drop3   "in/ws.mp3" 2.69 1.20
cut tick    "ticks/ticking clock - tick1.wav" 0.01 0.16
cut tock    "ticks/ticking clock - tick3.wav" 0.01 0.17
cut on      "$(cd "$src" && find breaker -name 'switch on.wav' -not -path '*__MACOSX*' | head -1)" 0.46 0.46
cut off     "$(cd "$src" && find breaker -name 'switch off.wav' -not -path '*__MACOSX*' | head -1)" 0.42 0.48
cut air     "$(cd "$src" && find swish -name 'swish-10.wav' -not -path '*__MACOSX*' | head -1)" 0 0.12
cut whack   "$(cd "$src" && find swish -name 'swish-7.wav' -not -path '*__MACOSX*' | head -1)" 0 0.19
W=wind-hit-time-morph/qubodup-timehitwind/qubodup; H=75-cc0-breaking-falling-hit-sfx/sfx_breaking_and_falling/bfh1
cut pull    "$W-slomo1.wav" 0.37 0.60
cut kick    "$W-megaswosh2.wav" 0 0.58
cut suck    "$W-megaswosh1.wav" 0 0.52
cut zwoop   "teleport/172206__fins__teleport.wav" 0 0.52
cut deep    "4-space-portal-sounds/tts/1.mp3" 0 1.50
cut body    "${H}_hit_02.ogg" 0 0.60
cut wood    "${H}_wood_hit_02.ogg" 0 0.26
cut heart   "heartbeat-single-sound/heartbeat.mp3_.flac" 0 0.75
cut steam   "steam-release-sounds/steam_hisses/steam hisses - Marker #3.wav" 0 0.90
cut machine "machine-shutting-down/MachinePowerOff.ogg" 0.90 1.30
cut crowd   "applause-in-a-large-hall-or-church/applause-clapping-church-crowd-immersive.wav" 1.0 3.60
python3 - "$t" "$here" <<'P'
import sys, json, subprocess, numpy as np
t, here = sys.argv[1:]; out, index, at = [], {}, 0
def load(name): a = np.frombuffer(subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', f'{t}/{name}.wav', '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32); return a / np.abs(a).max()
def ends(a, into, away): a = a.copy(); i, o = int(into * 32000), int(away * 32000); a[:i] *= np.linspace(0, 1, i) ** 1.2; a[len(a) - o:] *= np.linspace(1, 0, o) ** 1.5; return a
# The portal is three recordings at once: the blow of the shot, the hole tearing open, and the deep air inside it.
def portal(): a = ends(load('deep'), 0, 0.7) * 0.7; a = np.concatenate([np.zeros(640, np.float32), a]); k, z = load('kick'), load('zwoop'); a[:len(k)] += k * 0.75; a[:len(z)] += z * 0.9; return np.tanh(a)
made = {'portal': portal, 'pull': lambda: ends(load('pull'), 0.6, 0), 'machine': lambda: ends(load('machine'), 0, 0.8), 'crowd': lambda: ends(load('crowd'), 0.05, 1.6), 'steam': lambda: ends(load('steam'), 0, 0.5), 'heart': lambda: ends(load('heart'), 0, 0.2)}
for name in 'splash drop1 drop2 drop3 tick tock on off air whack pull portal suck body wood heart steam machine crowd'.split():
    a = made[name]() if name in made else load(name); a = a / np.abs(a).max() * 0.9; index[name] = [round(at / 32000, 4), round(len(a) / 32000, 4)]; pad = np.zeros(640, np.float32); out += [a, pad]; at += len(a) + 640
raw = (np.concatenate(out) * 32767).astype('<i2').tobytes()
subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 's16le', '-ar', '32000', '-ac', '1', '-i', '-', f'{here}/public/art/sounds.wav'], input=raw, check=True)
open(f'{here}/src/sounds.json', 'w').write(json.dumps(index) + '\n'); print(index, len(raw) // 1024, 'KB')
P
rm -r "$t"
