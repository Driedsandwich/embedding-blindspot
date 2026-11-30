export class WordMap {
  constructor(metadata, embeddings, neighbors) {
    this.words = metadata.words;
    this.dimension = metadata.dimensions;
    this.degree = metadata.neighbors;
    this.ids = new Map(this.words.map((word, id) => [word, id]));
    this.embeddings = embeddings;
    this.neighbors = neighbors;
    if (this.ids.size !== this.words.length
      || embeddings.length !== this.words.length * this.dimension
      || neighbors.length !== this.words.length * this.degree) {
      throw new Error('The word map has mismatched assets.');
    }
  }

  adjacent(id) {
    const start = id * this.degree;
    return this.neighbors.subarray(start, start + this.degree);
  }

  similarity(first, second) {
    if (first === second) return 1;
    let dot = 0;
    const a = first * this.dimension;
    const b = second * this.dimension;
    for (let i = 0; i < this.dimension; i++) {
      dot += this.embeddings[a + i] * this.embeddings[b + i];
    }
    return dot;
  }

  shortestPath(start, goal) {
    const parent = new Int32Array(this.words.length).fill(-1);
    const queue = new Uint16Array(this.words.length);
    let head = 0;
    let tail = 0;
    parent[start] = start;
    queue[tail++] = start;

    while (head < tail && parent[goal] < 0) {
      for (const next of this.adjacent(queue[head])) {
        if (parent[next] >= 0) continue;
        parent[next] = queue[head];
        queue[tail++] = next;
      }
      head++;
    }
    if (parent[goal] < 0) return null;

    const path = [goal];
    while (path.at(-1) !== start) path.push(parent[path.at(-1)]);
    return path.reverse();
  }
}

export async function loadStudy() {
  async function load(file, format) {
    const response = await fetch(new URL('./data/' + file, import.meta.url));
    if (!response.ok) throw new Error(`Failed to load ${file} (HTTP ${response.status}).`);
    return response[format]();
  }
  const [metadata, embeddings, neighbors, study] = await Promise.all([
    load('map.json', 'json'),
    load('embeddings.f32', 'arrayBuffer'),
    load('neighbors.u16', 'arrayBuffer'),
    load('study.json', 'json'),
  ]);
  return {
    map: new WordMap(metadata, new Float32Array(embeddings), new Uint16Array(neighbors)),
    study,
  };
}
