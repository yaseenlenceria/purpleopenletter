const form = document.getElementById('letterForm');
const fields = document.getElementById('letterFields');
const submitButton = document.getElementById('submitBtn');
const retryButton = document.getElementById('retryBtn');
const statusBox = document.getElementById('statusBox');
const letterInput = document.getElementById('letter');
const charCount = document.getElementById('charCount');
const params = new URLSearchParams(window.location.search);

if (letterInput && charCount) {
  letterInput.addEventListener('input', () => {
    charCount.textContent = String(letterInput.value.length);
  });
}
let attempt = params.get('attempt');
let action = params.get('checkout');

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
  history.replaceState(null, '', window.location.pathname);
  action = null;
  attempt = null;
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
    showStatus('err', cancelled
      ? 'Checkout was canceled. Your letter was not submitted. You can write a new letter below.'
      : 'This checkout is no longer available. Check your Stripe receipt before starting another payment.', true);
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
    displayResult((await checkout({ attempt, action })).state);
  } catch {
    retryButton.hidden = false;
    showStatus('err', 'We couldn’t check your payment. Please check again before paying or submitting another letter.', true);
  }
}

form.addEventListener('input', () => { attempt = null; });

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  attempt ??= crypto.randomUUID();
  const payload = Object.fromEntries(new FormData(form));
  payload.permission_to_share = Boolean(payload.permission_to_share);
  fields.disabled = true;
  submitButton.textContent = 'Opening Checkout…';
  showStatus('pending', 'Opening secure checkout on Stripe…');

  try {
    const result = await checkout({ ...payload, action: 'start', attempt });
    if (result.url) {
      window.location.assign(result.url);
      return;
    }
    if (result.state === 'pending') {
      action = 'confirm';
      history.replaceState(null, '', `?checkout=confirm&attempt=${attempt}`);
    }
    displayResult(result.state);
  } catch (error) {
    showStatus('err', error.message || 'Checkout is temporarily unavailable. Please try again.', true);
  } finally {
    fields.disabled = false;
    submitButton.textContent = 'Continue to $7.99 Checkout';
  }
});

retryButton.addEventListener('click', checkReturn);

if (attempt && ['confirm', 'cancel'].includes(action)) {
  checkReturn();
} else {
  fields.disabled = false;
}
