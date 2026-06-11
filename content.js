const STORAGE_PREFIX = 'specrule:';
const OBSERVER_TIMEOUT_MS = 15000;

let observer = null;
let observerStopTimer = null;
let currentSelector = null;

function getStorageKey(domain) {
  return `${STORAGE_PREFIX}${domain}`;
}

function hideFirstMatch(selector) {
  if (!selector || typeof selector !== 'string') {
    return false;
  }

  let element;

  try {
    element = document.querySelector(selector);
  } catch (error) {
    console.error('Exact Element Hider selector error:', error);
    return false;
  }

  if (!(element instanceof Element)) {
    return false;
  }

  if (element.getAttribute('data-exact-element-hider') !== '1') {
    element.style.setProperty('display', 'none', 'important');
    element.setAttribute('data-exact-element-hider', '1');
  }

  return true;
}

function stopObserver() {
  if (observer) {
    observer.disconnect();
    observer = null;
  }

  if (observerStopTimer) {
    clearTimeout(observerStopTimer);
    observerStopTimer = null;
  }
}

function startObserver(selector) {
  stopObserver();

  if (!document.documentElement) {
    return;
  }

  let scheduled = false;

  observer = new MutationObserver(() => {
    if (scheduled) {
      return;
    }

    scheduled = true;

    requestAnimationFrame(() => {
      scheduled = false;

      const found = hideFirstMatch(selector);

      if (found) {
        stopObserver();
      }
    });
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true
  });

  observerStopTimer = setTimeout(() => {
    stopObserver();
  }, OBSERVER_TIMEOUT_MS);
}

function applyRule(rule) {
  if (!rule || !rule.selector) {
    return;
  }

  currentSelector = rule.selector;

  const run = () => {
    const found = hideFirstMatch(currentSelector);

    if (!found) {
      startObserver(currentSelector);
    } else {
      stopObserver();
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run, { once: true });
    return;
  }

  run();
}

async function loadRuleForCurrentDomain() {
  const key = getStorageKey(location.hostname);
  const result = await chrome.storage.local.get(key);
  const rule = result[key];

  if (!rule) {
    return null;
  }

  if (rule.expiresAt && Date.now() > rule.expiresAt) {
    await chrome.storage.local.remove(key);
    return null;
  }

  return rule;
}

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type !== 'RULE_SAVED') {
    return;
  }

  if (message.rule?.domain !== location.hostname) {
    return;
  }

  applyRule(message.rule);
});

loadRuleForCurrentDomain()
  .then((rule) => {
    if (rule) {
      applyRule(rule);
    }
  })
  .catch((error) => {
    console.error('Exact Element Hider error:', error);
  });
