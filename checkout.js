const form = document.getElementById('letterForm');
const fields = document.getElementById('letterFields');
const submitButton = document.getElementById('submitBtn');
const retryButton = document.getElementById('retryBtn');
const statusBox = document.getElementById('statusBox');
const letterInput = document.getElementById('letter');
const charCount = document.getElementById('charCount');
const writingWhisper = document.getElementById('writingWhisper');
const liveSignature = document.getElementById('liveSignature');
const wrapEl = document.querySelector('.wrap');
const paperSheet = document.getElementById('paperSheet');
const paperAnchor = document.getElementById('paperAnchor');
const paperToggleBtn = document.getElementById('paperToggleBtn');
const paperCloseBtn = document.getElementById('paperCloseBtn');
const paperPrintBtn = document.getElementById('paperPrintBtn');
const nameInput = document.getElementById('name');
const locationInput = document.getElementById('location');
const amountInput = document.getElementById('amount_usd');
const keepsakeToggle = document.getElementById('add_keepsake');
const keepsakeCard = document.getElementById('keepsakeCard');
const keepsakeOptions = document.getElementById('keepsakeOptions');
const armyYearInput = document.getElementById('army_year');
const favoriteSongInput = document.getElementById('favorite_song');
const keepsakeThemeInput = document.getElementById('keepsake_theme');
const summaryBase = document.getElementById('summaryBase');
const summaryKeepsakeRow = document.getElementById('summaryKeepsakeRow');
const summaryTotal = document.getElementById('summaryTotal');
const KEEPSAKE_USD = 9;

function syncKeepsakeUi() {
  const checked = Boolean(keepsakeToggle?.checked);
  if (keepsakeOptions) keepsakeOptions.hidden = !checked;
  if (summaryKeepsakeRow) summaryKeepsakeRow.hidden = !checked;
  keepsakeCard?.classList.toggle('is-selected', checked);
  updateButtonAmount();
}

function updateButtonAmount() {
  const val = Number(amountInput?.value || 8);
  const base = Number.isFinite(val) && val >= 4 ? val : 4;
  const hasKeepsake = Boolean(keepsakeToggle?.checked);
  const total = hasKeepsake ? base + KEEPSAKE_USD : base;
  if (summaryBase) summaryBase.textContent = `$${base}`;
  if (summaryTotal) summaryTotal.textContent = `$${total}`;
  submitButton.textContent = hasKeepsake
    ? `Send My Letter + Keepsake PDF 💜 ($${total})`
    : `Send My Letter 💜 ($${total})`;
}

amountInput?.addEventListener('input', updateButtonAmount);
keepsakeToggle?.addEventListener('change', syncKeepsakeUi);
syncKeepsakeUi();
const moodButtons = document.querySelectorAll('.mood-btn');
const reassuranceNote = document.getElementById('reassuranceNote');

const MOOD_NOTES = {
  survived:
    'You survived things that would have broken almost anyone, and you still kept a soft heart. Pour out how BTS and their music helped carry you through.',
  lonely:
    'You do not have to hold everything in silence anymore. Write like you are sitting in a warm, quiet room where your voice truly matters.',
  silver:
    'Whether you found BTS at 17 or 75, your joy and your story belong here. Share how they found you and which song still gives you chills.',
};

// Static + gently twinkling starry sky (lightweight for silky-smooth scrolling)
(function initSky() {
  const canvas = document.getElementById('skyCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let w, h;
  const stars = [];

  function seed() {
    stars.length = 0;
    const count = Math.min(40, Math.max(24, Math.floor((w * h) / 38000)));
    for (let i = 0; i < count; i++) {
      stars.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: Math.random() * 1.6 + 0.5,
        alpha: Math.random() * 0.55 + 0.2,
        gold: i % 5 === 0,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  function resize() {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
    seed();
    draw(0);
  }

  function draw(t) {
    ctx.clearRect(0, 0, w, h);
    for (const s of stars) {
      const pulse = reduceMotion ? 0.85 : 0.65 + 0.35 * Math.sin(t * 0.0014 + s.phase);
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fillStyle = s.gold
        ? `rgba(255, 217, 125, ${s.alpha * pulse})`
        : `rgba(232, 214, 255, ${s.alpha * pulse})`;
      ctx.fill();
    }
  }

  let last = 0;
  function frame(t) {
    if (document.visibilityState === 'visible' && t - last >= 66) {
      last = t;
      draw(t);
    }
    if (!reduceMotion) requestAnimationFrame(frame);
  }

  resize();
  window.addEventListener('resize', resize, { passive: true });
  if (!reduceMotion) requestAnimationFrame(frame);
})();

moodButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    moodButtons.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const key = btn.dataset.mood;
    if (reassuranceNote && MOOD_NOTES[key]) {
      reassuranceNote.textContent = MOOD_NOTES[key];
    }
  });
});

