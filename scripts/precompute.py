"""Create the static word map, SimLex benchmark and challenge pack."""
from collections import Counter, deque
from hashlib import file_digest
from pathlib import Path
import csv
import json
import math
import os
import re
from time import perf_counter
from zipfile import ZipFile

os.environ.setdefault("OPENBLAS_NUM_THREADS", "2")

import numpy as np
import onnxruntime as ort
import pyarrow.parquet as pq
from tokenizers import Tokenizer

ROOT = Path(__file__).resolve().parents[1]
INPUTS = ROOT / "inputs"
PUBLIC = ROOT / "data"
EVIDENCE = ROOT / "evidence"
MODEL_ID = "Xenova/all-MiniLM-L6-v2"
MODEL_REVISION = "751bff37182d3f1213fa05d7196b954e230abad9"
MODEL_SHA256 = "759c3cd2b7fe7e93933ad23c4c9181b7396442a2ed746ec7c1d46192c469c46e"
VOCABULARY_SIZE = 5000
NEIGHBORS = 16
HUMAN_MINIMUM = 7
MIN_IMPROVEMENT = 0.15


def save_json(path, value):
    path.write_text(json.dumps(value, indent=2, allow_nan=False) + "\n", encoding="utf-8")


def sha256(path):
    with path.open("rb") as file:
        return file_digest(file, "sha256").hexdigest()


def vocabulary(pairs):
    # Reserve coverage for every benchmark term, then fill in frequency order.
    words = dict.fromkeys(word for a, b, _ in pairs for word in (a, b))
    # Filter out fragments from subtitle tokenization using dictionary headwords.
    with (INPUTS / "cmudict.dict").open(encoding="utf-8") as dictionary:
        headwords = {line.split(maxsplit=1)[0].split("(")[0] for line in dictionary if line.strip()}
    for line in (INPUTS / "en_50k.txt").read_text(encoding="utf-8").splitlines():
        word = line.rsplit(maxsplit=1)[0]
        if re.fullmatch(r"[a-z]{2,18}", word) and word in headwords:
            words.setdefault(word, None)
        if len(words) == VOCABULARY_SIZE:
            break
    if len(words) != VOCABULARY_SIZE:
        raise ValueError("The frequency list did not fill the vocabulary")
    return sorted(words)


def embed(words, model_path):
    tokenizer = Tokenizer.from_file(str(INPUTS / "tokenizer.json"))
    tokenizer.enable_padding()
    options = ort.SessionOptions()
    options.intra_op_num_threads = 3
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(str(model_path), options, providers=["CPUExecutionProvider"])
    vectors = []
    batch_size = 128
    for start in range(0, len(words), batch_size):
        batch = tokenizer.encode_batch(words[start:start + batch_size])
        inputs = {
            "input_ids": np.array([row.ids for row in batch], dtype=np.int64),
            "attention_mask": np.array([row.attention_mask for row in batch], dtype=np.int64),
            "token_type_ids": np.array([row.type_ids for row in batch], dtype=np.int64),
        }
        hidden, = session.run(["last_hidden_state"], inputs)
        mask = inputs["attention_mask"].astype(np.float32)[..., None]
        means = (hidden * mask).sum(axis=1) / mask.sum(axis=1)
        vectors.append(means / np.linalg.norm(means, axis=1, keepdims=True))
    matrix = np.concatenate(vectors)
    if matrix.shape != (VOCABULARY_SIZE, 384) or not np.isfinite(matrix).all():
        raise ValueError("Unexpected output from the ONNX model")
    return matrix


def ranked(values):
    order = sorted(range(len(values)), key=values.__getitem__)
    ranks = np.empty(len(values), dtype=np.float64)
    left = 0
    while left < len(order):
        right = left + 1
        while right < len(order) and values[order[right]] == values[order[left]]:
            right += 1
        for index in order[left:right]:
            ranks[index] = (left + 1 + right) / 2
        left = right
    return ranks


def ngrams(word):
    padded = "^" + word.lower() + "$"
    return Counter(padded[i:i + n] for n in (2, 3) for i in range(len(padded) - n + 1))


def string_cosine(a, b):
    numerator = sum(count * b[gram] for gram, count in a.items())
    return numerator / math.sqrt(sum(x*x for x in a.values()) * sum(x*x for x in b.values()))


def shortest_path(graph, source, target):
    parents = {source: None}
    queue = deque([source])
    while queue:
        node = queue.popleft()
        if node == target:
            path = [node]
            while parents[node] is not None:
                node = parents[node]
                path.append(node)
            return path[::-1]
        for neighbor in map(int, graph[node]):
            if neighbor not in parents:
                parents[neighbor] = node
                queue.append(neighbor)
    return None


def build_challenges(candidates, graph, index, words):
    boards = []
    for row in candidates:
        start, goal = row["word1"], row["word2"]
        for source, target in [(start, goal), (goal, start)]:
            path = shortest_path(graph, index[source], index[target])
            if path and 3 <= len(path) - 1 <= 8:
                boards.append({
                    "id": len(boards) + 1,
                    "pairRank": row["rank"],
                    "start": source,
                    "goal": target,
                    "human": row["human"],
                    "ai": row["ai"],
                    "ngram": row["ngram"],
                    "shortest": len(path) - 1,
                    "route": [words[node] for node in path],
                })
                break
        if len(boards) == 30:
            return boards
    raise ValueError(f"Only {len(boards)} eligible challenges")


