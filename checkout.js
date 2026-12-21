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
const tabGift = document.getElementById('tabGift');
const bookingFields = document.getElementById('bookingFields');
const giftFields = document.getElementById('giftFields');
const giftCards = document.querySelectorAll('.gift-card');
const shareWrap = document.getElementById('shareWrap');
const pageTitle = document.getElementById('pageTitle');
const pageSubtitle = document.getElementById('pageSubtitle');
const letterLabel = document.getElementById('letterLabel');
const hoursSelect = document.getElementById('hours');
const preferredTimeInput = document.getElementById('preferred_time');

const params = new URLSearchParams(window.location.search);
const urlKind = params.get('kind');
let mode = urlKind === 'booking' ? 'booking' : urlKind === 'gift' ? 'gift' : 'letter';
let selectedGiftTier = 20;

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
  } else if (mode === 'gift') {
    submitButton.textContent = `Send My Christmas Gift 🎄 ($${selectedGiftTier})`;
  } else {
    submitButton.textContent = 'Send My Heart & Open Letter 💜 ($7.99)';
  }
}

function setMode(nextMode) {
  mode = nextMode;
  const isBooking = mode === 'booking';
  const isGift = mode === 'gift';
  const isLetter = mode === 'letter';

  tabLetter.classList.toggle('active', isLetter);
  tabBooking.classList.toggle('active', isBooking);
  tabGift?.classList.toggle('active', isGift);
  tabLetter.setAttribute('aria-selected', String(isLetter));
  tabBooking.setAttribute('aria-selected', String(isBooking));
  tabGift?.setAttribute('aria-selected', String(isGift));

  bookingFields.hidden = !isBooking;
  if (giftFields) giftFields.hidden = !isGift;
  shareWrap.hidden = !isLetter;
  preferredTimeInput.required = isBooking;
  letterInput.required = isLetter;

  if (isBooking) {
    pageTitle.textContent = 'Your Warm Listener (Tea & Talk)';
    pageSubtitle.innerHTML =
      'Sometimes you just want a kind person to sit with you, pour a cup of tea, and truly listen. Book a relaxed <strong>$8/hour</strong> 1-on-1 chat or BTS watch-along—friendly peer companionship with zero judgment (not medical or mental health therapy).';
    letterLabel.textContent = 'What would you like to talk about? (optional)';
    letterInput.placeholder =
      'Tell me a little about yourself, your favorite BTS song, or whatever is on your heart for our Tea & Talk hour...';
  } else if (isGift) {
    pageTitle.textContent = 'Send a Christmas Gift 🎄';
    pageSubtitle.innerHTML =
      'Christmas is right around the corner. If Purple Sky Comfort has brought a smile or warmth to your nights, you can send a small holiday gift below and leave a Christmas wish for me and my grandma. 💜';
    letterLabel.textContent = 'Write a Christmas Wish or Holiday Note (optional)';
    letterInput.placeholder =
      'Leave a warm holiday note if you would like—I will read it with a huge smile...';
  } else {
    pageTitle.textContent = 'Your Words Will Be Heard';
    pageSubtitle.innerHTML =
      'Some feelings are too heavy to carry alone, and too precious to leave unspoken. Whether it is a quiet night BTS carried you through, a thank you to all seven, or something you have never told anyone out loud, write it down here. <strong>I personally read every single word with my whole heart.</strong>';
    letterLabel.textContent = 'Dear BTS, or Dear Purple Sky,';
    letterInput.placeholder =
      'Take a deep breath and let your heart speak... Tell me what their music means to you, what you have been carrying, or what you wish they could hear tonight.';
  }
  updateSubmitLabel();
  updateWritingFeedback();
}

tabLetter?.addEventListener('click', () => setMode('letter'));
tabBooking?.addEventListener('click', () => setMode('booking'));
tabGift?.addEventListener('click', () => setMode('gift'));
hoursSelect?.addEventListener('change', updateSubmitLabel);

giftCards.forEach((card) => {
  card.addEventListener('click', () => {
    giftCards.forEach((c) => c.classList.remove('active'));
    card.classList.add('active');
    selectedGiftTier = Number(card.dataset.tier || 20);
    updateSubmitLabel();
  });
});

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
    const msg =
      activeKind === 'booking'
        ? 'Booking confirmed! Thank you so much. I have received your request and will email you shortly to confirm our time together. 💜'
        : activeKind === 'gift'
          ? 'Christmas gift received! Thank you from the bottom of my heart for your kindness this holiday season. Wishing you a warm, joyful Christmas! 🎄💜'
          : 'Payment confirmed. Thank you for trusting us with your words. Your letter has been received. 💜';
    showStatus('ok', msg, true);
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
  payload.gift_tier = selectedGiftTier;
  payload.permission_to_share = Boolean(payload.permission_to_share);
  fields.disabled = true;
  submitButton.textContent =
    mode === 'booking'
      ? 'Preparing Your Booking…'
      : mode === 'gift'
        ? 'Preparing Your Gift…'
        : 'Preparing Your Letter…';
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