function updateWritingFeedback() {
  if (!letterInput || !charCount) return;
  const len = letterInput.value.trim().length;
  charCount.textContent = String(letterInput.value.length);

  if (writingWhisper) {
    if (len === 0) {
      writingWhisper.textContent = 'Take your time. Every word is safe here.';
    } else if (len < 80) {
      writingWhisper.textContent = 'Your words are taking shape… ✍️';
    } else if (len < 280) {
      writingWhisper.textContent = 'Keep going, your heart is speaking. 💜';
    } else {
      writingWhisper.textContent = 'What a heartfelt letter. Ready whenever you are. ✨';
    }
  }

  if (liveSignature) {
    const n = nameInput?.value.trim() || '';
    const loc = locationInput?.value.trim() || '';
    if (len > 0 || n || loc) {
      const parts = [n || 'With love', loc].filter(Boolean).join(', ');
      liveSignature.textContent = `— ${parts}`;
      liveSignature.classList.add('visible');
    } else {
      liveSignature.textContent = '';
      liveSignature.classList.remove('visible');
    }
  }
}

function setPaperFullscreen(open) {
  if (!paperSheet || !paperToggleBtn) return;
  if (open) {
    if (paperSheet.parentNode !== document.body) {
      document.body.appendChild(paperSheet);
    }
    paperSheet.classList.add('is-fullscreen');
    document.body.style.overflow = 'hidden';
    paperToggleBtn.textContent = 'Done ✓';
  } else {
    paperSheet.classList.remove('is-fullscreen');
    document.body.style.overflow = '';
    paperToggleBtn.textContent = '⤢ Expand';
    if (paperAnchor && paperAnchor.parentNode) {
      paperAnchor.parentNode.insertBefore(paperSheet, paperAnchor.nextSibling);
    }
  }
}

function autoGrowLetter() {
  if (!letterInput || paperSheet?.classList.contains('is-fullscreen')) return;
  letterInput.style.height = 'auto';
  letterInput.style.height = `${Math.max(196, letterInput.scrollHeight)}px`;
}

if (letterInput && charCount) {
  letterInput.addEventListener('input', () => {
    updateWritingFeedback();
    autoGrowLetter();
  });
  letterInput.addEventListener('focus', () => {
    wrapEl?.classList.add('is-writing');
    setPaperFullscreen(true);
  });
  letterInput.addEventListener('blur', () => wrapEl?.classList.remove('is-writing'));
  nameInput?.addEventListener('input', updateWritingFeedback);
  locationInput?.addEventListener('input', updateWritingFeedback);
}

function populatePrintMirror() {
  const printBody = document.getElementById('printBody');
  const printSig = document.getElementById('printSig');
  const printRules = document.getElementById('printRules');
  if (printBody && letterInput) {
    printBody.textContent = letterInput.value || '';
  }
  if (printSig) {
    const n = nameInput?.value.trim() || '';
    const loc = locationInput?.value.trim() || '';
    const parts = [n || 'With love', loc].filter(Boolean).join(', ');
    printSig.textContent = `— ${parts}`;
  }
  if (printRules) {
    const lines = Math.max(24, Math.ceil((printBody?.scrollHeight || 720) / 30));
    printRules.innerHTML = Array.from({ length: lines }, () => '<div class="print-rule-line"></div>').join('');
  }
}

window.addEventListener('beforeprint', populatePrintMirror);

paperPrintBtn?.addEventListener('click', () => {
  window.getSelection?.()?.removeAllRanges();
  populatePrintMirror();
  window.print();
});

paperToggleBtn?.addEventListener('click', () => {
  const isOpen = paperSheet?.classList.contains('is-fullscreen');
  setPaperFullscreen(!isOpen);
  if (!isOpen) letterInput?.focus();
});

paperCloseBtn?.addEventListener('click', () => {
  setPaperFullscreen(false);
  letterInput?.blur();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && paperSheet?.classList.contains('is-fullscreen')) {
    setPaperFullscreen(false);
    letterInput?.blur();
  }
});

const params = new URLSearchParams(window.location.search);
let attempt = params.get('attempt') || crypto.randomUUID();
let action = params.get('checkout');
let sessionId = params.get('session_id') || (attempt ? localStorage.getItem(`ps_session_${attempt}`) : null);
let draftSent = false;
let isSubmitting = false;

