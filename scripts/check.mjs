import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { WordMap } from '../core.mjs';

const read = (name) => readFile(new URL('../' + name, import.meta.url));
const json = async (name) => JSON.parse(await read(name));
const binary = async (name) => {
  const buffer = await read('data/' + name);
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
};
const [metadata, embeddings, neighbors, study, pairsFile] = await Promise.all([
  json('data/map.json'), binary('embeddings.f32'), binary('neighbors.u16'),
  json('data/study.json'), read('evidence/scored-pairs.csv'),
]);
const map = new WordMap(metadata, new Float32Array(embeddings), new Uint16Array(neighbors));
assert.equal(map.words.length, 5000);
assert.equal(map.dimension, 384);
assert.equal(map.degree, 16);

for (let word = 0; word < map.words.length; word++) {
  let norm = 0;
  for (let axis = 0; axis < map.dimension; axis++) norm += map.embeddings[word * map.dimension + axis] ** 2;
  assert(Math.abs(norm - 1) < 0.000002);
  const neighborIds = map.adjacent(word);
  assert.equal(new Set(neighborIds).size, map.degree);
  assert(neighborIds.every((id) => id < map.words.length && id !== word));
}

assert.equal(study.challenges.length, 30);
const pathNodes = new Set();
for (const board of study.challenges) {
  const ids = board.route.map((word) => map.ids.get(word));
  assert.equal(board.route[0], board.start);
  assert.equal(board.route.at(-1), board.goal);
  assert.equal(ids.length - 1, board.shortest);
  assert.deepEqual(map.shortestPath(ids[0], ids.at(-1)), ids);
  for (let i = 0; i < ids.length - 1; i++) {
    assert(map.adjacent(ids[i]).includes(ids[i + 1]));
    pathNodes.add(ids[i]);
  }
}
for (const source of pathNodes) {
  const scores = map.words.map((_, id) => id === source ? -Infinity : map.similarity(source, id));
  const sortedScores = [...scores].sort((a, b) => b - a);
  for (const [rank, id] of map.adjacent(source).entries()) {
    assert(Math.abs(scores[id] - sortedScores[rank]) < 0.000002);
  }
}

function gramCounts(word) {
  const counts = new Map();
  const padded = '^' + word.toLowerCase() + '$';
  for (const width of [2, 3]) {
    for (let i = 0; i + width <= padded.length; i++) {
      const gram = padded.slice(i, i + width);
      counts.set(gram, (counts.get(gram) ?? 0) + 1);
    }
  }
  return counts;
}

function characterCosine(word1, word2) {
  const first = gramCounts(word1);
  const second = gramCounts(word2);
  const dot = [...first].reduce((sum, [gram, value]) => sum + value * (second.get(gram) ?? 0), 0);
  const squaredNorm = (counts) => [...counts.values()].reduce((sum, value) => sum + value ** 2, 0);
  return dot / Math.sqrt(squaredNorm(first) * squaredNorm(second));
}

const [, ...lines] = pairsFile.toString().trim().split(/\r?\n/);
const pairs = lines.map((line) => {
  const [word1, word2, human, ai, ngram, humanPercentile, aiPercentile, gap] = line.split(',');
  const actualCosine = map.similarity(map.ids.get(word1), map.ids.get(word2));
  assert(Math.abs(actualCosine - Number(ai)) < 1e-12);
  assert(Math.abs(characterCosine(word1, word2) - Number(ngram)) < 1e-12);
  return { word1, word2, human: Number(human), ai: Number(ai), ngram: Number(ngram),
    humanPercentile: Number(humanPercentile), aiPercentile: Number(aiPercentile), gap: Number(gap) };
});
assert.equal(pairs.length, 999);

function ranks(key) {
  const sorted = pairs.map((row) => row[key]).sort((a, b) => a - b);
  const rank = new Map();
  for (let start = 0; start < sorted.length;) {
    let end = start + 1;
    while (sorted[end] === sorted[start]) end++;
    rank.set(sorted[start], (start + 1 + end) / 2);
    start = end;
  }
  return pairs.map((row) => rank.get(row[key]));
}

function rankCorrelation(first, second) {
  const mean = (first.length + 1) / 2;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < first.length; i++) {
    const a = first[i] - mean;
    const b = second[i] - mean;
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }
  return dot / Math.sqrt(normA * normB);
}

const humanRanks = ranks('human');
const aiRanks = ranks('ai');
const withAI = rankCorrelation(humanRanks, aiRanks);
const withoutAI = rankCorrelation(humanRanks, ranks('ngram'));
assert(Math.abs(withAI - study.withAI) < 1e-12);
assert(Math.abs(withoutAI - study.withoutAI) < 1e-12);
for (const [i, row] of pairs.entries()) {
  assert.equal(row.humanPercentile, (humanRanks[i] - 1) / (pairs.length - 1));
  assert.equal(row.aiPercentile, (aiRanks[i] - 1) / (pairs.length - 1));
  assert.equal(row.gap, (humanRanks[i] - aiRanks[i]) / (pairs.length - 1));
}
const lexical = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const ranked = pairs.filter((row) => row.human >= 7 && row.gap > 0)
  .sort((a, b) => b.gap - a.gap || lexical(a.word1, b.word1) || lexical(a.word2, b.word2));
assert.deepEqual(study.blindspots, ranked.slice(0, 20).map((row, i) => ({ ...row, rank: i + 1 })));
const verifiedBoards = [];
for (const row of ranked) {
  for (const [source, target] of [[row.word1, row.word2], [row.word2, row.word1]]) {
    const path = map.shortestPath(map.ids.get(source), map.ids.get(target));
    if (path && path.length >= 4 && path.length <= 9) {
      verifiedBoards.push({ source, target, rank: ranked.indexOf(row) + 1 });
      break;
    }
  }
  if (verifiedBoards.length === 30) break;
}
assert.deepEqual(verifiedBoards, study.challenges.map(
  ({ start, goal, pairRank }) => ({ source: start, target: goal, rank: pairRank })));

console.log(JSON.stringify({
  normalizedVectors: map.words.length,
  directedEdgesChecked: map.neighbors.length,
  neighborRankRowsRecomputed: pathNodes.size,
  scoredPairsVerified: pairs.length,
  recomputedSpearman: { withAI, withoutAI },
  rankedBlindspotsVerified: study.blindspots.length,
  shortestRoutesVerified: study.challenges.length,
  shortestMoveRange: [Math.min(...study.challenges.map((b) => b.shortest)),
    Math.max(...study.challenges.map((b) => b.shortest))],
}, null, 2));
