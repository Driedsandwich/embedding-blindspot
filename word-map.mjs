const stage = document.getElementById('map-stage');
const canvas = document.getElementById('map-drawing');
const labels = document.getElementById('map-labels');

const wide = {
  target: [0.82, 0.53],
  route: [[0.34, 0.53], [0.34, 0.25], [0.53, 0.21], [0.52, 0.69], [0.28, 0.76], [0.19, 0.38], [0.59, 0.48]],
  opening: [[0.34, 0.21], [0.15, 0.49], [0.57, 0.53], [0.34, 0.81]],
  second: [[0.53, 0.17], [0.15, 0.19], [0.16, 0.46], [0.54, 0.50]],
  later: [[0.46, 0.40], [0.19, 0.20], [0.17, 0.65], [0.62, 0.68]],
};

const narrow = {
  target: [0.81, 0.43],
  route: [[0.34, 0.51], [0.35, 0.30], [0.57, 0.17], [0.58, 0.67], [0.27, 0.80], [0.16, 0.40], [0.67, 0.46]],
  opening: [[0.35, 0.18], [0.17, 0.35], [0.61, 0.68], [0.30, 0.80]],
  second: [[0.56, 0.13], [0.17, 0.16], [0.16, 0.63], [0.62, 0.71]],
  later: [[0.42, 0.37], [0.15, 0.20], [0.16, 0.65], [0.47, 0.87]],
};

function styles() {
  const css = getComputedStyle(stage);
  return {
    color: (name) => css.getPropertyValue('--' + name).trim(),
    number: (name) => Number.parseFloat(css.getPropertyValue('--' + name)),
  };
}

function line(ctx, color, weight, points) {
  ctx.beginPath();
  points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.strokeStyle = color;
  ctx.lineWidth = weight;
  ctx.stroke();
}

function circle(ctx, [x, y], radius, fill, stroke, weight) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = weight;
    ctx.stroke();
  }
}

function box(x, y, width, height) {
  return { left: x - width / 2, right: x + width / 2, top: y - height / 2, bottom: y + height / 2 };
}

function placeNear(node, [preferredX, preferredY], occupied, width, height, gap) {
  const nodeWidth = node.offsetWidth;
  const nodeHeight = node.offsetHeight;
  const clamp = (value, lower, upper) => Math.max(lower, Math.min(value, upper));
  const minX = gap + nodeWidth / 2;
  const maxX = width - minX;
  const minY = gap + nodeHeight / 2;
  const maxY = height - minY;
  const wantedX = clamp(preferredX, minX, maxX);
  const wantedY = clamp(preferredY, minY, maxY);
  const xs = [wantedX];
  const ys = [wantedY];

  // A clear position can begin at the edge of a label or stay on the preferred axis.
  for (const other of occupied) {
    xs.push(clamp(other.left - minX, minX, maxX), clamp(other.right + minX, minX, maxX));
    ys.push(clamp(other.top - minY, minY, maxY), clamp(other.bottom + minY, minY, maxY));
  }

  let best = [wantedX, wantedY];
  let closest = Infinity;
  for (const x of xs) {
    for (const y of ys) {
      const distance = (x - preferredX) ** 2 + (y - preferredY) ** 2;
      if (distance >= closest) continue;
      const bounds = box(x, y, nodeWidth, nodeHeight);
      const clear = occupied.every((other) => bounds.right + gap <= other.left
        || bounds.left - gap >= other.right || bounds.bottom + gap <= other.top
        || bounds.top - gap >= other.bottom);
      if (clear) {
        best = [x, y];
        closest = distance;
      }
    }
  }
  occupied.push(box(...best, nodeWidth, nodeHeight));
  return best;
}

