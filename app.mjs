import { loadStudy } from './core.mjs';
import { WordMapView } from './word-map.mjs';

const $ = (id) => document.getElementById(id);
const pluralMoves = (number) => `${number} move${number === 1 ? '' : 's'}`;
const cosine = (score) => score.toFixed(3);

function element(tag, content, className) {
  const node = document.createElement(tag);
  if (content !== undefined) node.textContent = content;
  if (className) node.className = className;
  return node;
}

function buildStudy(study) {
  const signals = [
    ['MiniLM Spearman ρ', study.withAI.toFixed(4)],
    ['Character n-gram Spearman ρ', study.withoutAI.toFixed(5)],
    ['SimLex-999 pairs', String(study.pairs)],
  ];
  for (const [label, value] of signals) {
    const row = element('div');
    row.append(element('dt', label), element('dd', value));
    $('study-scores').append(row);
  }
  for (const pair of study.blindspots) {
    const row = element('tr');
    const values = [pair.rank, `${pair.word1} ↔ ${pair.word2}`, pair.human.toFixed(2),
      cosine(pair.ai), cosine(pair.ngram), `${(pair.gap * 100).toFixed(1)} pp`];
    row.append(...values.map((value) => element('td', value)));
    $('blindspot-rows').append(row);
  }
}

