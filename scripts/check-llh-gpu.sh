#!/usr/bin/env bash
set -u

echo
echo "LLH GPU CHECK"
echo "This check does not install software or change your computer."
echo

if command -v nvidia-smi >/dev/null 2>&1; then
  nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv
  echo
  echo "A GPU reporting 8 GiB or more may be suitable for local model testing."
else
  echo "nvidia-smi was not found. There may be no NVIDIA GPU, or its driver may be missing."
fi

echo
if command -v free >/dev/null 2>&1; then
  free -h
fi
echo
echo "GPU check finished. Do not share passwords or secret keys."
