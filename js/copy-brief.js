function collectBriefText(root = document.querySelector('main')) {
  const source = root || document.body;
  const holder = document.createElement('div');
  holder.setAttribute('aria-hidden', 'true');
  holder.style.position = 'absolute';
  holder.style.left = '-9999px';
  holder.style.top = '0';
  holder.style.width = `${source.clientWidth || 640}px`;
  const clone = source.cloneNode(true);
  clone.querySelectorAll('#copy-brief, #copy-brief-status, script, style, noscript').forEach((el) => {
    el.remove();
  });
  // A closed select only shows the chosen option; a number field shows its value.
  // innerText would otherwise list every option and drop typed values.
  // Read values from the live controls: cloneNode can lose a selectedIndex
  // that was set in JavaScript rather than with a selected attribute.
  const liveSelects = [...source.querySelectorAll('select')];
  [...clone.querySelectorAll('select')].forEach((select, index) => {
    const live = liveSelects[index];
    const label = live
      ? (live.options[live.selectedIndex]?.textContent?.trim() || live.value || '')
      : '';
    select.replaceWith(document.createTextNode(label));
  });
  const liveInputs = [...source.querySelectorAll('input')];
  [...clone.querySelectorAll('input')].forEach((input, index) => {
    const live = liveInputs[index];
    const type = (live?.type || input.getAttribute('type') || 'text').toLowerCase();
    if (type === 'hidden' || type === 'checkbox' || type === 'radio' || type === 'range') return;
    input.replaceWith(document.createTextNode(live ? live.value : input.value || ''));
  });
  holder.append(clone);
  document.body.append(holder);
  try {
    for (const el of [...clone.querySelectorAll('*')]) {
      const style = getComputedStyle(el);
      if (el.hidden || style.display === 'none' || style.visibility === 'hidden') el.remove();
    }
    const text = clone.innerText || '';
    return text.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  } finally {
    holder.remove();
  }
}

function setCopyStatus(message) {
  const status = document.getElementById('copy-brief-status');
  if (status) status.textContent = message;
}

function copyWithTextarea(text) {
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.setAttribute('aria-hidden', 'true');
  area.style.position = 'fixed';
  area.style.top = '0';
  area.style.left = '0';
  area.style.width = '2em';
  area.style.height = '2em';
  area.style.padding = '0';
  area.style.border = 'none';
  area.style.outline = 'none';
  area.style.boxShadow = 'none';
  area.style.background = 'transparent';
  area.style.opacity = '0';
  area.style.fontSize = '16px';
  const active = document.activeElement;
  document.body.appendChild(area);
  area.select();
  area.setSelectionRange(0, area.value.length);
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  area.remove();
  if (active && typeof active.focus === 'function') {
    active.focus({ preventScroll: true });
  }
  return ok;
}

function copyWholeBrief() {
  const text = collectBriefText();
  const succeed = () => setCopyStatus('Brief copied');
  const fail = () => setCopyStatus('Copy failed.');
  const fallback = () => {
    if (copyWithTextarea(text)) succeed();
    else fail();
  };

  // Call writeText directly in the click handler, with no await beforehand,
  // so iPhone Safari still treats this as a user gesture.
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      const result = navigator.clipboard.writeText(text);
      if (result && typeof result.then === 'function') {
        result.then(succeed).catch(fallback);
        return;
      }
      succeed();
      return;
    } catch {
      fallback();
      return;
    }
  }
  fallback();
}

const copyButton = document.querySelector('#copy-brief');
if (copyButton) copyButton.addEventListener('click', copyWholeBrief);

export { collectBriefText, copyWholeBrief };
