#!/bin/sh
# Cuts every track to whole ten-second tests. Usage: sh art/music.sh <folder with the downloaded tracks>
# Each test lasts exactly ten seconds, so the tempo is nudged until ten seconds is a whole number of bars.
# A slot is 10.4 s: ten seconds of music and a tail that fades under the next world. Every world has three, from two or three different tracks.
set -e; src=$1; out=$(dirname "$0")/../public/art/music; mkdir -p "$out"; t=$(mktemp -d)
MASTER='loudnorm=I=-15:TP=-1.5:LRA=7,aresample=44100'
n=0
slot() { # track start tempo
  f=$(ls "$src/$1".*); ffmpeg -nostdin -loglevel error -y -ss "$2" -i "$f" -af "rubberband=tempo=$3:transients=crisp,apad=pad_dur=1,atrim=0:10.4,afade=t=in:d=0.006,afade=t=out:st=10.02:d=0.36,$MASTER" -ac 2 -t 10.4 "$t/$n.wav"; n=$((n + 1)); }
pack() { ffmpeg -nostdin -loglevel error -y -i "$t/0.wav" -i "$t/1.wav" -i "$t/2.wav" -filter_complex '[0][1][2]concat=n=3:v=0:a=1' -map_metadata -1 -c:a libmp3lame -b:a 112k "$out/$1.mp3"; n=0; }
# lava: brass and war drums
slot boss-battle-music 9.195 0.96; slot battle-theme-a 19.783 0.986; slot boss-battle-music 105.198 0.96; pack forge
# laser: strings over machines
slot the-last-stand 129.974 1.0; slot inevitable 125.504 0.923; slot the-last-stand 101.97 1.0; pack lab
# ice: the cold hero
slot a-legend-will-rise-orchestral 40.229 0.96; slot starlightsaber 60.128 1.028; slot a-legend-will-rise-orchestral 0.615 0.96; pack polar
# pizza: a merry chase
slot treasure-hunter 6.954 1.067; slot battle-theme-a 31.289 0.986; slot treasure-hunter 38.951 1.067; pack sweets
# wind: a march
slot qazijamjam-orchestral-battle-theme 100.972 1.067; slot war-theme 104.606 0.946; slot qazijamjam-orchestral-battle-theme 75.639 1.067; pack canyon
# sea: the race against the clock
slot determined-pursuit-epic-orchestra-loop 19.47 1.05; slot swordfight 32.102 1.029; slot determined-pursuit-epic-orchestra-loop 71.97 1.05; pack sea
# Menu and results loop: the first second is repeated at the end, so the loop points never touch the edges of the file.
loop() { # name track start length
  f=$(ls "$src/$2".*); ffmpeg -nostdin -loglevel error -y -ss "$3" -t "$(awk "BEGIN{print $4+0.08}")" -i "$f" -af "$MASTER" -ac 2 "$t/l.wav"
  ffmpeg -nostdin -loglevel error -y -i "$t/l.wav" -i "$t/l.wav" -filter_complex "[1]atrim=0:1.28[b];[0][b]acrossfade=d=0.08:c1=tri:c2=tri" -map_metadata -1 -c:a libmp3lame -b:a 112k "$out/$1.mp3"; }
loop menu epic-main-menu-theme-loop 13.40 34.909
loop end final-stand 23.41 24
rm -r "$t"; ls -la "$out"
