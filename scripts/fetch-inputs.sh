#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
mkdir -p inputs

fetch() {
  local output=$1 url=$2
  printf '%s\n' "curl -> inputs/$output ($url)"
  if ! curl --fail --location --silent --show-error --retry 1 --connect-timeout 15 --max-time 180 \
       --output "inputs/$output.part" --write-out 'HTTP %{http_code}; downloaded %{size_download} bytes\n' "$url"; then
    rm -f "inputs/$output.part"
    return 1
  fi
  mv "inputs/$output.part" "inputs/$output"
}

model='https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/751bff37182d3f1213fa05d7196b954e230abad9'
fetch model.onnx "$model/onnx/model.onnx"
printf '%s\n' '759c3cd2b7fe7e93933ad23c4c9181b7396442a2ed746ec7c1d46192c469c46e  inputs/model.onnx' | sha256sum --check
fetch tokenizer.json "$model/tokenizer.json"
fetch simlex.parquet 'https://huggingface.co/datasets/Yuti/SimLex-999/resolve/e87197824261f272ad1e9c02e32db3144bbeb0ca/data/train-00000-of-00001.parquet'
fetch en_50k.txt 'https://raw.githubusercontent.com/hermitdave/FrequencyWords/072bbed282316a23651aa7068c7173aa7898cf80/content/2018/en/en_50k.txt'
fetch simlex-original.zip 'https://fh295.github.io/SimLex-999.zip'
dictionary='https://raw.githubusercontent.com/cmusphinx/cmudict/0f8072f814306c5ee4fbf992ed853601b12c01f9'
fetch cmudict.dict "$dictionary/cmudict.dict"
fetch cmudict.LICENSE "$dictionary/LICENSE"
sha256sum inputs/{model.onnx,tokenizer.json,simlex.parquet,en_50k.txt,simlex-original.zip,cmudict.dict,cmudict.LICENSE}
