/**
 * Dela Rosa Household Command Center — Shared Cryo-Luxe Navigation & 3D Floating Shell
 * Renders the unified topbar, mobile nav, Rooms dropdown, live clock, and floating 3D Estate mount.
 */
(function () {
  'use strict';

  const pageId = document.body.getAttribute('data-page') || 'hub';
  const showSync = document.body.getAttribute('data-show-sync') === 'true';
  const enableEstate3D = document.body.getAttribute('data-estate3d') === 'true';

  const ICONS = {
    crest: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L3 7v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V7l-9-5z"/><path d="M12 6l3 6-3 3-3-3 3-6z"/></svg>',
    hub: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/></svg>',
    briefing: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"/><path d="m22 8-10 6L2 8"/></svg>',
    roster: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="6" r="2"/><circle cx="12" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="6" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="18" cy="12" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="12" cy="18" r="2"/><circle cx="18" cy="18" r="2"/></svg>',
    voice: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>',
    rooms: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M13 4h3a2 2 0 0 1 2 2v14"/><path d="M2 20h20"/><path d="M13 20V4a1 1 0 0 0-1.3-.95l-6 2A1 1 0 0 0 5 6v14"/><path d="M9 12h.01"/></svg>',
    sync: '<svg id="sync-icon" class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2"/></svg>',
    expand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>',
    collapse: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/><path d="M5 19h14"/></svg>'
  };

  const ROOMS = [
    { id: 'sterling', href: 'sterling.html', icon: '📈', title: 'Sterling · Finance Room', sub: 'Budget, debt & wealth strategy' },
    { id: 'lyra', href: 'lyra.html', icon: '🎵', title: 'Lyra & Vega · Studio', sub: 'Music, video & visual assets' },
    { id: 'comic-creator', href: 'comic-creator.html', icon: '📚', title: 'Panel · Comic Studio', sub: 'Series bible & manhua scripts' },
    { id: 'knowledge-team', href: 'knowledge-team.html', icon: '✍️', title: 'Knowledge Team', sub: 'Author, review & publish' }
  ];

  const isRoomPage = ROOMS.some(r => r.id === pageId);

  function renderAmbientBackdrop() {
    if (document.querySelector('.ambient-backdrop')) return;
    const div = document.createElement('div');
    div.className = 'ambient-backdrop';
    div.setAttribute('aria-hidden', 'true');
    div.innerHTML = [
      '<div class="cryo-grid-bg"></div>',
      '<div class="ambient-glow ambient-glow-cyan"></div>',
      '<div class="ambient-glow ambient-glow-violet"></div>',
      '<div class="ambient-glow ambient-glow-emerald"></div>'
    ].join('');
    document.body.prepend(div);
  }

  function renderTopbar() {
    const mount = document.getElementById('shell-topbar');
    if (!mount) return;

    const roomsListHtml = ROOMS.map(r => `
      <a href="${r.href}" class="rooms-dropdown-item ${pageId === r.id ? 'is-active' : ''}">
        <span class="rooms-dropdown-icon" aria-hidden="true">${r.icon}</span>
        <span class="rooms-dropdown-text">
          <strong>${r.title}</strong>
          <small>${r.sub}</small>
        </span>
      </a>
    `).join('');

    const syncHtml = showSync
      ? `<button id="btn-manual-sync" type="button" class="cryo-btn" title="Refresh status, dispatch, and mail">
           ${ICONS.sync}
           <span class="hidden sm:inline">Sync</span>
           <span id="countdown-label" class="font-mono text-[11px] text-[#7C8EA6]">(<span id="sync-seconds">3</span>s)</span>
         </button>`
      : `<a href="index.html" class="cryo-btn">← Command Hub</a>`;

    mount.innerHTML = `
      <header id="command-topbar" class="command-topbar">
        <div class="command-topbar-inner">
          <a href="index.html" class="brand-cluster">
            <span class="brand-crest" aria-hidden="true">
              ${ICONS.crest}
              <span class="brand-live-dot"></span>
            </span>
            <span>
              <span class="brand-title-row">
                <span class="brand-name">Dela Rosa</span>
                <span class="brand-version-pill">Estate OS v2</span>
              </span>
              <span class="brand-subtitle">Household Command Center</span>
            </span>
          </a>

          <nav class="nav-pill-track" aria-label="Primary navigation">
            <a href="index.html" class="nav-pill-link ${pageId === 'hub' ? 'is-active' : ''}">
              ${ICONS.hub}
              <span>Command Hub</span>
            </a>
            <a href="briefing.html" class="nav-pill-link ${pageId === 'briefing' ? 'is-active' : ''}">
              ${ICONS.briefing}
              <span>Daily &amp; Mail</span>
            </a>
            <a href="roster.html" class="nav-pill-link ${pageId === 'roster' ? 'is-active' : ''}">
              ${ICONS.roster}
              <span>Operations</span>
              <span class="nav-pill-count">19</span>
            </a>
            <a href="voice.html" class="nav-pill-link ${pageId === 'voice' ? 'is-active' : ''}">
              ${ICONS.voice}
              <span>Voice Hub</span>
            </a>
            <div class="nav-rooms-wrapper">
              <button id="btn-rooms-menu" type="button" class="nav-pill-link ${isRoomPage ? 'is-active' : ''}" aria-expanded="false" aria-haspopup="true" aria-controls="rooms-dropdown-menu">
                ${ICONS.rooms}
                <span>Rooms</span>
                <span aria-hidden="true">▾</span>
              </button>
              <div id="rooms-dropdown-menu" class="rooms-dropdown" hidden role="menu">
                <div class="rooms-dropdown-header">Specialist Studios</div>
                ${roomsListHtml}
              </div>
            </div>
          </nav>

          <div class="topbar-right">
            <div class="telemetry-led-strip" title="Active / Waiting / Idle staff counts">
              <span class="led-stat active"><span class="led-dot active"></span><span id="count-active">--</span></span>
              <span class="led-stat waiting"><span class="led-dot waiting"></span><span id="count-waiting">--</span></span>
              <span class="led-stat idle"><span class="led-dot idle"></span><span id="count-idle">--</span></span>
            </div>

            <div class="clock-readout hidden md:block">
              <div id="live-clock" class="clock-time">--:--:-- --</div>
              <div id="live-date" class="clock-date">Loading...</div>
            </div>

            ${syncHtml}
          </div>
        </div>
      </header>

      <nav class="mobile-bottom-nav" aria-label="Mobile navigation">
        <a href="index.html" class="mobile-nav-item ${pageId === 'hub' ? 'is-active' : ''}">
          ${ICONS.hub}
          <span>Hub</span>
        </a>
        <a href="briefing.html" class="mobile-nav-item ${pageId === 'briefing' ? 'is-active' : ''}">
          ${ICONS.briefing}
          <span>Daily &amp; Mail</span>
        </a>
        <a href="roster.html" class="mobile-nav-item ${pageId === 'roster' ? 'is-active' : ''}">
          ${ICONS.roster}
          <span>Roster</span>
        </a>
        <a href="voice.html" class="mobile-nav-item ${pageId === 'voice' ? 'is-active' : ''}">
          ${ICONS.voice}
          <span>Voice</span>
        </a>
        <button id="btn-mobile-rooms" type="button" class="mobile-nav-item ${isRoomPage ? 'is-active' : ''}">
          ${ICONS.rooms}
          <span>Rooms</span>
        </button>
      </nav>
    `;
  }

  function renderFloatingEstate3D() {
    if (!enableEstate3D) return;
    const mount = document.getElementById('shell-estate3d');
    if (!mount) return;

    mount.innerHTML = `
      <div id="estate-3d-backdrop" class="estate-3d-backdrop" hidden></div>
      <aside id="estate-3d-floating" class="estate-3d-floating" data-estate-state="floating" aria-label="3D Living Estate Mansion">
        <div class="estate-pill-bar">
          <button id="btn-estate-open-floating" type="button" class="estate-pill-trigger" title="Open Floating 3D Estate">
            <span class="estate-live-orb" aria-hidden="true"></span>
            <span class="estate-pill-title">3D Estate</span>
            <span id="estate-pill-active" class="estate-pill-badge">-- Live</span>
            <span id="estate-pill-target" class="estate-pill-target">Overview</span>
          </button>
          <button id="btn-estate-pill-expand" type="button" class="estate-icon-btn" title="Expand to Theater View" aria-label="Expand 3D Estate to Theater View">
            ${ICONS.expand}
          </button>
        </div>

        <div id="estate-3d-wrapper" class="estate-window-shell">
          <header id="estate-drag-handle" class="estate-window-hud" title="Drag to move floating mansion • Double-click to expand">
            <div class="estate-hud-left">
              <span class="estate-live-orb" aria-hidden="true"></span>
              <span class="estate-hud-title">3D Estate</span>
              <span class="estate-hud-sep" aria-hidden="true">·</span>
              <span id="hud-target-name" class="estate-hud-target">Full Estate Overview</span>
            </div>
            <div class="estate-hud-controls">
              <label class="sr-only" for="estate-focus-select">Focus specialist in 3D</label>
              <select id="estate-focus-select" class="estate-hud-select">
                <option value="all">🏛️ Full Estate</option>
                <optgroup label="Executive">
                  <option value="mooji">👑 Mooji</option>
                </optgroup>
                <optgroup label="Home &amp; Wellness">
                  <option value="cook">🍳 Remy</option>
                  <option value="nutritionist">🥗 Sage</option>
                  <option value="gym-instructor">🏋️ Atlas</option>
                  <option value="spiritual-advisor">🧘 Bodhi</option>
                  <option value="travel-buddy">🧭 Marco</option>
                </optgroup>
                <optgroup label="Finance &amp; Comms">
                  <option value="financial-advisor">📈 Sterling</option>
                  <option value="email-manager">📬 Hermes</option>
                </optgroup>
                <optgroup label="Engineering &amp; Ops">
                  <option value="code-expert">💻 Turing</option>
                  <option value="ui-designer">🎨 Iris</option>
                  <option value="system-administrator">🛡️ Argus</option>
                  <option value="database-administrator">🗄️ Dexter</option>
                  <option value="network-administrator">🌐 Nexus</option>
                  <option value="domino-administrator">🗄️ Dorian</option>
                </optgroup>
                <optgroup label="Creative &amp; Knowledge">
                  <option value="composer">🎵 Lyra</option>
                  <option value="video-creator">🎬 Vega</option>
                  <option value="comic-creator">📚 Panel</option>
                  <option value="knowledge-article-author">✍️ Quill</option>
                  <option value="knowledge-article-reviewer">🔍 Verity</option>
                  <option value="knowledge-article-publisher">📚 Scribe</option>
                </optgroup>
              </select>
              <button id="btn-toggle-lighting" type="button" class="estate-hud-btn" title="Cycle Lighting">🌙 Night</button>
              <button id="btn-estate-toggle-expand" type="button" class="estate-icon-btn" title="Expand to Theater Mode" aria-label="Expand to Theater Mode">
                ${ICONS.expand}
              </button>
              <button id="btn-estate-collapse" type="button" class="estate-icon-btn" title="Collapse to dock" aria-label="Collapse 3D Estate">
                ${ICONS.collapse}
              </button>
            </div>
          </header>

          <div class="estate-theater-rail" aria-label="Quick specialist focus">
            <button type="button" class="estate-rail-chip is-active" data-focus-worker="all">🏛️ Overview</button>
            <button type="button" class="estate-rail-chip" data-focus-worker="mooji">👑 Mooji</button>
            <button type="button" class="estate-rail-chip" data-focus-worker="cook">🍳 Remy</button>
            <button type="button" class="estate-rail-chip" data-focus-worker="nutritionist">🥗 Sage</button>
            <button type="button" class="estate-rail-chip" data-focus-worker="gym-instructor">🏋️ Atlas</button>
            <button type="button" class="estate-rail-chip" data-focus-worker="spiritual-advisor">🧘 Bodhi</button>
            <button type="button" class="estate-rail-chip" data-focus-worker="financial-advisor">📈 Sterling</button>
            <button type="button" class="estate-rail-chip" data-focus-worker="email-manager">📬 Hermes</button>
            <button type="button" class="estate-rail-chip" data-focus-worker="code-expert">💻 Turing</button>
            <button type="button" class="estate-rail-chip" data-focus-worker="ui-designer">🎨 Iris</button>
            <button type="button" class="estate-rail-chip" data-focus-worker="system-administrator">🛡️ Argus</button>
            <button type="button" class="estate-rail-chip" data-focus-worker="composer">🎵 Lyra</button>
            <button type="button" class="estate-rail-chip" data-focus-worker="comic-creator">📚 Panel</button>
            <button type="button" class="estate-rail-chip" data-focus-worker="travel-buddy">🧭 Marco</button>
          </div>

          <div id="estate-3d-container" class="estate-3d-canvas-host">
            <div class="estate-orbit-hint">
              Left-drag: Orbit · Right-drag: Pan · Scroll: Zoom · Click agent: Focus
            </div>
          </div>
        </div>
      </aside>
    `;
  }

  function wireShellInteractions() {
    const roomsBtn = document.getElementById('btn-rooms-menu');
    const mobileRoomsBtn = document.getElementById('btn-mobile-rooms');
    const dropdown = document.getElementById('rooms-dropdown-menu');

    function setDropdown(open) {
      if (!dropdown) return;
      dropdown.hidden = !open;
      if (roomsBtn) roomsBtn.setAttribute('aria-expanded', String(open));
    }

    if (roomsBtn && dropdown) {
      roomsBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        setDropdown(dropdown.hidden);
      });
    }

    if (mobileRoomsBtn && dropdown) {
      mobileRoomsBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (dropdown.hidden) {
          dropdown.style.position = 'fixed';
          dropdown.style.bottom = '4.5rem';
          dropdown.style.right = '0.75rem';
          dropdown.style.top = 'auto';
          setDropdown(true);
        } else {
          setDropdown(false);
        }
      });
    }

    document.addEventListener('click', (e) => {
      if (dropdown && !dropdown.hidden && !e.target.closest('.nav-rooms-wrapper') && !e.target.closest('#btn-mobile-rooms')) {
        setDropdown(false);
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && dropdown && !dropdown.hidden) {
        setDropdown(false);
      }
    });

    // Live clock fallback on all pages (even specialist rooms without app.js)
    function tickClock() {
      const clockEl = document.getElementById('live-clock');
      const dateEl = document.getElementById('live-date');
      if (!clockEl || !dateEl) return;
      const now = new Date();
      clockEl.textContent = now.toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true
      });
      dateEl.textContent = now.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      });
    }
    tickClock();
    setInterval(tickClock, 1000);

    // Lightweight status counter fetch for specialist rooms that don't load app.js
    if (!showSync) {
      fetch(`status.json?t=${Date.now()}`, { cache: 'no-store' })
        .then(r => (r.ok ? r.json() : null))
        .then(data => {
          if (!data || !data.agents) return;
          let active = 0, waiting = 0, idle = 0;
          Object.values(data.agents).forEach(agent => {
            const s = (agent.status || 'idle').toLowerCase();
            if (s === 'active') active++;
            else if (s === 'waiting') waiting++;
            else idle++;
          });
          const a = document.getElementById('count-active');
          const w = document.getElementById('count-waiting');
          const i = document.getElementById('count-idle');
          if (a) a.textContent = active;
          if (w) w.textContent = waiting;
          if (i) i.textContent = idle;
        })
        .catch(() => {});
    }
  }

  function loadCentralizedVoiceSystem() {
    if (!document.querySelector('link[href*="voice-console.css"]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'voice-console.css?v=1.0';
      document.head.appendChild(link);
    }
    if (!document.querySelector('script[src*="voice-console.js"]')) {
      const script = document.createElement('script');
      script.src = 'voice-console.js?v=1.0';
      script.defer = true;
      document.body.appendChild(script);
    }
  }

  renderAmbientBackdrop();
  renderTopbar();
  renderFloatingEstate3D();
  wireShellInteractions();
  loadCentralizedVoiceSystem();
})();
