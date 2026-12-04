#!/usr/bin/env bash
# Makes placeholder sample clips + a royalty-free music bed (generated tones) so the
# demo runs before you have real footage. Replace samples/ with your own clips.
set -e
cd "$(dirname "$0")/.."
# drawtext needs freetype: use ffmpeg-full if installed
for b in /usr/local/opt/ffmpeg-full/bin /opt/homebrew/opt/ffmpeg-full/bin; do [ -x "$b/ffmpeg" ] && export PATH="$b:$PATH" && break; done
mkdir -p samples/clips samples/past music
mk() { # name colour seconds label
  ffmpeg -y -v error -f lavfi -i "color=c=$2:s=720x1280:d=$3,format=yuv420p" \
    -f lavfi -i "sine=frequency=$((200 + RANDOM % 400)):duration=$3" \
    -vf "drawtext=text='$4':fontcolor=white:fontsize=64:x=(w-text_w)/2:y=(h-text_h)/2" \
    -c:v libx264 -preset ultrafast -c:a aac -shortest "$1"
}
mk samples/clips/01_walk_in.mp4  "#3b6e8f" 6 "walking in"
mk samples/clips/02_menu.mp4     "#8f5a3b" 5 "menu board"
mk samples/clips/03_first_bite.mp4 "#a83b5c" 7 "first bite"
mk samples/clips/04_reaction.mp4 "#4f8f3b" 6 "reaction"
mk samples/clips/05_rate.mp4     "#6b3b8f" 5 "rate ko to"
mk samples/past/past_1.mp4 "#222222" 8 "past video 1"
mk samples/past/past_2.mp4 "#333333" 8 "past video 2"
# 30s lofi-ish chord bed (generated, so royalty-free)
ffmpeg -y -v error -f lavfi -i "sine=f=220:d=30" -f lavfi -i "sine=f=277:d=30" -f lavfi -i "sine=f=330:d=30" \
  -filter_complex "[0][1][2]amix=inputs=3,volume=0.6,tremolo=f=2:d=0.4,afade=t=in:d=1[a]" -map "[a]" music/chill_lofi_demo.mp3
echo "Samples in ./samples, music bed in ./music"
