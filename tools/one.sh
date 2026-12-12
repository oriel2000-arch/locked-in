#!/bin/bash
# one.sh tape idx startU "Name"
set -e
T=$1; I=$2; U=$3; NAME=$4; D=/home/claude/clip/$T
mkdir -p $D && cd /home/claude/clip
[ -f $T.f32 ] || ffmpeg -v error -y -i /home/claude/locked-in/study/tapes/$T.mp3 -ac 2 -ar 48000 -f f32le $T.f32
python3 prep.py $T.f32 $I $U $D
ffmpeg -v error -y -f f32le -ar 48000 -ac 2 -i $D/mix.f32 -af loudnorm=I=-14:TP=-1 -ar 48000 $D/mix.wav
rm -rf $D/frames; python3 render.py 0 900 $D $U
ffmpeg -v error -y -framerate 30 -i $D/frames/f%04d.jpg -i $D/mix.wav -c:v libx264 -preset veryfast -crf 17 -pix_fmt yuv420p -c:a aac -b:a 256k -shortest -movflags +faststart "/home/claude/out/clips/LOCKED IN $NAME clip 9x16.mp4"
rm -rf $D/frames $T.f32 $D/mix.f32
echo DONE $NAME
