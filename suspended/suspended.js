// Minimal JavaScript for suspended page
(async function() {
  // The suspended URL carries everything needed to restore the tab in its hash
  // (#url=...&title=...&favicon=...), so the page keeps working after browser
  // restarts, session restore, "reopen closed tab" and back/forward navigation.
  // chrome.storage is only a fallback for tabs suspended by older versions.
  const urlParams = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.slice(1));
  const tabId = urlParams.get('tabId');
  const storageKey = tabId ? `suspended_${tabId}` : null;

  try {
    let tabInfo = null;

    if (hashParams.get('url')) {
      tabInfo = {
        originalUrl: hashParams.get('url'),
        title: hashParams.get('title') || hashParams.get('url'),
        favicon: hashParams.get('favicon') || ''
      };
    } else if (storageKey) {
      tabInfo = (await chrome.storage.local.get(storageKey))[storageKey];
      if (!tabInfo) {
        // Retry once in case the background write has not landed yet
        await new Promise(resolve => setTimeout(resolve, 1000));
        tabInfo = (await chrome.storage.local.get(storageKey))[storageKey];
      }
    } else {
      showError('Invalid suspended page');
      return;
    }

    if (!tabInfo || !tabInfo.originalUrl) {
      console.error('Tab information not found for key:', storageKey);
      showError(`The original address of this tab was lost (ID: ${tabId}).`);
      return;
    }

    if (/^\s*javascript:/i.test(tabInfo.originalUrl)) {
      showError('Refusing to restore an unsafe address');
      return;
    }

    // Update page with saved information
    document.title = tabInfo.title + ' - Suspended';
    
    // Set favicon in head with 50% opacity
    if (tabInfo.favicon) {
      // Create a semi-transparent favicon using canvas
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function() {
        const canvas = document.createElement('canvas');
        canvas.width = 32;
        canvas.height = 32;
        const ctx = canvas.getContext('2d');
        
        // Set global alpha for 50% opacity
        ctx.globalAlpha = 0.5;
        ctx.drawImage(img, 0, 0, 32, 32);
        
        // Convert to data URL and set as favicon
        const dataUrl = canvas.toDataURL('image/png');
        const link = document.createElement('link');
        link.rel = 'icon';
        link.href = dataUrl;
        document.head.appendChild(link);
      };
      
      img.onerror = function() {
        // Fallback to original favicon if canvas fails
        const link = document.createElement('link');
        link.rel = 'icon';
        link.href = tabInfo.favicon;
        document.head.appendChild(link);
      };
      
      img.src = tabInfo.favicon;
    }
    
    // Set favicon image in body
    const faviconEl = document.getElementById('favicon');
    if (tabInfo.favicon) {
      faviconEl.src = tabInfo.favicon;
      faviconEl.classList.add('show');
      faviconEl.onerror = () => {
        faviconEl.classList.remove('show');
      };
    }
    
    // Set title
    document.getElementById('title').textContent = tabInfo.title;
    
    // Handle unsuspend functionality
    const unsuspendAction = async () => {
      try {
        if (storageKey) {
          await chrome.storage.local.remove(storageKey).catch(() => {});
        }
        // replace() so the suspended page does not stay in the tab's history:
        // otherwise the Back button returns to a suspended page.
        window.location.replace(tabInfo.originalUrl);
      } catch (error) {
        showError('Failed to restore tab');
        console.error('Error unsuspending:', error);
      }
    };

    // Handle unsuspend button click
    const unsuspendBtn = document.getElementById('unsuspendBtn');
    unsuspendBtn.addEventListener('click', unsuspendAction);
    
    // Make entire page clickable for better UX
    document.body.addEventListener('click', unsuspendAction);
    
    // Keyboard shortcut - Enter key to unsuspend
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        unsuspendAction();
      }
    });
    
  } catch (error) {
    showError('Error loading tab information');
    console.error('Error:', error);
  }
})();

function showError(message) {
  const container = document.querySelector('.content');
  const errorEl = document.createElement('div');
  errorEl.className = 'error';

  const text = document.createElement('p');
  text.textContent = message;
  errorEl.appendChild(text);

  // Inline onclick handlers are blocked by the extension CSP, so wire these up here
  const addButton = (label, onClick) => {
    const btn = document.createElement('button');
    btn.className = 'retry-btn';
    btn.textContent = label;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
    });
    errorEl.appendChild(btn);
  };

  // The page that was suspended is normally the previous history entry
  if (window.history.length > 1) {
    addButton('Go back to the original page', () => window.history.back());
  }
  addButton('Retry Loading', () => window.location.reload());

  container.appendChild(errorEl);

  document.getElementById('title').textContent = 'Tab Suspended';
  // Hide unsuspend button on error
  document.getElementById('unsuspendBtn').style.display = 'none';
}
