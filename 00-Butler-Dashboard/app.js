/**
 * Dela Rosa Household Command Center — v2.0 Application Controller
 * Powers Command Hub (index.html), Daily & Mail (briefing.html), and Operations Matrix (roster.html).
 * Author: Turing (@code-expert) | Design: Iris (@ui-designer) | Coordinator: Mooji
 */

(function () {
  'use strict';

  const STATUS_ENDPOINT = 'status.json';
  const INBOX_ENDPOINT = '/api/inbox';
  const INBOX_REFRESH_MS = 60000;
  const POLL_INTERVAL_SECONDS = 3;
  const DISMISSED_NOTIFICATIONS_KEY = 'estate-dashboard-dismissed-notifications';

  let lastInboxFetchAt = 0;
  let isFetchingInbox = false;
  let lastInboxData = null;
  let inboxFilterMode = 'all'; // 'all' | 'unread'

  let lastRawPayload = null;
  let lastAgents = {};
  let lastNotificationPayload = null;
  let lastNotificationData = null;
  let activeHomeDispatchTab = 'daily-bread';
  let activeDomainFilter = 'all';
  let dismissedNotificationState = { date: '', ids: [] };
  let countdownRemaining = POLL_INTERVAL_SECONDS;
  let isFetching = false;
  let isFetchingNotifications = false;
  let countdownTimer = null;

  const WORKER_ROSTER = [
    { key: 'cook', defaultName: 'Remy', defaultRole: 'Personal Cook & Kitchen Manager', domain: '01-Kitchen-and-Nutrition/', domainLabel: '01 · Kitchen', category: 'wellness', icon: '🍳' },
    { key: 'nutritionist', defaultName: 'Sage', defaultRole: 'Nutritionist & Macro Specialist', domain: '01-Kitchen-and-Nutrition/', domainLabel: '01 · Nutrition', category: 'wellness', icon: '🥗' },
    { key: 'gym-instructor', defaultName: 'Atlas', defaultRole: 'Personal Gym Instructor & Strength Coach', domain: '02-Fitness/', domainLabel: '02 · Fitness', category: 'wellness', icon: '🏋️' },
    { key: 'financial-advisor', defaultName: 'Sterling', defaultRole: 'Financial Advisor & Wealth Strategist', domain: '03-Finance/', domainLabel: '03 · Finance', category: 'finance-mail', icon: '📈' },
    { key: 'code-expert', defaultName: 'Turing', defaultRole: 'Code Expert & Lead Programmer', domain: '04-Dev-and-Design/', domainLabel: '04 · Engineering', category: 'engineering', icon: '💻' },
    { key: 'ui-designer', defaultName: 'Iris', defaultRole: 'UI/UX Designer & Visual Architect', domain: '04-Dev-and-Design/', domainLabel: '04 · UI Design', category: 'engineering', icon: '🎨' },
    { key: 'system-administrator', defaultName: 'Argus', defaultRole: 'System Administrator & Operations Lead', domain: '04-Dev-and-Design/', domainLabel: '04 · SysAdmin', category: 'engineering', icon: '🛡️' },
    { key: 'database-administrator', defaultName: 'Dexter', defaultRole: 'Database Administrator & Data Architect', domain: '04-Dev-and-Design/', domainLabel: '04 · Database', category: 'engineering', icon: '🗄️' },
    { key: 'network-administrator', defaultName: 'Nexus', defaultRole: 'Network Administrator & Connectivity Engineer', domain: '04-Dev-and-Design/', domainLabel: '04 · Network', category: 'engineering', icon: '🌐' },
    { key: 'composer', defaultName: 'Lyra', defaultRole: 'Composer & Lyricist', domain: '05-Music-Studio/', domainLabel: '05 · Music', category: 'creative', icon: '🎵' },
    { key: 'video-creator', defaultName: 'Vega', defaultRole: 'Video Creation Specialist', domain: '05-Music-Studio/', domainLabel: '05 · Video', category: 'creative', icon: '🎬' },
    { key: 'comic-creator', defaultName: 'Panel', defaultRole: 'Comic & Manhua Creator', domain: '04-Dev-and-Design/', domainLabel: '04 · Comics', category: 'creative', icon: '📚' },
    { key: 'spiritual-advisor', defaultName: 'Bodhi', defaultRole: 'Spiritual Advisor & Mindfulness Guide', domain: '06-Spiritual-Journal/', domainLabel: '06 · Spiritual', category: 'wellness', icon: '🧘' },
    { key: 'email-manager', defaultName: 'Hermes', defaultRole: 'Executive Mail Secretary & Inbox Manager', domain: '07-Inbox-and-Mail/', domainLabel: '07 · Mail', category: 'finance-mail', icon: '📬' },
    { key: 'travel-buddy', defaultName: 'Marco', defaultRole: 'Personal Travel Buddy & Culinary Navigator', domain: '08-Travel-and-Exploration/', domainLabel: '08 · Travel', category: 'wellness', icon: '🧭' },
    { key: 'domino-administrator', defaultName: 'Dorian', defaultRole: 'HCL Domino and Notes Administrator', domain: '04-Dev-and-Design/', domainLabel: '04 · Domino', category: 'engineering', icon: '🗄️' },
    { key: 'knowledge-article-author', defaultName: 'Quill', defaultRole: 'Knowledge Article Author', domain: '04-Dev-and-Design/', domainLabel: '04 · Knowledge', category: 'knowledge', icon: '✍️' },
    { key: 'knowledge-article-reviewer', defaultName: 'Verity', defaultRole: 'Knowledge Article Reviewer', domain: '04-Dev-and-Design/', domainLabel: '04 · Knowledge', category: 'knowledge', icon: '🔍' },
    { key: 'knowledge-article-publisher', defaultName: 'Scribe', defaultRole: 'Knowledge Article Publisher', domain: '04-Dev-and-Design/', domainLabel: '04 · Knowledge', category: 'knowledge', icon: '📚' }
  ];

  const SPECIALIST_ROOMS = {
    'financial-advisor': { href: 'sterling.html', label: 'Finance Room' },
    'composer': { href: 'lyra.html', label: 'Music Room' },
    'video-creator': { href: 'lyra.html', label: 'Music & Video' },
    'comic-creator': { href: 'comic-creator.html', label: 'Comic Studio' },
    'knowledge-article-author': { href: 'knowledge-team.html', label: 'Team Room' },
    'knowledge-article-reviewer': { href: 'knowledge-team.html', label: 'Team Room' },
    'knowledge-article-publisher': { href: 'knowledge-team.html', label: 'Team Room' }
  };

  function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatRelativeTime(isoString) {
    if (!isoString) return 'Unknown';
    try {
      const now = Date.now();
      const past = new Date(isoString).getTime();
      const diffSecs = Math.max(0, Math.floor((now - past) / 1000));
      if (diffSecs < 10) return 'Just now';
      if (diffSecs < 60) return `${diffSecs}s ago`;
      const diffMins = Math.floor(diffSecs / 60);
      if (diffMins < 60) return `${diffMins}m ago`;
      const diffHours = Math.floor(diffMins / 60);
      if (diffHours < 24) return `${diffHours}h ago`;
      const diffDays = Math.floor(diffHours / 24);
      return `${diffDays}d ago`;
    } catch (e) {
      return isoString;
    }
  }

  function renderStatusBadge(status) {
    const s = (status || 'idle').toLowerCase();
    if (s === 'active') {
      return `
        <span class="status-badge active">
          <span class="w-1.5 h-1.5 rounded-full bg-[#2EE59D]"></span>
          <span>ACTIVE</span>
        </span>`;
    }
    if (s === 'waiting') {
      return `
        <span class="status-badge waiting">
          <span class="w-1.5 h-1.5 rounded-full bg-[#FFB020]"></span>
          <span>WAITING</span>
        </span>`;
    }
    return `
      <span class="status-badge idle">
        <span class="w-1.5 h-1.5 rounded-full bg-[#7C8EA6]"></span>
        <span>IDLE</span>
      </span>`;
  }

  function focusWorkerIn3D(key) {
    if (!window.Estate3D) return;
    if (typeof window.Estate3D.getWidgetState === 'function' &&
        window.Estate3D.getWidgetState() === 'collapsed' &&
        typeof window.Estate3D.setWidgetState === 'function') {
      window.Estate3D.setWidgetState('floating');
    }
    if (typeof window.Estate3D.focusWorker === 'function') {
      window.Estate3D.focusWorker(key);
    }
  }

  function renderWorkerCardHtml(worker, data) {
    const name = data.name || worker.defaultName;
    const role = data.role || worker.defaultRole;
    const status = (data.status || 'idle').toLowerCase();
    const lastTask = data.last_task || 'Awaiting task allocation.';
    const timestamp = data.timestamp || '';
    const relativeTime = formatRelativeTime(timestamp);
    const searchableText = [name, role, status, lastTask, worker.domain, worker.domainLabel].join(' ');
    const room = SPECIALIST_ROOMS[worker.key];
    const roomButton = room
      ? `<a href="${room.href}" class="dashboard-action-button" aria-label="Open ${escapeHtml(name)} room">${escapeHtml(room.label)} →</a>`
      : '';

    return `
      <article class="worker-card"
               data-worker="${worker.key}"
               data-category="${worker.category}"
               data-status="${escapeHtml(status)}"
               data-search="${escapeHtml(searchableText.toLowerCase())}">
        <div class="worker-card-head">
          <div class="worker-identity">
            <div class="worker-avatar" aria-hidden="true">${worker.icon}</div>
            <div class="min-w-0">
              <h3 class="worker-name">${escapeHtml(name)}</h3>
              <p class="worker-role">${escapeHtml(role)}</p>
            </div>
          </div>
          ${renderStatusBadge(status)}
        </div>

        <div class="worker-task-well">
          <div class="worker-task-label">Latest Activity</div>
          <p class="task-box" title="${escapeHtml(lastTask)}">${escapeHtml(lastTask)}</p>
        </div>

        <div class="worker-card-footer">
          <div class="worker-meta-left">
            <span class="domain-pill" title="${escapeHtml(worker.domain)}">${escapeHtml(worker.domainLabel)}</span>
            <span class="worker-timestamp" data-timestamp-for="${worker.key}" title="${escapeHtml(timestamp)}">${relativeTime}</span>
          </div>
          <div class="worker-card-actions">
            <button type="button" class="worker-focus-btn" data-talk-agent="${worker.key}" title="Talk with ${escapeHtml(name)} in Taglish">
              🎙️ Talk
            </button>
            <button type="button" class="worker-focus-btn" data-focus-in-3d="${worker.key}" title="Focus ${escapeHtml(name)} in 3D Estate">
              3D
            </button>
            ${roomButton}
          </div>
        </div>
      </article>
    `;
  }

  function updateCounters(agents) {
    let active = 0, waiting = 0, idle = 0;
    Object.values(agents).forEach(agent => {
      const s = (agent.status || 'idle').toLowerCase();
      if (s === 'active') active++;
      else if (s === 'waiting') waiting++;
      else idle++;
    });

    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    setVal('count-active', active);
    setVal('count-waiting', waiting);
    setVal('count-idle', idle);
    setVal('kpi-active', active);
    setVal('kpi-waiting', waiting);
  }

  function updateMoojiDeck(mooji) {
    if (!mooji) return;
    const nameEl = document.getElementById('mooji-name');
    const taskEl = document.getElementById('mooji-task');
    const updatedEl = document.getElementById('mooji-updated-time');
    const badgeEl = document.getElementById('mooji-badge');

    if (nameEl) nameEl.textContent = mooji.name || 'Mooji';
    if (taskEl) taskEl.textContent = mooji.last_task || 'Supervising household operations.';
    if (updatedEl) {
      updatedEl.textContent = `Updated ${formatRelativeTime(mooji.timestamp)}`;
      updatedEl.title = mooji.timestamp || '';
    }
    if (badgeEl) {
      const s = (mooji.status || 'idle').toLowerCase();
      badgeEl.outerHTML = renderStatusBadge(s).replace('<span class="status-badge', '<span id="mooji-badge" class="status-badge');
    }
  }

  function renderSpotlightGrid(agents) {
    const spotlightEl = document.getElementById('spotlight-grid');
    if (!spotlightEl) return;

    const highlighted = WORKER_ROSTER
      .map(worker => ({ worker, data: agents[worker.key] || {} }))
      .filter(({ data }) => {
        const s = (data.status || 'idle').toLowerCase();
        return s === 'active' || s === 'waiting';
      })
      .sort((a, b) => {
        const sa = (a.data.status || '').toLowerCase() === 'active' ? 0 : 1;
        const sb = (b.data.status || '').toLowerCase() === 'active' ? 0 : 1;
        return sa - sb;
      })
      .slice(0, 6);

    if (!highlighted.length) {
      spotlightEl.innerHTML = `
        <div class="glass-panel col-span-full flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h3 class="font-display text-base font-bold text-[#F0F6FC]">All 19 specialists are currently standing by</h3>
            <p class="text-sm text-[#B4C4D8] mt-1">Open the Operations Matrix to assign tasks or step into any specialist studio.</p>
          </div>
          <a href="roster.html" class="cryo-btn cryo-btn-primary">Open Operations Matrix →</a>
        </div>`;
      return;
    }

    spotlightEl.innerHTML = highlighted.map(({ worker, data }) => renderWorkerCardHtml(worker, data)).join('');
  }

  function renderWorkersGrid(agents) {
    const gridEl = document.getElementById('workers-grid');
    if (!gridEl) return;

    const staffTotalEl = document.getElementById('staff-total-badge');
    if (staffTotalEl) staffTotalEl.textContent = `${WORKER_ROSTER.length} Specialists`;

    gridEl.innerHTML = WORKER_ROSTER.map(worker => renderWorkerCardHtml(worker, agents[worker.key] || {})).join('');
    applyWorkerFilters();
  }

  function applyWorkerFilters() {
    const gridEl = document.getElementById('workers-grid');
    if (!gridEl) return;

    const searchEl = document.getElementById('worker-search');
    const statusEl = document.getElementById('worker-status-filter');
    const summaryEl = document.getElementById('worker-results-summary');
    const emptyEl = document.getElementById('workers-empty-state');
    const cards = Array.from(gridEl.querySelectorAll('.worker-card'));
    const query = searchEl ? searchEl.value.trim().toLowerCase() : '';
    const statusFilter = statusEl ? statusEl.value : 'all';
    let visibleCount = 0;

    cards.forEach(card => {
      const matchesDomain = activeDomainFilter === 'all' || card.getAttribute('data-category') === activeDomainFilter;
      const matchesSearch = (card.getAttribute('data-search') || '').includes(query);
      const matchesStatus = statusFilter === 'all' || card.getAttribute('data-status') === statusFilter;
      const visible = matchesDomain && matchesSearch && matchesStatus;
      card.hidden = !visible;
      if (visible) visibleCount++;
    });

    if (summaryEl) {
      summaryEl.textContent = cards.length
        ? `Showing ${visibleCount} of ${cards.length} specialists.`
        : 'No specialists loaded.';
    }
    if (emptyEl) emptyEl.hidden = visibleCount !== 0 || cards.length === 0;
  }

  function setNotificationStorageWarning(message) {
    const warningEl = document.getElementById('daily-notifications-storage-warning');
    if (!warningEl) return;
    warningEl.textContent = message;
    warningEl.hidden = !message;
  }

  function loadDismissedNotifications() {
    try {
      const saved = window.localStorage.getItem(DISMISSED_NOTIFICATIONS_KEY);
      if (!saved) return;
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed.date === 'string' && Array.isArray(parsed.ids) &&
          parsed.ids.every(id => typeof id === 'string')) {
        dismissedNotificationState = {
          date: parsed.date,
          ids: Array.from(new Set(parsed.ids))
        };
      }
    } catch (error) {
      console.warn('Could not load cleared notification previews:', error.message);
      setNotificationStorageWarning('Your browser could not restore saved preview settings.');
    }
  }

  function saveDismissedNotifications() {
    try {
      window.localStorage.setItem(DISMISSED_NOTIFICATIONS_KEY, JSON.stringify(dismissedNotificationState));
      setNotificationStorageWarning('');
    } catch (error) {
      console.warn('Could not save cleared notification previews:', error.message);
      setNotificationStorageWarning('Your browser could not save this change.');
    }
  }

  function renderNotificationDetails(notification) {
    if (notification.kind === 'daily-bread') {
      return `
        <blockquote class="notification-verse">
          <p>“${escapeHtml(notification.verse)}”</p>
          <cite>${escapeHtml(notification.reference)} · ${escapeHtml(notification.translation)}</cite>
        </blockquote>
        <div class="notification-detail-block">
          <h4>Today’s reflection</h4>
          <p>${escapeHtml(notification.homily)}</p>
        </div>`;
    }

    if (notification.kind === 'daily-food') {
      const meals = Array.isArray(notification.meals) ? notification.meals : [];
      return `
        <div class="notification-meal-list">
          ${meals.map(meal => `
            <div class="notification-meal">
              <span>${escapeHtml(meal.label)}</span>
              <p>${escapeHtml(meal.text)}</p>
            </div>`).join('')}
        </div>
        <p class="notification-note">${escapeHtml(notification.note)}</p>`;
    }

    if (notification.kind === 'daily-exercise') {
      const routine = Array.isArray(notification.routine) ? notification.routine : [];
      return `
        <div class="notification-duration"><span>Duration</span><strong>${escapeHtml(notification.duration)}</strong></div>
        <div class="notification-detail-block">
          <h4>Warm-up</h4>
          <p>${escapeHtml(notification.warmup)}</p>
        </div>
        <div class="notification-detail-block">
          <h4>Routine</h4>
          <ol>${routine.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ol>
        </div>
        <div class="notification-detail-block">
          <h4>Cool-down</h4>
          <p>${escapeHtml(notification.cooldown)}</p>
        </div>
        <p class="notification-note">${escapeHtml(notification.note)}</p>`;
    }

    return '';
  }

  function renderNotificationCard(notification) {
    const status = (notification.status || 'ready').toLowerCase();
    return `
      <article class="daily-notification-card notification-${escapeHtml(notification.kind)}" data-notification-id="${escapeHtml(notification.id)}">
        <div class="notification-card-heading">
          <div class="notification-agent">
            <span class="notification-agent-icon">${escapeHtml(notification.icon)}</span>
            <div>
              <p>${escapeHtml(notification.source)} <span>· ${escapeHtml(notification.role)}</span></p>
              <span class="notification-category">${escapeHtml(notification.kind.replace('daily-', '').replace('-', ' '))}</span>
            </div>
          </div>
          <div class="notification-card-actions">
            <span class="notification-state ${status === 'ready' ? 'ready' : ''}">${escapeHtml(status)}</span>
            <button type="button" class="notification-dismiss-button" data-dismiss-notification="${escapeHtml(notification.id)}" aria-label="Clear ${escapeHtml(notification.title)} preview" title="Clear this preview">×</button>
          </div>
        </div>
        <h3>${escapeHtml(notification.title)}</h3>
        <p class="notification-summary">${escapeHtml(notification.summary)}</p>
        ${renderNotificationDetails(notification)}
      </article>`;
  }

  function renderHomeDispatchPreview(data) {
    const kpiVal = document.getElementById('kpi-dispatch-status');
    const kpiDate = document.getElementById('kpi-dispatch-date');
    const cardEl = document.getElementById('home-dispatch-card');
    if (!data || !Array.isArray(data.notifications)) return;

    const readyCount = data.notifications.filter(n => (n.status || 'ready').toLowerCase() === 'ready').length;
    if (kpiVal) kpiVal.textContent = `${readyCount} / ${data.notifications.length}`;
    if (kpiDate && data.date) kpiDate.textContent = data.date;

    if (!cardEl) return;
    const activeItem = data.notifications.find(n => n.kind === activeHomeDispatchTab) || data.notifications[0];
    if (!activeItem) {
      cardEl.innerHTML = '<p class="text-sm text-[#B4C4D8]">No dispatch items available yet.</p>';
      return;
    }

    let bodyHtml = '';
    if (activeItem.kind === 'daily-bread') {
      bodyHtml = `
        <div>
          <h3 class="preview-dispatch-title">“${escapeHtml(activeItem.verse)}”</h3>
          <p class="preview-dispatch-copy">${escapeHtml(activeItem.homily)}</p>
        </div>
        <div class="preview-dispatch-meta">
          <span>${escapeHtml(activeItem.reference)} · ${escapeHtml(activeItem.translation)}</span>
          <span>By ${escapeHtml(activeItem.source)}</span>
        </div>`;
    } else if (activeItem.kind === 'daily-food') {
      const meals = Array.isArray(activeItem.meals) ? activeItem.meals.slice(0, 3) : [];
      bodyHtml = `
        <div>
          <h3 class="preview-dispatch-title">${escapeHtml(activeItem.title)}</h3>
          <p class="preview-dispatch-copy">${meals.map(m => `<strong>${escapeHtml(m.label)}:</strong> ${escapeHtml(m.text)}`).join(' · ')}</p>
        </div>
        <div class="preview-dispatch-meta">
          <span>${activeItem.meals ? activeItem.meals.length : 0} meals planned</span>
          <span>By ${escapeHtml(activeItem.source)}</span>
        </div>`;
    } else {
      bodyHtml = `
        <div>
          <h3 class="preview-dispatch-title">${escapeHtml(activeItem.title)}</h3>
          <p class="preview-dispatch-copy">${escapeHtml(activeItem.summary)} Warm-up: ${escapeHtml(activeItem.warmup || '')}</p>
        </div>
        <div class="preview-dispatch-meta">
          <span>Duration: ${escapeHtml(activeItem.duration || 'N/A')}</span>
          <span>By ${escapeHtml(activeItem.source)}</span>
        </div>`;
    }

    cardEl.innerHTML = bodyHtml;
  }

  function renderDailyNotifications(data) {
    renderHomeDispatchPreview(data);

    const gridEl = document.getElementById('daily-notifications-grid');
    if (!gridEl) return;

    if (!data || !Array.isArray(data.notifications)) {
      throw new Error('The daily notification feed must contain a notifications list.');
    }

    const dateEl = document.getElementById('daily-notifications-date');
    const countEl = document.getElementById('daily-notifications-count');
    const updatedEl = document.getElementById('daily-notifications-updated');
    const errorEl = document.getElementById('daily-notifications-error');

    const currentDate = data.date || 'Daily briefing';
    if (dismissedNotificationState.date !== currentDate) {
      dismissedNotificationState = { date: currentDate, ids: [] };
    }

    const dismissedIds = new Set(dismissedNotificationState.ids);
    const visibleNotifications = data.notifications.filter(n => !dismissedIds.has(n.id));
    const hiddenCount = data.notifications.length - visibleNotifications.length;
    const clearButton = document.getElementById('btn-clear-notifications');
    const restoreButton = document.getElementById('btn-restore-notifications');

    if (dateEl) dateEl.textContent = currentDate;
    if (countEl) {
      countEl.textContent = hiddenCount
        ? `${visibleNotifications.length} visible · ${hiddenCount} cleared`
        : `${visibleNotifications.length} ${visibleNotifications.length === 1 ? 'update' : 'updates'} ready`;
    }
    if (updatedEl) updatedEl.textContent = data.updated_at ? `Updated ${formatRelativeTime(data.updated_at)}` : '';
    if (clearButton) clearButton.disabled = visibleNotifications.length === 0;
    if (restoreButton) restoreButton.hidden = hiddenCount === 0;
    gridEl.innerHTML = visibleNotifications.length
      ? visibleNotifications.map(renderNotificationCard).join('')
      : data.notifications.length
        ? '<p class="notification-loading">All previews are cleared. Use Restore previews to show them again.</p>'
        : '<p class="notification-loading">No daily notifications are available yet.</p>';
    if (errorEl) {
      errorEl.hidden = true;
      errorEl.textContent = '';
    }
  }

  function dismissDailyNotification(notificationId) {
    if (!lastNotificationData) return;
    const currentDate = lastNotificationData.date || 'Daily briefing';
    if (dismissedNotificationState.date !== currentDate) {
      dismissedNotificationState = { date: currentDate, ids: [] };
    }
    const currentIds = lastNotificationData.notifications.map(n => n.id);
    const dismissedIds = new Set(dismissedNotificationState.ids);
    const idsToDismiss = notificationId
      ? currentIds.filter(id => id === notificationId)
      : currentIds.filter(id => !dismissedIds.has(id));
    if (!idsToDismiss.length) return;
    idsToDismiss.forEach(id => dismissedIds.add(id));
    dismissedNotificationState.ids = Array.from(dismissedIds);
    saveDismissedNotifications();
    renderDailyNotifications(lastNotificationData);
  }

  function restoreDailyNotifications() {
    if (!lastNotificationData || !dismissedNotificationState.ids.length) return;
    dismissedNotificationState = { date: lastNotificationData.date || 'Daily briefing', ids: [] };
    saveDismissedNotifications();
    renderDailyNotifications(lastNotificationData);
  }

  async function fetchDailyNotifications() {
    if (isFetchingNotifications) return;
    isFetchingNotifications = true;
    const errorEl = document.getElementById('daily-notifications-error');
    try {
      const response = await fetch(`daily-notifications.json?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' }
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      if (text !== lastNotificationPayload) {
        const data = JSON.parse(text);
        lastNotificationData = data;
        renderDailyNotifications(data);
        lastNotificationPayload = text;
      }
    } catch (err) {
      console.warn('Daily notification poll warning:', err.message);
      if (errorEl) {
        errorEl.textContent = `Daily previews could not be loaded: ${err.message}`;
        errorEl.hidden = false;
      }
    } finally {
      isFetchingNotifications = false;
    }
  }

  function renderInboxItemsHtml(messages) {
    return messages.map(message => `
      <li class="inbox-item">
        <span class="inbox-dot ${message.unread ? '' : 'is-read'}" aria-hidden="true"></span>
        <span class="inbox-body">
          <span class="inbox-from">${escapeHtml(message.from || 'Unknown sender')}</span>
          <span class="inbox-subject">${escapeHtml(message.subject || '(no subject)')}</span>
        </span>
        <span class="inbox-time">${message.date ? escapeHtml(formatRelativeTime(message.date)) : ''}</span>
      </li>
    `).join('');
  }

  function renderInbox(data) {
    lastInboxData = data;
    const ok = data && data.status === 'ok';

    // Update Command Hub KPI & Snapshot
    const kpiMail = document.getElementById('kpi-unread-mail');
    const kpiMailSub = document.getElementById('kpi-mail-sub');
    if (kpiMail) kpiMail.textContent = ok ? String(data.unread) : '—';
    if (kpiMailSub) kpiMailSub.textContent = ok ? `${data.total} messages scanned` : 'Gmail bridge offline';

    const homeStatus = document.getElementById('home-inbox-status');
    const homeList = document.getElementById('home-inbox-list');
    if (homeStatus) {
      homeStatus.textContent = ok
        ? `${data.unread} unread · ${data.account}`
        : (data && data.message) || 'Gmail bridge not connected.';
    }
    if (homeList) {
      const msgs = (data && Array.isArray(data.messages)) ? data.messages.slice(0, 4) : [];
      homeList.innerHTML = msgs.length
        ? renderInboxItemsHtml(msgs)
        : '<li class="notification-loading">No messages to show yet.</li>';
    }

    // Update Full Briefing Inbox Panel
    const subtitleEl = document.getElementById('inbox-subtitle');
    const countEl = document.getElementById('inbox-count');
    const updatedEl = document.getElementById('inbox-updated');
    const listEl = document.getElementById('inbox-list');
    const errorEl = document.getElementById('inbox-error');
    if (!listEl) return;

    if (countEl) {
      countEl.textContent = ok ? `${data.unread} unread · ${data.total} total` : 'Not connected';
    }
    if (subtitleEl) {
      subtitleEl.textContent = ok
        ? `Signed in as ${data.account} · read-only`
        : (data && data.message) || 'Gmail is not reachable right now.';
    }
    if (updatedEl) {
      updatedEl.textContent = data && data.updated_at ? `Updated ${formatRelativeTime(data.updated_at)}` : '';
    }
    if (errorEl) {
      errorEl.hidden = ok;
      errorEl.textContent = ok ? '' : ((data && data.message) || 'Inbox unavailable.');
    }

    const searchInput = document.getElementById('inbox-search');
    const query = searchInput ? searchInput.value.trim().toLowerCase() : '';
    let messages = (data && Array.isArray(data.messages)) ? data.messages : [];
    if (inboxFilterMode === 'unread') {
      messages = messages.filter(m => Boolean(m.unread));
    }
    if (query) {
      messages = messages.filter(m =>
        (m.from || '').toLowerCase().includes(query) ||
        (m.subject || '').toLowerCase().includes(query)
      );
    }

    listEl.innerHTML = messages.length
      ? renderInboxItemsHtml(messages)
      : '<li class="notification-loading">No messages match this view.</li>';
  }

  async function fetchInbox(force = false) {
    const now = Date.now();
    if (!force && (isFetchingInbox || now - lastInboxFetchAt < INBOX_REFRESH_MS)) return;
    isFetchingInbox = true;

    const errorEl = document.getElementById('inbox-error');
    try {
      const response = await fetch(`${INBOX_ENDPOINT}?refresh=${force ? 1 : 0}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' }
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      lastInboxFetchAt = now;
      renderInbox(data);
    } catch (err) {
      if (errorEl) {
        errorEl.textContent = `Inbox unavailable: ${err.message}`;
        errorEl.hidden = false;
      }
      const homeStatus = document.getElementById('home-inbox-status');
      const homeList = document.getElementById('home-inbox-list');
      if (homeStatus) homeStatus.textContent = `Inbox unavailable (${err.message})`;
      if (homeList) homeList.innerHTML = '<li class="notification-loading">Could not reach /api/inbox.</li>';
    } finally {
      isFetchingInbox = false;
    }
  }

  async function fetchStatus(isManual = false) {
    if (isFetching) return;
    isFetching = true;

    const syncIcon = document.getElementById('sync-icon');
    const connectionPill = document.getElementById('connection-pill');
    if (isManual && syncIcon) {
      syncIcon.classList.add('spin-active');
      setTimeout(() => syncIcon.classList.remove('spin-active'), 800);
    }

    try {
      const response = await fetch(`${STATUS_ENDPOINT}?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' }
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();

      if (text !== lastRawPayload) {
        lastRawPayload = text;
        const data = JSON.parse(text);
        const agents = data.agents || {};
        lastAgents = agents;

        updateCounters(agents);
        updateMoojiDeck(agents.mooji);
        renderSpotlightGrid(agents);
        renderWorkersGrid(agents);

        if (window.Estate3D && typeof window.Estate3D.updateAgents === 'function') {
          window.Estate3D.updateAgents(agents);
        }
      } else {
        // Fast path: refresh relative timestamps
        if (lastAgents.mooji) {
          const updatedEl = document.getElementById('mooji-updated-time');
          if (updatedEl) updatedEl.textContent = `Updated ${formatRelativeTime(lastAgents.mooji.timestamp)}`;
        }
        document.querySelectorAll('[data-timestamp-for]').forEach(span => {
          const key = span.getAttribute('data-timestamp-for');
          const agent = lastAgents[key];
          if (agent && agent.timestamp) {
            span.textContent = formatRelativeTime(agent.timestamp);
          }
        });
      }

      if (connectionPill) {
        connectionPill.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-[#2EE59D]"></span><span>Online</span>';
        connectionPill.className = 'inline-flex items-center gap-1.5 text-[#2EE59D]';
      }
    } catch (err) {
      console.warn('Status poll warning:', err.message);
      if (connectionPill) {
        connectionPill.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-[#FFB020]"></span><span>Retrying…</span>';
        connectionPill.className = 'inline-flex items-center gap-1.5 text-[#FFB020]';
      }
    } finally {
      isFetching = false;
      countdownRemaining = POLL_INTERVAL_SECONDS;
      updateCountdownDisplay();
    }
  }

  function updateCountdownDisplay() {
    const el = document.getElementById('sync-seconds');
    if (el) el.textContent = countdownRemaining;
  }

  function startCountdownTimer() {
    if (countdownTimer) clearInterval(countdownTimer);
    countdownTimer = setInterval(() => {
      countdownRemaining = Math.max(0, countdownRemaining - 1);
      updateCountdownDisplay();
      if (countdownRemaining === 0) {
        fetchStatus(false);
        fetchDailyNotifications();
        fetchInbox(false);
      }
    }, 1000);
  }

  function applyQueryFiltersOnRoster() {
    const statusSelect = document.getElementById('worker-status-filter');
    if (!statusSelect) return;
    const params = new URLSearchParams(window.location.search);
    const statusParam = params.get('status');
    if (statusParam && ['all', 'active', 'waiting', 'idle'].includes(statusParam.toLowerCase())) {
      statusSelect.value = statusParam.toLowerCase();
    }
  }

  function init() {
    loadDismissedNotifications();
    applyQueryFiltersOnRoster();

    const syncBtn = document.getElementById('btn-manual-sync');
    if (syncBtn) {
      syncBtn.addEventListener('click', () => {
        countdownRemaining = POLL_INTERVAL_SECONDS;
        fetchStatus(true);
        fetchDailyNotifications();
        fetchInbox(true);
      });
    }

    const hubOpen3dBtn = document.getElementById('btn-hub-open-3d');
    if (hubOpen3dBtn) {
      hubOpen3dBtn.addEventListener('click', () => {
        if (!window.Estate3D || typeof window.Estate3D.setWidgetState !== 'function') return;
        const cur = window.Estate3D.getWidgetState ? window.Estate3D.getWidgetState() : 'collapsed';
        window.Estate3D.setWidgetState(cur === 'collapsed' ? 'floating' : 'collapsed');
      });
    }

    // Home dispatch preview tabs
    document.querySelectorAll('[data-dispatch-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        activeHomeDispatchTab = btn.getAttribute('data-dispatch-tab');
        document.querySelectorAll('[data-dispatch-tab]').forEach(b => {
          const active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', String(active));
        });
        if (lastNotificationData) renderHomeDispatchPreview(lastNotificationData);
      });
    });

    const homeInboxRefresh = document.getElementById('btn-home-inbox-refresh');
    if (homeInboxRefresh) homeInboxRefresh.addEventListener('click', () => fetchInbox(true));

    const inboxRefreshBtn = document.getElementById('btn-inbox-refresh');
    if (inboxRefreshBtn) inboxRefreshBtn.addEventListener('click', () => fetchInbox(true));

    document.querySelectorAll('[data-inbox-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        inboxFilterMode = btn.getAttribute('data-inbox-filter') || 'all';
        document.querySelectorAll('[data-inbox-filter]').forEach(b => b.classList.toggle('is-active', b === btn));
        if (lastInboxData) renderInbox(lastInboxData);
      });
    });

    const inboxSearch = document.getElementById('inbox-search');
    if (inboxSearch) {
      inboxSearch.addEventListener('input', () => {
        if (lastInboxData) renderInbox(lastInboxData);
      });
    }

    const clearNotificationsBtn = document.getElementById('btn-clear-notifications');
    if (clearNotificationsBtn) clearNotificationsBtn.addEventListener('click', () => dismissDailyNotification(null));

    const restoreNotificationsBtn = document.getElementById('btn-restore-notifications');
    if (restoreNotificationsBtn) restoreNotificationsBtn.addEventListener('click', restoreDailyNotifications);

    const notificationsGrid = document.getElementById('daily-notifications-grid');
    if (notificationsGrid) {
      notificationsGrid.addEventListener('click', event => {
        const dismissButton = event.target.closest('[data-dismiss-notification]');
        if (dismissButton) dismissDailyNotification(dismissButton.getAttribute('data-dismiss-notification'));
      });
    }

    // Roster domain tabs & filters
    document.querySelectorAll('[data-domain-filter]').forEach(tab => {
      tab.addEventListener('click', () => {
        activeDomainFilter = tab.getAttribute('data-domain-filter') || 'all';
        document.querySelectorAll('[data-domain-filter]').forEach(t => t.classList.toggle('is-active', t === tab));
        applyWorkerFilters();
      });
    });

    const workerSearch = document.getElementById('worker-search');
    if (workerSearch) workerSearch.addEventListener('input', applyWorkerFilters);

    const workerStatusFilter = document.getElementById('worker-status-filter');
    if (workerStatusFilter) workerStatusFilter.addEventListener('change', applyWorkerFilters);

    const resetWorkerFiltersBtn = document.getElementById('btn-reset-worker-filters');
    if (resetWorkerFiltersBtn) {
      resetWorkerFiltersBtn.addEventListener('click', () => {
        activeDomainFilter = 'all';
        document.querySelectorAll('[data-domain-filter]').forEach(t => {
          t.classList.toggle('is-active', t.getAttribute('data-domain-filter') === 'all');
        });
        if (workerSearch) workerSearch.value = '';
        if (workerStatusFilter) workerStatusFilter.value = 'all';
        applyWorkerFilters();
        if (workerSearch) workerSearch.focus();
      });
    }

    // Delegate Talk, Focus 3D button and card clicks on both Spotlight & Roster grids
    document.addEventListener('click', event => {
      const talkBtn = event.target.closest('[data-talk-agent]');
      if (talkBtn) {
        event.stopPropagation();
        const agentKey = talkBtn.getAttribute('data-talk-agent');
        if (window.EstateVoice && typeof window.EstateVoice.focusAgent === 'function') {
          window.EstateVoice.focusAgent(agentKey, true);
        } else {
          window.location.href = `voice.html?agent=${encodeURIComponent(agentKey)}`;
        }
        return;
      }
      const focusBtn = event.target.closest('[data-focus-in-3d]');
      if (focusBtn) {
        event.stopPropagation();
        focusWorkerIn3D(focusBtn.getAttribute('data-focus-in-3d'));
        return;
      }
      if (event.target.closest('a, button')) return;
      const card = event.target.closest('.worker-card');
      if (card) {
        focusWorkerIn3D(card.getAttribute('data-worker'));
      }
    });

    fetchStatus(false);
    fetchDailyNotifications();
    fetchInbox(true);
    startCountdownTimer();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