function drawTerrain(ctx, width, height, { color, number }) {
  ctx.fillStyle = color('terrain-paper');
  ctx.fillRect(0, 0, width, height);

  function basin(cx, cy, rx, ry, phase) {
    const shade = ctx.createRadialGradient(cx, cy, 0, cx, cy, rx);
    shade.addColorStop(0, color('terrain-crest'));
    shade.addColorStop(1, color('terrain-paper'));
    ctx.fillStyle = shade;
    ctx.fillRect(cx - rx, 0, rx * 2, height);

    for (let ring = 0; ring < 15; ring++) {
      ctx.beginPath();
      const level = 0.126 + ring * 0.089;
      for (let i = 0; i <= 160; i++) {
        const theta = i / 160 * Math.PI * 2;
        const bend = 1
          + Math.sin(3 * theta + phase + ring * 0.06) * 0.115
          + Math.cos(5 * theta - phase - ring * 0.034) * 0.061
          + Math.sin(8 * theta - ring * 0.07) * 0.025;
        const x = cx + rx * (level * Math.cos(theta) * bend + ring * 0.004);
        const y = cy + ry * (level * Math.sin(theta) * bend - ring * 0.003);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = color(ring % 4 === 0 ? 'terrain-index' : 'terrain-line');
      ctx.lineWidth = number('map-contour');
      ctx.stroke();
    }
  }

  // The hatched strip and contour lines keep the two sides visually distinct.
  function divide() {
    ctx.beginPath();
    ctx.moveTo(width * 0.50, 0);
    ctx.bezierCurveTo(width * 0.47, height * 0.21, width * 0.62, height * 0.29, width * 0.61, height * 0.52);
    ctx.bezierCurveTo(width * 0.59, height * 0.75, width * 0.48, height * 0.89, width * 0.49, height);
    ctx.lineTo(width * 0.72, height);
    ctx.bezierCurveTo(width * 0.63, height * 0.80, width * 0.74, height * 0.58, width * 0.68, height * 0.38);
    ctx.bezierCurveTo(width * 0.65, height * 0.24, width * 0.71, height * 0.09, width * 0.76, 0);
    ctx.closePath();
  }

  // Paint the hills in separate regions so their contour lines never cross.
  const hills = [
    { clip: [0, 0.70], shape: [0.22, 0.55, 0.34, 0.67, 1.2] },
    { clip: [0.62, 1], shape: [0.90, 0.49, 0.26, 0.63, 2.6] },
  ];
  for (const { clip: [start, end], shape: [cx, cy, rx, ry, phase] } of hills) {
    ctx.save();
    ctx.beginPath();
    const left = start * width;
    ctx.rect(left, 0, (end - start) * width, height);
    ctx.clip();
    basin(width * cx, height * cy, width * rx, height * ry, phase);
    ctx.restore();
  }

  ctx.save();
  divide();
  ctx.clip();
  ctx.fillStyle = color('terrain-paper');
  ctx.fillRect(0, 0, width, height);
  for (let x = 0; x < width + height; x += 9) {
    line(ctx, color('terrain-hatch'), number('map-hatch'), [[x, 0], [x - height, height]]);
  }
  ctx.restore();

  divide();
  ctx.strokeStyle = color('terrain-index');
  ctx.lineWidth = number('map-contour');
  ctx.stroke();

  let random = 64317;
  function speck() {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    return random / 0x100000000;
  }
  ctx.fillStyle = color('terrain-grain');
  for (let i = 0; i < width * height / 36; i++) {
    ctx.fillRect(Math.floor(speck() * width), Math.floor(speck() * height), 1, 1);
  }
}

function drawTarget(ctx, [x, y], target, emphasized, { color, number }) {
  const width = target.offsetWidth;
  const height = target.offsetHeight;
  const stroke = number('map-outline');
  const pole = height * 0.42;
  ctx.beginPath();
  ctx.moveTo(x, y - height / 2);
  ctx.lineTo(x + width / 2, y);
  ctx.lineTo(x, y + height / 2);
  ctx.lineTo(x - width / 2, y);
  ctx.closePath();
  ctx.fillStyle = color(emphasized ? 'ink' : 'panel');
  ctx.fill();
  ctx.lineWidth = stroke;
  ctx.strokeStyle = color('ink');
  ctx.stroke();
  line(ctx, color('ink'), stroke, [[x, y - height / 2], [x, y - height / 2 - pole]]);

  ctx.beginPath();
  ctx.moveTo(x, y - height / 2 - pole);
  ctx.lineTo(x + width * 0.20, y - height / 2 - pole * 0.67);
  ctx.lineTo(x, y - height / 2 - pole * 0.33);
  ctx.closePath();
  ctx.fillStyle = color('ink');
  ctx.fill();
}

export class WordMapView {
  constructor() {
    this.background = document.createElement('canvas');
    this.observer = new ResizeObserver(() => this.layout());
    this.observer.observe(stage);
    document.fonts.ready.then(() => this.layout());
  }

  render({ path, pathWords, target, targetWord, choices, marked, moveButton }) {
    this.path = path;
    this.reached = path.at(-1) === target;
    this.choiceNodes = choices.filter(({ id }) => id !== target)
      .map((choice) => moveButton(choice, 'map-item node', 'nearby'));
    this.targetNode = choices.some(({ id }) => id === target)
      ? moveButton({ id: target, word: targetWord, goalScore: 1 }, 'map-item target-label', 'target')
      : document.createElement('span');
    this.targetNode.classList.add('map-item', 'target-label');
    this.targetNode.classList.toggle('reached', this.reached);
    const targetText = document.createElement('span');
    targetText.textContent = targetWord;
    this.targetNode.replaceChildren(targetText);
    if (this.targetNode.tagName !== 'BUTTON') this.targetNode.setAttribute('aria-hidden', 'true');

    this.currentNode = document.createElement('span');
    this.currentNode.className = 'map-item node current-label';
    this.currentNode.textContent = pathWords.at(-1);
    this.currentNode.setAttribute('aria-hidden', 'true');
    this.visitedNode = document.createElement('span');
    this.visitedNode.className = 'map-item node visited-label';
    this.visitedNode.textContent = pathWords[0];
    this.visitedNode.setAttribute('aria-hidden', 'true');
    this.visitedNode.hidden = path.length !== 2;
    this.currentNode.hidden = this.reached;
    this.marked = marked === target;
    this.targetNode.classList.toggle('is-hovered', this.marked);
    if (this.targetNode.tagName === 'BUTTON') {
      const hover = (on) => {
        this.targetNode.classList.toggle('is-hovered', on || this.marked);
        this.draw();
      };
      this.targetNode.addEventListener('pointerenter', () => hover(true));
      this.targetNode.addEventListener('pointerleave', () => hover(false));
    }
    const ordered = choices[0]?.id === target
      ? [this.targetNode, ...this.choiceNodes]
      : [...this.choiceNodes, this.targetNode];
    labels.replaceChildren(...ordered, this.currentNode, this.visitedNode);
    this.layout();
  }

  layout() {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (!width || !height || !this.path) return;
    const layout = width < 500 ? narrow : wide;
    const toPixels = ([x, y]) => [x * width, y * height];
    const position = (node, [x, y]) => {
      node.style.setProperty('--x', x / width * 100 + '%');
      node.style.setProperty('--y', y / height * 100 + '%');
    };
    const step = this.path.length - 1;
    const here = layout.route[step];
    const slots = step === 0 ? layout.opening : step === 1 ? layout.second : layout.later;
    this.targetPoint = toPixels(layout.target);
    position(this.targetNode, this.targetPoint);
    this.routePoints = this.path.map((_, index) => index === step && this.reached
      ? this.targetPoint : toPixels(layout.route[index]));

    position(this.currentNode, toPixels(here));
    position(this.visitedNode, toPixels(layout.route[0]));
    this.currentNode.classList.toggle('left', here[0] > 0.48);

    const stageRect = stage.getBoundingClientRect();
    const occupied = [this.targetNode, this.currentNode, this.visitedNode]
      .filter((node) => !node.hidden)
      .map((node) => {
        const { left, right, top, bottom } = node.getBoundingClientRect();
        return { left: left - stageRect.left, right: right - stageRect.left,
          top: top - stageRect.top, bottom: bottom - stageRect.top };
      });
    const css = styles();
    const marker = css.number('map-dot') * 2;
    occupied.push(...this.routePoints.map(([x, y]) => box(x, y, marker, marker)));
    this.choicePoints = this.choiceNodes.map((node, index) => {
      const point = placeNear(node, toPixels(slots[index]), occupied, width, height, css.number('map-label-gap'));
      position(node, point);
      return point;
    });
    this.width = width;
    this.height = height;

    const scale = window.devicePixelRatio || 1;
    const pixelsWide = Math.round(width * scale);
    const pixelsHigh = Math.round(height * scale);
    if (this.background.width !== pixelsWide || this.background.height !== pixelsHigh || !this.painted) {
      this.background.width = canvas.width = pixelsWide;
      this.background.height = canvas.height = pixelsHigh;
      const ctx = this.background.getContext('2d');
      ctx.setTransform(pixelsWide / width, 0, 0, pixelsHigh / height, 0, 0);
      drawTerrain(ctx, width, height, css);
      this.painted = true;
    }

    this.draw();
  }

  draw() {
    if (!this.painted) return;
    const ctx = canvas.getContext('2d');
    const css = styles();
    const { color, number } = css;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.background, 0, 0);
    ctx.setTransform(canvas.width / this.width, 0, 0, canvas.height / this.height, 0, 0);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const here = this.routePoints.at(-1);
    for (const point of this.choicePoints) line(ctx, color('edge'), number('map-line'), [here, point]);
    if (this.targetNode.tagName === 'BUTTON') {
      line(ctx, color('edge'), number('map-line'), [here, this.targetPoint]);
    }
    if (this.routePoints.length > 1) {
      line(ctx, color('trail'), number('map-trail'), this.routePoints);
    }
    for (const point of this.routePoints.slice(0, -1)) {
      circle(ctx, point, number('map-old-dot'), color('panel'), color('ink'), number('map-outline'));
    }
    if (!this.reached) circle(ctx, here, number('map-dot'), color('ink'));
    drawTarget(ctx, this.targetPoint, this.targetNode,
      this.reached || this.targetNode.classList.contains('is-hovered'), css);
  }
}
