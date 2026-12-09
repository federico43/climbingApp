#!/usr/bin/env bash
# Builds assets/videos/footwork-demo.mp4 from Federico's clip (IMG_0947.MOV,
# project files): what the footwork module's intro shows a beginner.
#
#   bash scripts/technique-modules/demo/footwork-demo.sh <IMG_0947.MOV> [out.mp4]
#
# - iPhone clips are HDR (HLG, BT.2020): tone-mapped to normal colours (SDR,
#   BT.709), or phones show them washed out (Federico 2026-12-07).
# - No walk in / walk out; zoomed on the climber; 3:4 so it's big on the slide.
# - Part 1, slow motion (0.4×) of one move: a ring on the climber's left foot while it
#   presses flat on the bare wall and the right hand moves.
# - Part 2, the whole climb at normal speed, the frame tilting up with the climber.
# Times and positions are for this clip only: a new cut needs new numbers.
set -euo pipefail
SRC="${1:?path to IMG_0947.MOV}"
OUT="${2:-assets/videos/footwork-demo.mp4}"
DIR="$(cd "$(dirname "$0")" && pwd)"
FONTS="$DIR/../../../assets/fonts"
TITLE="$FONTS/Archivo-CondensedBlack.ttf"
MONO="$FONTS/JetBrainsMono-SemiBold.ttf"

# HDR (HLG) → SDR
TM="zscale=tin=arib-std-b67:min=bt2020nc:pin=bt2020:rin=tv:t=linear:npl=200,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=mobius:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p"
BOX="box=1:boxcolor=0x121014@0.80:boxborderw=14"
MINTBOX="box=1:boxcolor=0x8AD6A2:boxborderw=12"
top() { # $1 small mono line, $2 title line, $3 enable
  echo "drawtext=fontfile=$MONO:text='$1':fontsize=28:fontcolor=0x8AD6A2:x=(w-text_w)/2:y=30:$BOX:enable='$3',drawtext=fontfile=$TITLE:text='$2':fontsize=52:fontcolor=0xF2F1F0:x=(w-text_w)/2:y=84:$BOX:enable='$3'"
}

# Part 1: 8.0–10.4 s at 0.4× = 6 s. The left foot is flat on the bare wall
# from 8.95 to 10.2 s (2.4–5.5 s here); the right hand moves at 9.0–9.6 s.
P1="[0:v]trim=start=8.0:end=10.4,setpts=(PTS-STARTPTS)/0.4,$TM,crop=648:864:86:586,scale=720:960,fps=30[p1v];\
[p1v][1:v]overlay=x=306-56:y=764-56:enable='between(t,2.35,5.5)',\
$(top 'SLOW MOTION' 'WATCH THE LEFT FOOT' 'gte(t,0)'),\
drawtext=fontfile=$TITLE:text='FLAT ON THE WALL · NO HOLD':fontsize=38:fontcolor=0x121014:x=max(20\,306-text_w/2):y=846:$MINTBOX:enable='between(t,2.35,5.5)',\
drawtext=fontfile=$TITLE:text='WHILE A HAND MOVES':fontsize=38:fontcolor=0x121014:x=max(20\,306-text_w/2):y=896:$MINTBOX:enable='between(t,2.6,5.5)',\
format=yuv420p[p1]"

# Part 2: the whole climb, 3.8–24.2 s (20.4 s), tilting up with the climber;
# its title goes after 3.5 s so it never hides the hands at the top.
P2="[0:v]trim=start=3.8:end=24.2,setpts=PTS-STARTPTS,$TM,crop=907:1210:0:'if(lt(t,4),430,if(lt(t,17),430-(t-4)*180/13,250))',scale=720:960,fps=30,\
$(top 'NORMAL SPEED' 'THE WHOLE CLIMB' 'lt(t,3.5)'),format=yuv420p[p2]"

ffmpeg -v error -y -i "$SRC" -loop 1 -i "$DIR/ring.png" -filter_complex "$P1;$P2;[p1][p2]xfade=transition=fade:duration=0.3:offset=5.7,format=yuv420p[v]" \
  -map "[v]" -an -c:v libx264 -profile:v main -pix_fmt yuv420p -crf 27 -preset slow \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv \
  -movflags +faststart "$OUT"
ffprobe -v error -show_entries stream=width,height,color_transfer:format=duration,size -of compact "$OUT"
