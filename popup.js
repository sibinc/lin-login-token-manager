document.addEventListener('DOMContentLoaded', function() {
  const loginForm = document.getElementById('login-form');
  const statusMessage = document.getElementById('status-message');
  const tokenDisplay = document.getElementById('token-display');
  const debugToggle = document.getElementById('debug-toggle');
  const debugLogs = document.getElementById('debug-logs');
  const clearLogsBtn = document.getElementById('clear-logs');
  const userTypeEl = document.getElementById('userType');
  const usernameEl = document.getElementById('username');
  const passwordEl = document.getElementById('password');
  const savedEl = document.getElementById('saved');
  const savedListEl = document.getElementById('saved-list');
  const deleteSavedBtn = document.getElementById('delete-saved');

  // ── Saved logins + last user type (chrome.storage.local) ──
  let saved = []; // [{ userType, username, password }]
  const comboKey = c => `${c.userType}|${c.username}|${c.password}`;
  const comboLabel = c => `${c.userType}: ${c.username} / ${c.password}`;

  function renderSaved() {
    savedListEl.innerHTML = '';
    saved.forEach(c => {
      const opt = document.createElement('option');
      opt.value = comboLabel(c); // datalist filters/searches on this
      savedListEl.appendChild(opt);
    });
  }

  chrome.storage.local.get({ savedLogins: [], lastUserType: 'STAFF' }, function(data) {
    saved = data.savedLogins;
    userTypeEl.value = data.lastUserType || 'STAFF';
    renderSaved();
  });

  userTypeEl.addEventListener('change', function() {
    chrome.storage.local.set({ lastUserType: userTypeEl.value });
  });

  // Picking/typing a label that matches a saved combo fills the fields
  savedEl.addEventListener('input', function() {
    const c = saved.find(x => comboLabel(x) === savedEl.value);
    deleteSavedBtn.classList.toggle('hidden', !c);
    if (!c) return;
    userTypeEl.value = c.userType;
    usernameEl.value = c.username;
    passwordEl.value = c.password;
  });

  deleteSavedBtn.addEventListener('click', function() {
    const i = saved.findIndex(x => comboLabel(x) === savedEl.value);
    if (i < 0) return;
    saved.splice(i, 1);
    chrome.storage.local.set({ savedLogins: saved }, function() {
      renderSaved();
      savedEl.value = '';
      deleteSavedBtn.classList.add('hidden');
    });
  });

  function saveCombo() {
    const combo = {
      userType: userTypeEl.value,
      username: usernameEl.value,
      password: passwordEl.value
    };
    if (!combo.username || !combo.password) return;
    if (saved.some(c => comboKey(c) === comboKey(combo))) return;
    saved.push(combo);
    chrome.storage.local.set({ savedLogins: saved }, renderSaved);
  }


  // Initialize debug panel
  if (debugToggle) {
    debugToggle.addEventListener('click', function() {
      const debugPanel = document.getElementById('debug-panel');
      if (debugPanel.classList.contains('hidden')) {
        debugPanel.classList.remove('hidden');
        loadDebugLogs();
      } else {
        debugPanel.classList.add('hidden');
      }
    });
  }
  
  if (clearLogsBtn) {
    clearLogsBtn.addEventListener('click', function() {
      chrome.runtime.sendMessage({ action: 'clearDebugLogs' }, function() {
        debugLogs.innerHTML = '<p>Logs cleared</p>';
      });
    });
  }
  
  function loadDebugLogs() {
    chrome.runtime.sendMessage({ action: 'getDebugLogs' }, function(response) {
      if (response && response.logs) {
        debugLogs.innerHTML = '';
        response.logs.forEach(log => {
          const logEntry = document.createElement('div');
          logEntry.className = 'log-entry';
          logEntry.innerHTML = `
            <span class="log-time">${new Date(log.timestamp).toLocaleTimeString()}</span>
            <span class="log-message">${log.message}</span>
            ${log.data ? `<pre class="log-data">${log.data}</pre>` : ''}
          `;
          debugLogs.appendChild(logEntry);
        });
        // Scroll to bottom
        debugLogs.scrollTop = debugLogs.scrollHeight;
      }
    });
  }
  
  loginForm.addEventListener('submit', async function(e) {
    e.preventDefault();
  // Load the URL in the current tab
  chrome.tabs.update({ url: 'http://localhost:8080/examcontroller/home?redir=true' });
  // Wait for 1 second before proceeding
  await new Promise(resolve => setTimeout(resolve, 1000));
    const userType = userTypeEl.value;
    const username = usernameEl.value;
    const password = passwordEl.value;
    saveCombo();
    chrome.storage.local.set({ lastUserType: userType });

    // Clear previous status and token display
    statusMessage.textContent = '';
    statusMessage.className = '';
    tokenDisplay.textContent = '';
    tokenDisplay.className = 'hidden';
    
    try {
      // Send login request to background script
      chrome.runtime.sendMessage({
        action: 'loginRequest',
        credentials: {
          username,
          password,
          next: '',
          userType
        }
      }, function(response) {
        if (response.success && response.data.success && response.data.data.validLogin) {
          const accessToken = response.data.data.accessToken;
          
          // Display the token
          // tokenDisplay.textContent = `Token: ${accessToken}`;
            let countdown = 1;
            tokenDisplay.innerHTML = `Redirecting in ${countdown} sec...`;
            const timer = setInterval(() => {
            countdown--;
            if (countdown > 0) {
              tokenDisplay.innerHTML = `Redirecting in ${countdown} sec...`;
            } else {
              clearInterval(timer);
              tokenDisplay.innerHTML = `Login successful!.`;
            }
            }, 1000);
          tokenDisplay.className = 'token-box success';
            // Send message to background script to store token
            chrome.runtime.sendMessage({
            action: 'storeToken',
            token: accessToken
            }, function(tokenResponse) {
            if (tokenResponse && tokenResponse.success) {
                // Hide login form and show success message
                loginForm.style.display = 'none';
                // Reload the URL in the current tab
                chrome.tabs.update({ url: 'http://localhost:8080/examcontroller/home?redir=true' });
                // If debug panel is open, refresh logs
                if (!document.getElementById('debug-panel').classList.contains('hidden')) {
                loadDebugLogs();
                }
            } else {
              showStatus('Error: ' + (tokenResponse?.error || 'Failed to store token'), 'error');
            }
            });
        } else {
          const errorMsg = response.data?.message || response.error || 'Invalid credentials';
          showStatus('Login failed: ' + errorMsg, 'error');
        }
      });
    } catch (error) {
      console.error('Login error:', error);
      showStatus('Error: ' + error.message, 'error');
    }
  });
  
  function showStatus(message, type) {
    statusMessage.textContent = message;
    statusMessage.className = type;
  }
});