function bindGame(map, study) {
  const view = new WordMapView();
  const openingBoard = study.challenges.find((board) => board.start === 'compare' && board.goal === 'analyze');
  const completed = new Set();
  const state = { board: openingBoard, path: [], hint: null, hintText: '' };
  const current = () => state.path.at(-1);
  const goal = () => map.ids.get(state.board.goal);
  const used = () => state.path.length - 1;
  const won = () => current() === goal();
  const spent = () => used() >= state.board.shortest && !won();
  const ended = () => won() || spent();
  const announce = (message) => { $('game-status').textContent = message; };
  const challenge = $('challenge');

  function setExpanded(expanded) {
    $('more-button').setAttribute('aria-expanded', String(expanded));
    $('other-neighbors').hidden = !expanded;
  }

  function setAvailability(id, available) {
    $(id).setAttribute('aria-disabled', String(!available));
  }

  function updateChallenges() {
    $('progress').textContent = `${completed.size} of ${study.challenges.length} solved`;
    for (const option of challenge.options) {
      const board = study.challenges.find(({ id }) => id === Number(option.value));
      option.text = `${board.start} → ${board.goal}${completed.has(board.id) ? ' ✓' : ''}`;
    }
  }

  function nearby() {
    return Array.from(map.adjacent(current()), (id) => ({
      id,
      word: map.words[id],
      goalScore: map.similarity(goal(), id),
    }));
  }

  function targetOrder(first, second) {
    return second.goalScore - first.goalScore;
  }

  function moveButton(choice, className, kind) {
    const button = element('button', choice.word, className);
    button.type = 'button';
    button.dataset.word = choice.word;
    button.dataset.kind = kind;
    button.title = `Cosine similarity to ${state.board.goal}: ${cosine(choice.goalScore)}`;
    button.classList.toggle('hinted', choice.id === state.hint);
    button.addEventListener('click', (event) => move(choice.id, event.detail === 0));
    return button;
  }

  function renderMap() {
    const candidates = ended() ? [] : nearby();
    const byTarget = [...candidates].sort(targetOrder);
    const highlighted = candidates.find(({ id }) => id === state.hint) ?? byTarget[0];
    const first = candidates.find(({ id }) => id === goal()) ?? highlighted;
    const onMap = first ? [first, ...candidates.filter((choice) => choice !== first)].slice(0, 4) : [];
    const rest = candidates.filter((choice) => !onMap.includes(choice));
    if ($('sort').value === 'goal') rest.sort(targetOrder);
    $('other-choices').replaceChildren(...rest.map((choice) => moveButton(choice, 'control', 'extra')));
    $('more-button').hidden = rest.length === 0;
    if (!rest.length) setExpanded(false);
    $('more-label').textContent = `${rest.length} more words`;
    $('neighbor-count').textContent = ended() ? 'Route taken' : `${candidates.length} nearby words`;

    view.render({
      path: state.path,
      pathWords: state.path.map((id) => map.words[id]),
      target: goal(),
      targetWord: state.board.goal,
      choices: onMap,
      marked: state.hint,
      moveButton,
    });

    return first;
  }

  function setScore(id, word) {
    const node = $(id);
    node.textContent = word;
    node.classList.toggle('long-word', word.length > 8);
    node.classList.toggle('extra-long-word', word.length > 11);
  }

  function renderProximity() {
    const value = Math.max(-1, Math.min(1, map.similarity(current(), goal())));
    const percentage = value === 1 ? '100' : (value * 100).toFixed(1).replace('-', '−');
    $('proximity-value').replaceChildren(document.createTextNode(percentage), element('span', '%', 'percent-sign'));
    const meter = $('proximity-meter');
    meter.style.setProperty('--meter-start', `${50 + Math.min(0, value) * 50}%`);
    meter.style.setProperty('--meter-fill', `${Math.abs(value) * 50}%`);
    $('proximity-description').replaceChildren(
      'MiniLM cosine similarity between ',
      element('strong', map.words[current()]),
      ' and ',
      element('strong', state.board.goal),
      ', shown as a percentage.',
    );
    return percentage + '%';
  }

  function renderRoute() {
    const route = $('route-words');
    $('route-heading').textContent = won() ? 'Target reached' : spent() ? 'Move limit reached' : `After you reach ${state.board.goal}`;
    $('route-intro').textContent = won()
      ? `You found a shortest route in ${pluralMoves(used())}.`
      : spent()
        ? 'Undo your last move or restart the challenge.'
        : 'See your route and how the starting pair scored with people and MiniLM.';
    $('blindspot-note').hidden = ended();
    $('pair-metrics').hidden = !ended();
    $('human-score').textContent = `${state.board.human.toFixed(2)} / 10`;
    $('pair-score').textContent = cosine(state.board.ai);
    route.hidden = !ended();
    route.replaceChildren(...state.path.map((id) => element('li', map.words[id])));
    $('hint-message').hidden = !state.hintText;
    $('hint-message').textContent = state.hintText;
  }

  function render() {
    setScore('current-word', map.words[current()]);
    setScore('goal-word', state.board.goal);
    $('move-count').replaceChildren(document.createTextNode(String(used())), element('span', ` / ${state.board.shortest}`));
    $('move-count').setAttribute('aria-label', `${used()} of ${pluralMoves(state.board.shortest)}`);
    $('move-rule').textContent = `${pluralMoves(state.board.shortest)} allowed. If you run out, undo or restart.`;
    setAvailability('undo', used() > 0);
    setAvailability('restart', used() > 0);
    setAvailability('hint', !ended());

    const first = renderMap();
    if (!used()) {
      $('instruction').replaceChildren('Select ', element('strong', first.word), ` to start, then find a route to ${state.board.goal}.`);
    } else {
      $('instruction').textContent = won()
        ? 'You reached the target. Play again or try another challenge.'
        : spent()
          ? 'Your route is paused at the move limit.'
          : 'Choose a nearby word and reach the target within the move limit.';
    }

    const proximity = renderProximity();
    renderRoute();
    return proximity;
  }

  function select(board, say = true) {
    state.board = board;
    state.path = [map.ids.get(board.start)];
    state.hint = null;
    state.hintText = '';
    challenge.value = board.id;
    setExpanded(false);
    $('sort').value = 'current';
    $('solution').hidden = true;
    $('reveal').setAttribute('aria-expanded', 'false');
    $('reveal').textContent = 'Reveal shortest route';
    const proximity = render();
    if (say) announce(`Challenge restarted at ${board.start}. Target ${board.goal}. ${pluralMoves(board.shortest)} allowed. Proximity ${proximity}.`);
  }

  function move(id, byKeyboard) {
    if (ended() || !map.adjacent(current()).includes(id)) return;
    state.path.push(id);
    state.hint = null;
    state.hintText = '';
    if (won()) {
      completed.add(state.board.id);
      updateChallenges();
    }
    const proximity = render();
    if (won()) {
      announce(`Target ${state.board.goal} reached in ${pluralMoves(used())}. Your route is ready to review.`);
      if (byKeyboard) $('route-heading').focus();
    } else if (spent()) {
      announce(`Move limit reached at ${map.words[current()]}. Undo or restart to try again.`);
      if (byKeyboard) $('undo').focus();
    } else {
      announce(`Moved to ${map.words[current()]}. ${used()} of ${pluralMoves(state.board.shortest)} used. Target proximity ${proximity}.`);
      if (byKeyboard) $('map-labels').querySelector('button').focus({ preventScroll: true });
    }
  }

  $('more-button').addEventListener('click', () => setExpanded($('other-neighbors').hidden));
  $('sort').addEventListener('change', renderMap);
  $('undo').addEventListener('click', () => {
    if (!used()) return;
    state.path.pop();
    state.hint = null;
    state.hintText = '';
    const proximity = render();
    announce(`Returned to ${map.words[current()]}. ${used()} of ${pluralMoves(state.board.shortest)} used. Target proximity ${proximity}.`);
  });
  $('restart').addEventListener('click', () => {
    if (used()) select(state.board);
  });
  $('hint').addEventListener('click', (event) => {
    if (ended()) return;
    const path = map.shortestPath(current(), goal());
    state.hint = path?.[1] ?? null;
    const remaining = state.board.shortest - used();
    state.hintText = !path
      ? 'There is no route from here. Undo a move or restart.'
      : path.length - 1 > remaining
        ? `The shortest route from here takes ${pluralMoves(path.length - 1)}. Undo or restart to stay within the limit.`
        : `Try ${map.words[state.hint]}. The shortest route from here takes ${pluralMoves(path.length - 1)}.`;
    render();
    announce(state.hintText);
    if (event.detail === 0 && path && path.length - 1 <= remaining) $('map-labels').querySelector('button.hinted')?.focus();
  });

  $('rules-button').addEventListener('click', () => $('rules').showModal());
  $('reveal').addEventListener('click', () => {
    const opening = $('solution').hidden;
    const path = map.shortestPath(map.ids.get(state.board.start), goal());
    $('solution').textContent = `${pluralMoves(path.length - 1)} · ${path.map((id) => map.words[id]).join(' → ')}`;
    $('solution').hidden = !opening;
    $('reveal').setAttribute('aria-expanded', String(opening));
    $('reveal').textContent = opening ? 'Hide shortest route' : 'Reveal shortest route';
  });

  for (const board of study.challenges) {
    const option = element('option');
    option.value = board.id;
    challenge.append(option);
  }
  challenge.addEventListener('change', () => {
    const next = study.challenges.find(({ id }) => id === Number(challenge.value));
    select(next, false);
    announce(`New challenge. Start at ${next.start}, reach ${next.goal} in ${pluralMoves(next.shortest)}.`);
  });
  updateChallenges();
  select(state.board, false);
}

try {
  const { map, study } = await loadStudy();
  $('play').hidden = false;
  bindGame(map, study);
  buildStudy(study);
  function navigate() {
    const showingStudy = location.hash === '#study';
    $('study').hidden = !showingStudy;
    if (showingStudy) $('study-heading').focus();
    if (location.hash === '#play') $('map-labels').querySelector('button')?.focus({ preventScroll: true });
  }
  window.addEventListener('hashchange', navigate);
  navigate();
  $('load-status').hidden = true;
  $('load-status').dataset.ready = 'true';
} catch (error) {
  $('play').hidden = true;
  $('load-status').textContent = `Word map unavailable. ${error.message}`;
  $('load-status').dataset.ready = 'error';
  console.error(error);
}
