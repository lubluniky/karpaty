#!/bin/bash
# Осмотр ролика: длина, кадры, громкость, тишина и лист «кадр в секунду».  tools/film/check.sh файл.mp4
set -euo pipefail; F=${1:?файл}
ffprobe -v error -count_frames -show_entries stream=codec_name,profile,width,height,r_frame_rate,nb_read_frames,duration,sample_rate,pix_fmt -of compact=p=0 "$F"; ls -la "$F" | awk '{print $5/1e6 " МБ"}'
ffmpeg -hide_banner -nostats -i "$F" -vn -af ebur128=peak=true:framelog=quiet,silencedetect=n=-55dB:d=0.7 -f null - 2>&1 | grep -E "I:|LRA:|Peak:|silence_" || true
ffmpeg -hide_banner -nostats -i "$F" -an -vf "blackdetect=d=0.5:pix_th=0.04,freezedetect=n=0.0005:d=0.5" -f null - 2>&1 | grep -E "black_start|freeze_" || true
ffmpeg -y -loglevel error -i "$F" -vf "fps=1,scale=640:-1,tile=4x5" "${F%.mp4}-sheet%d.jpg"; ls "${F%.mp4}"-sheet*.jpg
