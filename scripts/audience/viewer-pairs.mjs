import { motionLabels } from './motion-labels.mjs';

// Only show exported combinations. A sparse selection need not form a
// rectangle. Keep the gesture when the new step offers it.
export function pairPicker(container, rows) {
  const controls = [];
  function field(key, labels) {
    const label = document.createElement('label');
    const text = document.createElement('span');
    const input = document.createElement('select');
    input.id = key;
    label.htmlFor = key;
    label.append(text, input);
    container.append(label);
    controls.push({ text, labels, input });
    return input;
  }
  container.replaceChildren();
  container.classList.add('pair-grid');
  const step = field('footwork', ['스텝', 'Step']);
  const upper = field('upper', ['상체', 'Upper body']);
  let language = 0;
  function fill(input, keys) {
    const previous = input.value;
    input.replaceChildren(...Array.from(new Set(keys), key => new Option(key, key)));
    if (keys.includes(previous)) input.value = previous;
  }
  function locale(lang) {
    language = lang;
    for (const { text, labels, input } of controls) {
      text.textContent = labels[lang];
      for (const item of input.options) item.textContent = motionLabels.get(item.value)?.[lang] ?? item.value;
    }
  }
  function update() {
    fill(
      upper,
      rows.filter(r => r.step === step.value).map(r => r.upper),
    );
    locale(language);
  }
  fill(
    step,
    rows.map(r => r.step),
  );
  const key = location.hash.slice(1);
  const initial = rows.find(r => r.step + '-' + r.upper === key || r.step === key || r.upper === key) ?? rows[0];
  step.value = initial.step;
  update();
  upper.value = initial.upper;
  return {
    initial: rows.indexOf(initial),
    locale,
    listen(switchTo) {
      function changed() {
        switchTo(rows.findIndex(r => r.step === step.value && r.upper === upper.value));
      }
      step.onchange = () => {
        update();
        changed();
      };
      upper.onchange = changed;
    },
  };
}

// Compare the same point in the unchanged action even when the two
// exports contain a different number of complete cycles.
export function sharedPhase(from, to, fraction) {
  const key = from.step === to.step ? 'steps' : from.upper === to.upper ? 'gestures' : null;
  if (!key) return 0;
  return ((fraction * from[key]) % to[key]) / to[key];
}