def main():
    started = perf_counter()
    PUBLIC.mkdir(parents=True, exist_ok=True)
    EVIDENCE.mkdir(parents=True, exist_ok=True)
    model = INPUTS / "model.onnx"
    digest = sha256(model)
    if digest != MODEL_SHA256:
        raise ValueError(f"Unexpected ONNX SHA-256 {digest}")
    print(f"Using {MODEL_ID}@{MODEL_REVISION} ({model.stat().st_size} bytes, SHA-256 {digest})", flush=True)

    table = pq.read_table(INPUTS / "simlex.parquet", columns=["word1", "word2", "similarity"])
    # The underlying ratings are published to two decimal places.
    pairs = [(r["word1"], r["word2"], round(r["similarity"], 2)) for r in table.to_pylist()]
    if len(pairs) != 999 or len({(a, b) for a, b, _ in pairs}) != 999:
        raise ValueError("Expected 999 distinct SimLex-999 rows")
    with ZipFile(INPUTS / "simlex-original.zip") as original:
        source = original.read("SimLex-999/SimLex-999.txt").decode("utf-8")
    original_pairs = [
        (row["word1"], row["word2"], float(row["SimLex999"]))
        for row in csv.DictReader(source.splitlines(), delimiter="\t")
    ]
    if pairs != original_pairs:
        raise ValueError("The licensed SimLex mirror differs from the authors' release")
    print(f"Verified all {len(pairs)} ratings against the original SimLex release", flush=True)
    words = vocabulary(pairs)
    index = {word: i for i, word in enumerate(words)}
    vectors = embed(words, model)
    elapsed = perf_counter() - started
    print(f"Embedded {len(words)} words in {elapsed:.3f} s ({vectors.shape[1]} dimensions)", flush=True)

    graph = np.empty((len(words), NEIGHBORS), dtype=np.uint16)
    for start in range(0, len(words), 256):
        end = min(start + 256, len(words))
        similarities = vectors[start:end] @ vectors.T
        similarities[np.arange(end - start), np.arange(start, end)] = -np.inf
        graph[start:end] = np.argsort(-similarities, axis=1, kind="stable")[:, :NEIGHBORS]

    characters = {word: ngrams(word) for word in {w for a, b, _ in pairs for w in (a, b)}}
    rows = [
        {"word1": a, "word2": b, "human": score,
         "ai": float(vectors[index[a]].astype(np.float64) @ vectors[index[b]]),
         "ngram": string_cosine(characters[a], characters[b])}
        for a, b, score in pairs
    ]
    human, ai, baseline = (ranked([row[key] for row in rows]) for key in ("human", "ai", "ngram"))
    with_ai = float(np.corrcoef(human, ai)[0, 1])
    without_ai = float(np.corrcoef(human, baseline)[0, 1])
    for i, row in enumerate(rows):
        row["humanPercentile"] = float((human[i] - 1) / (len(rows) - 1))
        row["aiPercentile"] = float((ai[i] - 1) / (len(rows) - 1))
        row["gap"] = float((human[i] - ai[i]) / (len(rows) - 1))

    candidates = sorted(
        (row for row in rows if row["human"] >= HUMAN_MINIMUM and row["gap"] > 0),
        key=lambda row: (-row["gap"], row["word1"], row["word2"]),
    )
    for rank, row in enumerate(candidates, start=1):
        row["rank"] = rank
    if len(candidates) < 20:
        raise ValueError("Fewer than 20 SimLex pairs meet the blind spot rule")
    boards = build_challenges(candidates, graph, index, words)

    kill_test = {
        "passed": with_ai - without_ai >= MIN_IMPROVEMENT,
        "metric": "Spearman rho against SimLex-999 human similarity",
        "with_ai": with_ai,
        "without_ai": without_ai,
        "detail": (
            f"All {len(rows)} pairs, average ranks for ties. AI uses cosine on mean-pooled "
            f"MiniLM embeddings. Baseline uses cosine on boundary-padded character 2/3-gram "
            f"counts. Pass rule is AI rho minus baseline rho >= {MIN_IMPROVEMENT:.2f}. "
            f"Observed difference {with_ai - without_ai:.6f}."
        ),
    }
    report = {
        "model": {"id": MODEL_ID, "revision": MODEL_REVISION, "bytes": model.stat().st_size,
                  "sha256": digest, "provider": "CPUExecutionProvider"},
        "words": len(words),
        "dimensions": int(vectors.shape[1]),
        "neighbors": NEIGHBORS,
        "pairs": len(rows),
        "eligiblePairs": len(candidates),
        "blindspots": 20,
        "challenges": len(boards),
        "shortestMoves": [board["shortest"] for board in boards],
        "killTest": kill_test,
        "embeddingSecondsIncludingLoad": elapsed,
    }

    vectors.astype("<f4", copy=False).tofile(PUBLIC / "embeddings.f32")
    graph.astype("<u2", copy=False).tofile(PUBLIC / "neighbors.u16")
    save_json(PUBLIC / "map.json", {
        "model": MODEL_ID, "dimensions": report["dimensions"], "neighbors": NEIGHBORS, "words": words,
    })
    save_json(PUBLIC / "study.json", {
        "model": MODEL_ID, "pairs": len(rows), "withAI": with_ai, "withoutAI": without_ai,
        "challenges": boards, "blindspots": candidates[:20],
    })
    write_csv("scored-pairs.csv", rows, list(candidates[0]))
    write_csv("blindspots.csv", candidates[:20], list(candidates[0]))
    write_csv("challenges.csv", [
        {**board, "route": " → ".join(board["route"])} for board in boards
    ], list(boards[0]))
    report["totalSeconds"] = perf_counter() - started
    save_json(EVIDENCE / "build.json", report)
    print(json.dumps(report, indent=2), flush=True)


def write_csv(name, rows, columns):
    with (EVIDENCE / name).open("w", encoding="utf-8", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=columns)
        writer.writeheader()
        writer.writerows(rows)


if __name__ == "__main__":
    main()
