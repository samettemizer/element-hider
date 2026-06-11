const STORAGE_PREFIX = 'specrule:';
const TEN_YEARS_MS = 10 * 365 * 24 * 60 * 60 * 1000;

const selectorInput = document.getElementById('selector');
const saveBtn = document.getElementById('saveBtn');
const statusEl = document.getElementById('status');
const domainText = document.getElementById('domainText');

let currentTab = null;
let currentDomain = null;

function setStatus(message, isError = false) {
  statusEl.innerHTML = message;
  statusEl.style.color = isError ? '#fca5a5' : '#93c5fd';
}

function getStorageKey(domain) {
  return `${STORAGE_PREFIX}${domain}`;
}

function isHttpUrl(url) {
  return typeof url === 'string' && (
    url.startsWith('http://') || url.startsWith('https://')
  );
}

function isValidNativeSelector(selector) {
  if (!selector || typeof selector !== 'string') {
    return false;
  }

  try {
    document.createDocumentFragment().querySelector(selector);
    return true;
  } catch (error) {
    return false;
  }
}

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0] || null;
}

async function loadExistingRule(domain) {
  const key = getStorageKey(domain);
  const result = await chrome.storage.local.get(key);
  const rule = result[key];

  if (!rule) {
    selectorInput.value = '';
    return;
  }

  if (rule.expiresAt && Date.now() > rule.expiresAt) {
    await chrome.storage.local.remove(key);
    selectorInput.value = '';
    return;
  }

  selectorInput.value = rule.selector || '';
}

async function init() {
  currentTab = await getActiveTab();

  if (!currentTab || !currentTab.url || !isHttpUrl(currentTab.url)) {
    domainText.textContent = 'Domain: unsupported page';
    selectorInput.disabled = true;
    saveBtn.disabled = true;
    setStatus('Does not work on this page. Open an http/https page.', true);
    return;
  }

  const url = new URL(currentTab.url);
  currentDomain = url.hostname;
  domainText.textContent = `Domain: ${currentDomain}`;

  await loadExistingRule(currentDomain);

  selectorInput.disabled = false;
  saveBtn.disabled = false;
  selectorInput.focus();
}

saveBtn.addEventListener('click', async () => {
  try {
    if (!currentDomain || !currentTab?.id) {
      setStatus('No valid tab found.', true);
      return;
    }

    const selector = selectorInput.value.trim();

    saveBtn.disabled = true;

    const key = getStorageKey(currentDomain);

    if (!selector) {
      await chrome.storage.local.remove(key);
      setStatus('Rule removed. No selector is active for this domain.');
      return;
    }

    if (!isValidNativeSelector(selector)) {
      setStatus('Invalid selector. Use native <code>querySelector(...)</code> syntax only.', true);
      return;
    }

    const rule = {
      domain: currentDomain,
      selector,
      createdAt: Date.now(),
      expiresAt: Date.now() + TEN_YEARS_MS
    };

    await chrome.storage.local.set({ [key]: rule });

    try {
      await chrome.tabs.sendMessage(currentTab.id, {
        type: 'RULE_SAVED',
        rule
      });
    } catch (messageError) {
      // Content script may be unreachable on certain special pages.
    }

    setStatus('Saved. Selector is now active for this domain. The first matching element will be hidden.');
  } catch (error) {
    console.error(error);
    setStatus('An error occurred while saving.', true);
  } finally {
    saveBtn.disabled = false;
  }
});

selectorInput.addEventListener('keydown', async (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    saveBtn.click();
  }
});

init().catch((error) => {
  console.error(error);
  setStatus('Failed to initialize.', true);
});