function sendAbandonedDraftIfReady() {
  if (draftSent || isSubmitting || form.hidden) return;
  const emailEl = document.getElementById('checkout_email');
  const email = emailEl?.value.trim() || '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;

  draftSent = true;
  const payload = {
    action: 'draft',
    attempt,
    name: nameInput?.value.trim() || '',
    location: locationInput?.value.trim() || '',
    checkout_email: email,
    amount_usd: Number(amountInput?.value || 8),
    add_keepsake: Boolean(keepsakeToggle?.checked),
    army_year: armyYearInput?.value.trim() || '',
    favorite_song: favoriteSongInput?.value.trim() || '',
    keepsake_theme: keepsakeThemeInput?.value || 'Midnight Purple & Gold',
    message: letterInput?.value.trim() || '',
  };
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  if (navigator.sendBeacon) {
    navigator.sendBeacon('/api/letter-checkout', blob);
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    sendAbandonedDraftIfReady();
  }
});
window.addEventListener('pagehide', sendAbandonedDraftIfReady);

function showStatus(style, message, focus = false) {
  statusBox.className = `status ${style}`;
  statusBox.textContent = message;
  if (focus) statusBox.focus();
}

async function checkout(payload) {
  let response, result;
  try {
    response = await fetch('/api/letter-checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(30000),
    });
    result = await response.json();
  } catch {
    throw new Error('Checkout is temporarily unavailable. Please try again.');
  }
  if (!response.ok) throw new Error(result.error || 'Checkout is temporarily unavailable. Please try again.');
  return result;
}

function clearReturn() {
  if (attempt) localStorage.removeItem(`ps_session_${attempt}`);
  history.replaceState(null, '', window.location.pathname);
  action = null;
  attempt = crypto.randomUUID();
  sessionId = null;
  draftSent = false;
}

function displayResult(state) {
  retryButton.hidden = true;
  if (state === 'received') {
    form.reset();
    form.hidden = true;
    showStatus('ok', 'Payment confirmed. Thank you for trusting us with your words. Your letter has been received. 💜', true);
    return;
  }
  if (state === 'expired') {
    const cancelled = action === 'cancel';
    clearReturn();
    form.hidden = false;
    fields.disabled = false;
    showStatus(
      'err',
      cancelled
        ? 'Checkout was canceled. Your letter was not submitted. You can write a new letter below.'
        : 'This checkout is no longer available. Check your Stripe receipt before starting another payment.',
      true,
    );
    return;
  }
  form.hidden = true;
  retryButton.hidden = false;
  showStatus('pending', 'Payment isn’t confirmed yet. Check again in a moment and don’t pay a second time.', true);
}

async function checkReturn() {
  form.hidden = true;
  retryButton.hidden = true;
  showStatus('pending', action === 'cancel' ? 'Closing checkout…' : 'Checking your payment…');
  try {
    displayResult((await checkout({ attempt, action, session_id: sessionId })).state);
  } catch {
    retryButton.hidden = false;
    showStatus('err', 'We couldn’t check your payment. Please check again before paying or submitting another letter.', true);
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  isSubmitting = true;
  setPaperFullscreen(false);
  attempt ||= crypto.randomUUID();
  const payload = Object.fromEntries(new FormData(form));
  payload.add_keepsake = Boolean(keepsakeToggle?.checked);
  fields.disabled = true;
  submitButton.textContent = 'Preparing Your Letter…';
  showStatus('pending', 'Opening your secure letter checkout…');

  try {
    const result = await checkout({ ...payload, action: 'start', attempt });
    if (result.session_id) {
      sessionId = result.session_id;
      localStorage.setItem(`ps_session_${attempt}`, sessionId);
    }
    if (result.url) {
      window.location.assign(result.url);
      return;
    }
    if (result.state === 'pending') {
      action = 'confirm';
      history.replaceState(null, '', `?checkout=confirm&attempt=${attempt}${sessionId ? `&session_id=${sessionId}` : ''}`);
    }
    displayResult(result.state);
  } catch (error) {
    showStatus('err', error.message || 'Checkout is temporarily unavailable. Please try again.', true);
  } finally {
    isSubmitting = false;
    fields.disabled = false;
    updateButtonAmount();
  }
});

retryButton.addEventListener('click', checkReturn);

if (attempt && ['confirm', 'cancel'].includes(action)) {
  checkReturn();
} else {
  fields.disabled = false;
}
