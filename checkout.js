const form = document.getElementById('letterForm');
const fields = document.getElementById('letterFields');
const submitButton = document.getElementById('submitBtn');
const retryButton = document.getElementById('retryBtn');
const statusBox = document.getElementById('statusBox');
const letterInput = document.getElementById('letter');
const charCount = document.getElementById('charCount');
const writingWhisper = document.getElementById('writingWhisper');
const liveSignature = document.getElementById('liveSignature');
const paperEl = document.querySelector('.paper');
const nameInput = document.getElementById('name');
const locationInput = document.getElementById('location');
const tabLetter = document.getElementById('tabLetter');
const tabBooking = document.getElementById('tabBooking');
const bookingFields = document.getElementById('bookingFields');
const shareWrap = document.getElementById('shareWrap');
const pageTitle = document.getElementById('pageTitle');
const pageSubtitle = document.getElementById('pageSubtitle');
const letterLabel = document.getElementById('letterLabel');
const hoursSelect = document.getElementById('hours');
const preferredTimeInput = document.getElementById('preferred_time');

const params = new URLSearchParams(window.location.search);
let mode = params.get('kind') === 'booking' ? 'booking' : 'letter';

function updateWritingFeedback() {
  if (!letterInput || !charCount) return;
  const len = letterInput.value.trim().length;
  charCount.textContent = String(letterInput.value.length);
  letterInput.classList.toggle('has-text', len > 0);

  if (writingWhisper) {
    if (len === 0) {
      writingWhisper.textContent = mode === 'booking'
        ? 'Share anything you would love to chat about.'
        : 'Take your time. Every word is safe here.';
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

if (letterInput && charCount) {
  letterInput.addEventListener('input', updateWritingFeedback);
  letterInput.addEventListener('focus', () => paperEl?.classList.add('is-writing'));
  letterInput.addEventListener('blur', () => paperEl?.classList.remove('is-writing'));
  nameInput?.addEventListener('input', updateWritingFeedback);
  locationInput?.addEventListener('input', updateWritingFeedback);
}

function updateSubmitLabel() {
  if (mode === 'booking') {
    const hrs = Number(hoursSelect?.value || 1);
    const total = hrs * 8;
    submitButton.textContent = `Book My 1-on-1 Time With Love 💜 ($${total})`;
  } else {
    submitButton.textContent = 'Send My Heart & Open Letter 💜 ($7.99)';
  }
}

function setMode(nextMode) {
  mode = nextMode;
  const isBooking = mode === 'booking';
  tabLetter.classList.toggle('active', !isBooking);
  tabBooking.classList.toggle('active', isBooking);
  tabLetter.setAttribute('aria-selected', String(!isBooking));
  tabBooking.setAttribute('aria-selected', String(isBooking));
  bookingFields.hidden = !isBooking;
  shareWrap.hidden = isBooking;
  preferredTimeInput.required = isBooking;
  letterInput.required = !isBooking;

  if (isBooking) {
    pageTitle.textContent = 'Your Warm Listener (Tea & Talk)';
    pageSubtitle.innerHTML =
      'Sometimes you just want a kind person to sit with you, pour a cup of tea, and truly listen. Book a relaxed <strong>$8/hour</strong> 1-on-1 chat or BTS watch-along—friendly peer companionship with zero judgment (not medical or mental health therapy).';
    letterLabel.textContent = 'What would you like to talk about? (optional)';
    letterInput.placeholder =
      'Tell me a little about yourself, your favorite BTS song, or whatever is on your heart for our Tea & Talk hour...';
  } else {
    pageTitle.textContent = 'Your Words Will Be Heard';
    pageSubtitle.innerHTML =
      'Some feelings are too heavy to carry alone, and too precious to leave unspoken. Whether it is a quiet night BTS carried you through, a thank you to all seven, or something you have never told anyone out loud, write it down here. <strong>I personally read every single word with my whole heart.</strong>';
    letterLabel.textContent = 'Dear BTS, or Dear Purple Sky,';
    letterInput.placeholder =
      'Take a deep breath and let your heart speak... Tell me what their music means to you, what you have been carrying, or what you wish they could hear tonight.';
  }
  updateSubmitLabel();
}

tabLetter?.addEventListener('click', () => setMode('letter'));
tabBooking?.addEventListener('click', () => setMode('booking'));
hoursSelect?.addEventListener('change', updateSubmitLabel);

let attempt = params.get('attempt');
let action = params.get('checkout');
let sessionId = params.get('session_id') || (attempt ? localStorage.getItem(`ps_session_${attempt}`) : null);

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
  attempt = null;
  sessionId = null;
}

function displayResult(state, returnedKind) {
  retryButton.hidden = true;
  const activeKind = returnedKind || mode;
  if (state === 'received') {
    form.reset();
    form.hidden = true;
    showStatus(
      'ok',
      activeKind === 'booking'
        ? 'Booking confirmed! Thank you so much. I have received your request and will email you shortly to confirm our time together. 💜'
        : 'Payment confirmed. Thank you for trusting us with your words. Your letter has been received. 💜',
      true,
    );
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
        ? 'Checkout was canceled. Nothing was submitted. You can edit and try again below.'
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
    const res = await checkout({ attempt, action, session_id: sessionId });
    displayResult(res.state, res.kind);
  } catch {
    retryButton.hidden = false;
    showStatus('err', 'We couldn’t check your payment. Please check again before paying again.', true);
  }
}

form.addEventListener('input', () => { attempt = null; });

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  attempt ??= crypto.randomUUID();
  const payload = Object.fromEntries(new FormData(form));
  payload.kind = mode;
  payload.permission_to_share = Boolean(payload.permission_to_share);
  fields.disabled = true;
  submitButton.textContent = mode === 'booking' ? 'Preparing Your Booking…' : 'Preparing Your Letter…';
  showStatus('pending', 'Opening your secure checkout…');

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
      history.replaceState(null, '', `?checkout=confirm&kind=${mode}&attempt=${attempt}${sessionId ? `&session_id=${sessionId}` : ''}`);
    }
    displayResult(result.state, mode);
  } catch (error) {
    showStatus('err', error.message || 'Checkout is temporarily unavailable. Please try again.', true);
  } finally {
    fields.disabled = false;
    updateSubmitLabel();
  }
});

retryButton.addEventListener('click', checkReturn);

setMode(mode);
if (attempt && ['confirm', 'cancel'].includes(action)) {
  checkReturn();
} else {
  fields.disabled = false;
}
