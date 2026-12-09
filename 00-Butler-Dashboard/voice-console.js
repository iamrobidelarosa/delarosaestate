/**
 * Dela Rosa Estate - Centralized 20-Agent Taglish Natural Voice System
 * Manages microphone lifecycle, VAD, SpeechRecognition / STT, streaming NDJSON turns,
 * multi-provider neural audio playback, interruption/barge-in, handoffs, and text fallback.
 */
(function () {
  'use strict';

  const SETTINGS_KEY = 'estate-voice-settings-v1';
  const SESSION_KEY = 'estate-voice-session-id-v1';

  const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition || null;

  const state = {
    agents: [],
    agentMap: {},
    providers: {},
    recommendedProvider: 'browser',
    benchmark: [],
    selectedAgentId: 'code-expert',
    speakingAgentId: null,
    speakingAgentName: '',
    autoRoute: true,
    provider: 'auto',
    speed: 1.0,
    volume: 0.9,
    muted: false,
    continuousMode: false,
    isListening: false,
    isSpeaking: false,
    isProcessing: false,
    dockExpanded: false,
    sessionId: loadSessionId(),
    messages: [],
    pendingConfirmation: null,
    speechQueue: [],
    currentAudio: null,
    vad: {
      stream: null,
      audioCtx: null,
      analyser: null,
      rafId: null,
      lastVoiceAt: 0,
      bargeInFrames: 0,
    },
    recognition: null,
    mediaRecorder: null,
    recordedChunks: [],
    statusMessage: 'Ready — Pindutin ang Push-to-Talk o mag-type ng Taglish message.',
  };

  function loadSessionId() {
    try {
      let sid = window.localStorage.getItem(SESSION_KEY);
      if (!sid) {
        sid = 'voice-' + Math.random().toString(36).slice(2, 10) + '-' + Date.now().toString(36);
        window.localStorage.setItem(SESSION_KEY, sid);
      }
      return sid;
    } catch (_) {
      return 'voice-ephemeral-' + Date.now().toString(36);
    }
  }

  function loadSettings() {
    try {
      const raw = window.localStorage.getItem(SETTINGS_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (typeof parsed.speed === 'number') state.speed = Math.max(0.75, Math.min(1.35, parsed.speed));
      if (typeof parsed.volume === 'number') state.volume = Math.max(0, Math.min(1, parsed.volume));
      if (typeof parsed.muted === 'boolean') state.muted = parsed.muted;
      if (typeof parsed.autoRoute === 'boolean') state.autoRoute = parsed.autoRoute;
      if (typeof parsed.provider === 'string') state.provider = parsed.provider;
      if (typeof parsed.selectedAgentId === 'string') state.selectedAgentId = parsed.selectedAgentId;
    } catch (_) {
      // Ignore storage errors cleanly
    }
  }

  function saveSettings() {
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify({
        speed: state.speed,
        volume: state.volume,
        muted: state.muted,
        autoRoute: state.autoRoute,
        provider: state.provider,
        selectedAgentId: state.selectedAgentId,
      }));
    } catch (_) {
      // Non-fatal
    }
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getAgent(agentId) {
    return state.agentMap[agentId] || state.agents[0] || {
      agent_id: agentId || 'code-expert',
      name: 'Turing',
      role: 'Code Expert & Lead Programmer',
      icon: '💻',
      voice_config: { browser_prefs: { lang: 'en-PH', pitch: 1.0, rate: 1.0, preferred: [] } },
      personality: { taglish_style: 'tech_taglish', emotion: 'analytical_focused', speaking_speed: 1.0 },
    };
  }

  // ---------------------------------------------------------------------------
  // Microphone, Speech Recognition & VAD Lifecycle Management
  // ---------------------------------------------------------------------------
  async function ensureMicrophoneVad() {
    if (state.vad.stream || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const audioCtx = AudioCtx ? new AudioCtx() : null;
      let analyser = null;
      if (audioCtx) {
        const source = audioCtx.createMediaStreamSource(stream);
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);
      }
      state.vad.stream = stream;
      state.vad.audioCtx = audioCtx;
      state.vad.analyser = analyser;
      monitorVadLoop();
    } catch (err) {
      setStatus(`Microphone permission unavailable (${err.message}). Text fallback is ready.`);
    }
  }

  function releaseMicrophone() {
    if (state.vad.rafId) {
      cancelAnimationFrame(state.vad.rafId);
      state.vad.rafId = null;
    }
    if (state.vad.stream) {
      state.vad.stream.getTracks().forEach(track => track.stop());
      state.vad.stream = null;
    }
    if (state.vad.audioCtx) {
      state.vad.audioCtx.close().catch(() => {});
      state.vad.audioCtx = null;
      state.vad.analyser = null;
    }
    state.vad.bargeInFrames = 0;
  }

  function monitorVadLoop() {
    if (!state.vad.analyser) return;
    const data = new Uint8Array(state.vad.analyser.fftSize);

    const tick = () => {
      if (!state.vad.analyser) return;
      state.vad.analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) {
        const v = (data[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / data.length);

      // Voice Activity Detection barge-in: if user speaks clearly while agent is talking in continuous mode
      if (rms > 0.055) {
        state.vad.lastVoiceAt = Date.now();
        if (state.isSpeaking && state.continuousMode) {
          state.vad.bargeInFrames += 1;
          if (state.vad.bargeInFrames >= 5) {
            state.vad.bargeInFrames = 0;
            interruptAssistant();
          }
        }
      } else {
        state.vad.bargeInFrames = 0;
      }

      if (state.isListening || state.continuousMode) {
        state.vad.rafId = requestAnimationFrame(tick);
      } else {
        state.vad.rafId = null;
      }
    };

    state.vad.rafId = requestAnimationFrame(tick);
  }

  async function startListening() {
    if (state.isListening) return;
    if (state.isSpeaking) {
      stopSpeaking();
    }

    await ensureMicrophoneVad();
    state.isListening = true;
    setStatus('Listening in Taglish / English / Filipino…');
    renderUI();

    if (SpeechRecognitionCtor) {
      try {
        const rec = new SpeechRecognitionCtor();
        rec.lang = 'en-PH';
        rec.interimResults = true;
        rec.continuous = false;
        rec.maxAlternatives = 1;
        let finalTranscript = '';

        rec.onresult = event => {
          let interim = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const res = event.results[i];
            if (res.isFinal) {
              finalTranscript += ' ' + res[0].transcript;
            } else {
              interim += res[0].transcript;
            }
          }
          const preview = (finalTranscript + ' ' + interim).trim();
          if (preview) {
            setStatus(`Heard: "${preview}"`);
            const input = document.getElementById('voice-text-input') || document.getElementById('voice-dock-input');
            if (input) input.value = preview;
          }
        };

        rec.onerror = event => {
          state.isListening = false;
          if (event.error !== 'aborted' && event.error !== 'no-speech') {
            setStatus(`Speech capture issue (${event.error}). You can type below anytime.`);
          } else if (state.continuousMode && !state.isProcessing && !state.isSpeaking) {
            setTimeout(() => {
              if (state.continuousMode && !state.isListening && !state.isSpeaking) startListening();
            }, 350);
          }
          renderUI();
        };

        rec.onend = () => {
          state.isListening = false;
          const textToSend = finalTranscript.trim();
          state.recognition = null;
          if (textToSend) {
            sendUtterance(textToSend);
          } else if (state.continuousMode && !state.isProcessing && !state.isSpeaking) {
            setTimeout(() => {
              if (state.continuousMode && !state.isListening && !state.isSpeaking) startListening();
            }, 350);
          } else {
            if (!state.continuousMode) releaseMicrophone();
            setStatus('Ready — Tap Push-to-Talk or type your Taglish message.');
          }
          renderUI();
        };

        state.recognition = rec;
        rec.start();
        return;
      } catch (err) {
        state.isListening = false;
        setStatus(`Browser speech recognition error (${err.message}); trying audio capture.`);
      }
    }

    // Fallback: record audio clip and submit to /api/voice/stt if configured
    if (state.vad.stream && typeof MediaRecorder !== 'undefined') {
      try {
        state.recordedChunks = [];
        const recorder = new MediaRecorder(state.vad.stream);
        recorder.ondataavailable = e => {
          if (e.data && e.data.size > 0) state.recordedChunks.push(e.data);
        };
        recorder.onstop = async () => {
          state.isListening = false;
          const blob = new Blob(state.recordedChunks, { type: recorder.mimeType || 'audio/webm' });
          state.recordedChunks = [];
          if (blob.size > 0) {
            await uploadAudioForStt(blob);
          }
          if (!state.continuousMode) releaseMicrophone();
          renderUI();
        };
        state.mediaRecorder = recorder;
        recorder.start();
        return;
      } catch (_) {
        // Fall through
      }
    }

    state.isListening = false;
    releaseMicrophone();
    setStatus('Browser voice capture unavailable here — use the Taglish text box below.');
    renderUI();
  }

  function stopListening() {
    state.isListening = false;
    if (state.recognition) {
      try { state.recognition.stop(); } catch (_) {}
    }
    if (state.mediaRecorder && state.mediaRecorder.state !== 'inactive') {
      try { state.mediaRecorder.stop(); } catch (_) {}
    }
    if (!state.continuousMode) {
      releaseMicrophone();
    }
    renderUI();
  }

  async function uploadAudioForStt(blob) {
    setStatus('Transcribing captured speech…');
    try {
      const resp = await fetch('/api/voice/stt', {
        method: 'POST',
        headers: { 'Content-Type': blob.type || 'audio/webm' },
        body: blob,
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok || !data.text) {
        setStatus(data.message || 'Server STT not configured; use Edge/Chrome SpeechRecognition or text fallback.');
        return;
      }
      await sendUtterance(data.text);
    } catch (err) {
      setStatus(`Transcription unavailable (${err.message}). Use text fallback.`);
    }
  }

  // ---------------------------------------------------------------------------
  // Streaming Neural Speech Playback Queue & Interruption
  // ---------------------------------------------------------------------------
  function selectBrowserVoice(agent) {
    if (!('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    if (!voices.length) return null;

    const prefs = (agent.voice_config && agent.voice_config.browser_prefs) || {};
    const preferred = prefs.preferred || [];
    const targetLang = (prefs.lang || 'en-PH').toLowerCase();

    // 1. Prefer Online Natural Filipino / Philippine-English / Multilingual neural voices
    for (const hint of preferred) {
      const naturalMatch = voices.find(v =>
        v.name.toLowerCase().includes(hint.toLowerCase()) &&
        (v.name.toLowerCase().includes('natural') || v.name.toLowerCase().includes('online'))
      );
      if (naturalMatch) return naturalMatch;
    }
    // 2. Match locale fil-PH or en-PH
    const localeMatch = voices.find(v => v.lang && v.lang.toLowerCase().startsWith(targetLang));
    if (localeMatch) return localeMatch;

    const phMatch = voices.find(v =>
      v.lang && (v.lang.toLowerCase().includes('fil') || v.lang.toLowerCase().includes('-ph'))
    );
    if (phMatch) return phMatch;

    // 3. Match preferred name regardless of Online tag
    for (const hint of preferred) {
      const nameMatch = voices.find(v => v.name.toLowerCase().includes(hint.toLowerCase()));
      if (nameMatch) return nameMatch;
    }

    // 4. Gender-aware English fallback
    const gender = prefs.gender || 'female';
    const genderHint = gender === 'male'
      ? ['david', 'mark', 'george', 'daniel', 'james', 'andrew', 'guy', 'male']
      : ['zira', 'hazel', 'susan', 'aria', 'jenny', 'ava', 'samantha', 'female'];
    const genderMatch = voices.find(v =>
      v.lang && v.lang.toLowerCase().startsWith('en') &&
      genderHint.some(g => v.name.toLowerCase().includes(g))
    );
    return genderMatch || voices.find(v => v.lang && v.lang.toLowerCase().startsWith('en')) || voices[0];
  }

  function stopSpeaking() {
    state.speechQueue = [];
    if (state.currentAudio) {
      try {
        state.currentAudio.pause();
        state.currentAudio.src = '';
      } catch (_) {}
      state.currentAudio = null;
    }
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (_) {}
    }
    state.isSpeaking = false;
    state.speakingAgentId = null;
    state.speakingAgentName = '';
    renderUI();
  }

  function interruptAssistant() {
    stopSpeaking();
    setStatus('Assistant interrupted — listening for your command.');
    startListening();
  }

  function enqueueSpeechChunk(agentId, chunkText) {
    if (!chunkText || state.muted || state.volume <= 0) return;
    state.speechQueue.push({ agentId, text: chunkText });
    if (!state.isSpeaking) {
      drainSpeechQueue();
    }
  }

  async function drainSpeechQueue() {
    if (state.isSpeaking || !state.speechQueue.length) return;
    state.isSpeaking = true;

    while (state.speechQueue.length && !state.muted) {
      const item = state.speechQueue.shift();
      const agent = getAgent(item.agentId);
      state.speakingAgentId = agent.agent_id;
      state.speakingAgentName = agent.name;
      if (window.Estate3D && typeof window.Estate3D.focusWorker === 'function') {
        try { window.Estate3D.focusWorker(agent.agent_id); } catch (_) {}
      }
      renderUI();

      try {
        await playChunkAudio(agent, item.text);
      } catch (err) {
        console.warn('Chunk playback fallback:', err);
      }
    }

    state.isSpeaking = false;
    state.speakingAgentId = null;
    state.speakingAgentName = '';
    renderUI();

    if (state.continuousMode && !state.isListening && !state.isProcessing) {
      setTimeout(() => {
        if (state.continuousMode && !state.isSpeaking && !state.isListening) {
          startListening();
        }
      }, 280);
    }
  }

  async function playChunkAudio(agent, text) {
    if (state.muted || state.volume <= 0) return;
    const desiredProvider = state.provider;
    const canUseServerTts = desiredProvider !== 'browser' && (
      desiredProvider !== 'auto' || state.recommendedProvider !== 'browser'
    );

    if (canUseServerTts) {
      try {
        const resp = await fetch('/api/voice/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            agent_id: agent.agent_id,
            text,
            provider: desiredProvider,
            speed: state.speed,
          }),
        });
        const ctype = resp.headers.get('Content-Type') || '';
        if (resp.ok && ctype.startsWith('audio/')) {
          const blob = await resp.blob();
          const url = URL.createObjectURL(blob);
          await new Promise((resolve, reject) => {
            const audio = new Audio(url);
            audio.volume = state.muted ? 0 : state.volume;
            state.currentAudio = audio;
            audio.onended = () => {
              URL.revokeObjectURL(url);
              state.currentAudio = null;
              resolve();
            };
            audio.onerror = e => {
              URL.revokeObjectURL(url);
              state.currentAudio = null;
              reject(e);
            };
            audio.play().catch(reject);
          });
          return;
        }
      } catch (_) {
        // Fall through smoothly to browser neural voice
      }
    }

    await speakWithBrowserNeural(agent, text);
  }

  function speakWithBrowserNeural(agent, text) {
    return new Promise(resolve => {
      if (!('speechSynthesis' in window) || state.muted || state.volume <= 0) {
        resolve();
        return;
      }
      try {
        const utter = new SpeechSynthesisUtterance(text);
        const prefs = (agent.voice_config && agent.voice_config.browser_prefs) || {};
        const voice = selectBrowserVoice(agent);
        if (voice) {
          utter.voice = voice;
          utter.lang = voice.lang;
        } else {
          utter.lang = prefs.lang || 'en-PH';
        }
        const baseRate = Number(prefs.rate || 1.0);
        utter.rate = Math.max(0.6, Math.min(1.8, baseRate * state.speed));
        utter.pitch = Math.max(0.6, Math.min(1.6, Number(prefs.pitch || 1.0)));
        utter.volume = state.muted ? 0 : state.volume;
        utter.onend = () => resolve();
        utter.onerror = () => resolve();
        window.speechSynthesis.speak(utter);
      } catch (_) {
        resolve();
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Conversational Turn Submission & Streaming NDJSON Reader
  // ---------------------------------------------------------------------------
  async function sendUtterance(rawText, options = {}) {
    const text = (rawText || '').trim();
    if (!text || state.isProcessing) return;

    stopSpeaking();
    state.isProcessing = true;
    state.messages.push({ role: 'user', text, timestamp: new Date().toISOString() });
    setStatus('Processing Taglish request…');
    renderUI();

    try {
      const resp = await fetch('/api/voice/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id: state.sessionId,
          transcript: text,
          agent_id: state.selectedAgentId,
          auto_route: state.autoRoute,
          confirm: Boolean(options.confirm),
        }),
      });

      if (!resp.ok || !resp.body) {
        const errPayload = await resp.json().catch(() => ({}));
        if (resp.status === 404) {
          throw new Error('Voice endpoint not found (HTTP 404). Restart server.py so the new voice backend is active.');
        }
        throw new Error(errPayload.error || `HTTP ${resp.status}`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          if (!line.trim()) continue;
          handleStreamEvent(JSON.parse(line));
        }
      }
      if (buffer.trim()) {
        handleStreamEvent(JSON.parse(buffer));
      }
      setStatus(`Active: ${getAgent(state.selectedAgentId).name}`);
    } catch (err) {
      setStatus(`Error: ${err.message}`);
      state.messages.push({
        role: 'assistant',
        agent_id: state.selectedAgentId,
        agentName: getAgent(state.selectedAgentId).name,
        text: `May konting issue sa connection (${err.message}). Pero nandito pa rin yung text fallback—subukan ulit natin.`,
        timestamp: new Date().toISOString(),
      });
    } finally {
      state.isProcessing = false;
      renderUI();
    }
  }

  function handleStreamEvent(ev) {
    if (!ev || !ev.event) return;
    if (ev.event === 'meta') {
      if (ev.session_id) state.sessionId = ev.session_id;
      if (ev.active_agent_id) state.selectedAgentId = ev.active_agent_id;
      state.pendingConfirmation = ev.requires_confirmation ? ev.confirmation : null;
      saveSettings();
      renderUI();
      return;
    }
    if (ev.event === 'turn_start' && ev.turn) {
      const t = ev.turn;
      state.selectedAgentId = t.agent_id;
      state.messages.push({
        role: 'assistant',
        agent_id: t.agent_id,
        agentName: t.name,
        icon: t.icon,
        roleLabel: t.role,
        isHandoff: Boolean(t.is_handoff),
        text: t.display_text,
        timestamp: new Date().toISOString(),
      });
      renderUI();
      return;
    }
    if (ev.event === 'chunk') {
      enqueueSpeechChunk(ev.agent_id, ev.text);
    }
  }

  function setStatus(msg) {
    state.statusMessage = msg;
    const el = document.getElementById('voice-status-line');
    if (el) el.textContent = msg;
    const dockEl = document.getElementById('voice-dock-status');
    if (dockEl) dockEl.textContent = msg;
  }

  // ---------------------------------------------------------------------------
  // UI Rendering (Full Voice Hub + Global Bottom-Left Dock)
  // ---------------------------------------------------------------------------
  function renderHubPage() {
    const root = document.getElementById('voice-hub-root');
    if (!root) return;

    const currentAgent = getAgent(state.speakingAgentId || state.selectedAgentId);
    const stageClass = state.isSpeaking
      ? 'voice-speaking-stage is-speaking'
      : (state.isListening ? 'voice-speaking-stage is-listening' : 'voice-speaking-stage');

    const speakingLabel = state.isSpeaking
      ? `SPEAKING NOW · ${currentAgent.name}`
      : (state.isListening ? 'LISTENING · TAGLISH MIC' : `READY · ${currentAgent.name}`);

    const agentOptions = state.agents.map(a =>
      `<option value="${escapeHtml(a.agent_id)}" ${a.agent_id === state.selectedAgentId ? 'selected' : ''}>${escapeHtml(a.icon)} ${escapeHtml(a.name)} — ${escapeHtml(a.role)}</option>`
    ).join('');

    const providerOptions = Object.entries(state.providers).map(([key, info]) =>
      `<option value="${escapeHtml(key)}" ${state.provider === key ? 'selected' : ''}>${escapeHtml(info.label)}${info.configured ? '' : ' (Key not set)'}</option>`
    ).join('');

    const confirmHtml = state.pendingConfirmation
      ? `<div class="voice-confirm-banner" role="alert">
           <div>
             <strong class="text-[#FFB020]">Confirmation Required:</strong>
             <span class="text-sm text-[#F0F6FC]"> Action matched '${escapeHtml(state.pendingConfirmation.keyword)}'. Confirm before execution?</span>
           </div>
           <div class="flex gap-2">
             <button id="btn-voice-confirm" type="button" class="cryo-btn cryo-btn-primary">Confirm Action</button>
             <button id="btn-voice-cancel-confirm" type="button" class="cryo-btn">Cancel</button>
           </div>
         </div>`
      : '';

    const messagesHtml = state.messages.length
      ? state.messages.map(m => {
          if (m.role === 'user') {
            return `<article class="voice-msg voice-msg-user">
              <div class="voice-msg-meta"><strong>You</strong><span>Voice / Text</span></div>
              <p>${escapeHtml(m.text)}</p>
            </article>`;
          }
          return `<article class="voice-msg voice-msg-agent ${m.isHandoff ? 'voice-msg-handoff' : ''}">
            <div class="voice-msg-meta">
              <strong>${escapeHtml(m.icon || '🤖')} ${escapeHtml(m.agentName || 'Agent')} · ${escapeHtml(m.roleLabel || '')}</strong>
              <span>${m.isHandoff ? 'HANDOFF' : 'REPLY'}</span>
            </div>
            <p>${escapeHtml(m.text)}</p>
          </article>`;
        }).join('')
      : `<article class="voice-msg voice-msg-agent">
           <div class="voice-msg-meta"><strong>${escapeHtml(currentAgent.icon)} ${escapeHtml(currentAgent.name)}</strong><span>READY</span></div>
           <p>Kumusta! Pindutin ang Push-to-Talk, i-on ang Continuous Mode, o mag-type ng Taglish message para makapagsimula tayo.</p>
         </article>`;

    const tilesHtml = state.agents.map(a => {
      const isSelected = a.agent_id === state.selectedAgentId;
      const isSpk = a.agent_id === state.speakingAgentId;
      const p = a.personality || {};
      const vc = a.voice_config || {};
      return `<button type="button" class="voice-agent-tile ${isSelected ? 'is-selected' : ''} ${isSpk ? 'is-speaking' : ''}" data-select-voice-agent="${escapeHtml(a.agent_id)}">
        <div class="voice-agent-tile-head">
          <span class="voice-agent-tile-name"><span>${escapeHtml(a.icon)}</span><span>${escapeHtml(a.name)}</span></span>
          <span class="voice-chip-tag">${isSpk ? 'SPEAKING' : (isSelected ? 'ACTIVE' : escapeHtml(a.status || 'idle').toUpperCase())}</span>
        </div>
        <p class="voice-agent-tile-role">${escapeHtml(a.role)}</p>
        <div class="voice-agent-tile-tags">
          <span class="voice-chip-tag">${escapeHtml(vc.azure_edge_voice || 'neural')}</span>
          <span class="voice-chip-tag">${escapeHtml(p.speaking_speed || 1)}x</span>
          <span class="voice-chip-tag">${escapeHtml((p.emotion || '').replace('_', ' '))}</span>
        </div>
      </button>`;
    }).join('');

    const benchmarkRows = state.benchmark.map(b => `
      <tr>
        <td><strong>${escapeHtml(b.provider)}</strong></td>
        <td>${escapeHtml(b.filipino_pronunciation)}</td>
        <td>${escapeHtml(b.code_switching)}</td>
        <td>${escapeHtml(b.typical_latency_ms)} ms</td>
        <td>${b.live_configured ? '<span class="text-[#2EE59D]">Ready</span>' : '<span class="text-[#7C8EA6]">Key Needed</span>'}</td>
      </tr>
    `).join('');

    root.innerHTML = `
      <div class="voice-hub-grid">
        <section class="glass-panel">
          <div class="glass-panel-beam" aria-hidden="true"></div>

          <div class="${stageClass}">
            <div class="voice-speaker-identity">
              <div class="voice-speaker-avatar" aria-hidden="true">${escapeHtml(currentAgent.icon)}</div>
              <div>
                <div class="font-mono text-[11px] uppercase tracking-wider text-[#38BDF8]">${escapeHtml(speakingLabel)}</div>
                <h2 class="font-display text-xl font-bold text-[#F0F6FC] m-0">${escapeHtml(currentAgent.name)} · ${escapeHtml(currentAgent.role)}</h2>
                <p id="voice-status-line" class="text-xs text-[#B4C4D8] m-0 mt-1">${escapeHtml(state.statusMessage)}</p>
              </div>
            </div>
            <div class="voice-wave-bars" aria-hidden="true">
              <span></span><span></span><span></span><span></span><span></span>
            </div>
          </div>

          <div class="voice-controls-panel">
            <div class="voice-control-group">
              <label for="voice-agent-select"><span>Active Agent Voice</span></label>
              <select id="voice-agent-select" class="dashboard-control-select">${agentOptions}</select>
            </div>
            <div class="voice-control-group">
              <label for="voice-provider-select"><span>Speech Provider</span></label>
              <select id="voice-provider-select" class="dashboard-control-select">
                <option value="auto" ${state.provider === 'auto' ? 'selected' : ''}>Auto (${escapeHtml(state.recommendedProvider)})</option>
                ${providerOptions}
              </select>
            </div>
            <div class="voice-control-group">
              <label for="voice-speed-slider"><span>Speaking Speed</span><span>${state.speed.toFixed(2)}x</span></label>
              <input id="voice-speed-slider" type="range" min="0.75" max="1.35" step="0.05" value="${state.speed}" />
            </div>
            <div class="voice-control-group">
              <label for="voice-volume-slider"><span>Voice Volume</span><span>${Math.round(state.volume * 100)}%</span></label>
              <input id="voice-volume-slider" type="range" min="0" max="1" step="0.05" value="${state.volume}" />
            </div>
          </div>

          <div class="voice-action-bar">
            <button id="btn-voice-ptt" type="button" class="voice-btn voice-btn-ptt ${state.isListening ? 'is-active' : ''}">
              ${state.isListening ? '⏹ Release / Stop Mic' : '🎙️ Push-to-Talk (Space)'}
            </button>
            <button id="btn-voice-continuous" type="button" class="voice-btn voice-btn-toggle ${state.continuousMode ? 'is-on' : ''}">
              🔄 Continuous: ${state.continuousMode ? 'ON' : 'OFF'}
            </button>
            <button id="btn-voice-autoroute" type="button" class="voice-btn voice-btn-toggle ${state.autoRoute ? 'is-on' : ''}">
              🧭 Auto-Route: ${state.autoRoute ? 'ON' : 'OFF'}
            </button>
            <button id="btn-voice-interrupt" type="button" class="voice-btn voice-btn-interrupt" ${state.isSpeaking ? '' : 'disabled'}>
              ✋ Interrupt
            </button>
            <button id="btn-voice-stop-speaking" type="button" class="voice-btn" ${state.isSpeaking ? '' : 'disabled'}>
              ⏹ Stop Speaking
            </button>
            <button id="btn-voice-mute" type="button" class="voice-btn ${state.muted ? 'is-on' : ''}">
              ${state.muted ? '🔇 Muted' : '🔊 Mute'}
            </button>
            <button id="btn-voice-clear" type="button" class="voice-btn">🧹 Clear Session</button>
          </div>

          ${confirmHtml}

          <div id="voice-log-container" class="voice-log" role="log" aria-live="polite">
            ${messagesHtml}
          </div>

          <form id="voice-text-form" class="voice-text-fallback">
            <label class="sr-only" for="voice-text-input">Type a Taglish command or message</label>
            <input id="voice-text-input" type="text" class="dashboard-control-input" placeholder="Text fallback: e.g. 'Paki-check nga kung may pending tasks pa tayo.'" autocomplete="off" />
            <button type="submit" class="cryo-btn cryo-btn-primary" ${state.isProcessing ? 'disabled' : ''}>Send</button>
          </form>

          <div class="voice-starters" aria-label="Sample Taglish voice commands">
            <button type="button" class="voice-starter-btn" data-voice-sample="Paki-check nga kung may pending tasks pa tayo.">Check pending tasks</button>
            <button type="button" class="voice-starter-btn" data-voice-sample="Move mo na yung first task to tomorrow.">Move first task</button>
            <button type="button" class="voice-starter-btn" data-voice-sample="Wait, wag muna. Check mo muna yung priority.">Wait, check priority</button>
            <button type="button" class="voice-starter-btn" data-voice-sample="Ask the technical agent to investigate this.">Handoff to Turing</button>
            <button type="button" class="voice-starter-btn" data-voice-sample="Hermes, paki-check naman yung unread emails ko.">Ask Hermes (Inbox)</button>
            <button type="button" class="voice-starter-btn" data-voice-sample="Sage, ano yung healthy meal plan natin today?">Ask Sage (Nutrition)</button>
          </div>
        </section>

        <aside class="flex flex-col gap-6">
          <section class="glass-panel">
            <div class="glass-panel-beam" aria-hidden="true"></div>
            <div class="mb-3">
              <span class="section-eyebrow">${state.agents.length} Distinct Voice Identities</span>
              <h2 class="section-title text-lg">Specialist Voice Matrix</h2>
              <p class="text-xs text-[#7C8EA6] mt-1">Click any specialist to switch voice profile and inspect who is speaking.</p>
            </div>
            <div class="voice-agent-roster">
              ${tilesHtml}
            </div>
          </section>

          <section class="glass-panel">
            <div class="glass-panel-beam" aria-hidden="true"></div>
            <span class="section-eyebrow">Provider Evaluation</span>
            <h2 class="section-title text-lg mb-2">Taglish Speech Quality Matrix</h2>
            <div class="overflow-x-auto">
              <table class="voice-benchmark-table">
                <thead>
                  <tr>
                    <th>Provider</th>
                    <th>Filipino</th>
                    <th>Code-Switch</th>
                    <th>Latency</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>${benchmarkRows}</tbody>
              </table>
            </div>
          </section>
        </aside>
      </div>
    `;

    wireHubEvents();
    const logEl = document.getElementById('voice-log-container');
    if (logEl) logEl.scrollTop = logEl.scrollHeight;
  }

  function wireHubEvents() {
    const agentSel = document.getElementById('voice-agent-select');
    if (agentSel) {
      agentSel.addEventListener('change', () => {
        state.selectedAgentId = agentSel.value;
        saveSettings();
        renderUI();
      });
    }

    const provSel = document.getElementById('voice-provider-select');
    if (provSel) {
      provSel.addEventListener('change', () => {
        state.provider = provSel.value;
        saveSettings();
      });
    }

    const speedSlider = document.getElementById('voice-speed-slider');
    if (speedSlider) {
      speedSlider.addEventListener('input', () => {
        state.speed = parseFloat(speedSlider.value);
        saveSettings();
        const label = speedSlider.previousElementSibling?.querySelector('span:last-child');
        if (label) label.textContent = `${state.speed.toFixed(2)}x`;
      });
    }

    const volSlider = document.getElementById('voice-volume-slider');
    if (volSlider) {
      volSlider.addEventListener('input', () => {
        state.volume = parseFloat(volSlider.value);
        if (state.currentAudio) state.currentAudio.volume = state.muted ? 0 : state.volume;
        saveSettings();
        const label = volSlider.previousElementSibling?.querySelector('span:last-child');
        if (label) label.textContent = `${Math.round(state.volume * 100)}%`;
      });
    }

    document.getElementById('btn-voice-ptt')?.addEventListener('click', () => {
      if (state.isListening) stopListening();
      else startListening();
    });

    document.getElementById('btn-voice-continuous')?.addEventListener('click', () => {
      state.continuousMode = !state.continuousMode;
      if (state.continuousMode) {
        startListening();
      } else {
        stopListening();
        releaseMicrophone();
      }
      renderUI();
    });

    document.getElementById('btn-voice-autoroute')?.addEventListener('click', () => {
      state.autoRoute = !state.autoRoute;
      saveSettings();
      renderUI();
    });

    document.getElementById('btn-voice-interrupt')?.addEventListener('click', interruptAssistant);
    document.getElementById('btn-voice-stop-speaking')?.addEventListener('click', stopSpeaking);

    document.getElementById('btn-voice-mute')?.addEventListener('click', () => {
      state.muted = !state.muted;
      if (state.muted) stopSpeaking();
      saveSettings();
      renderUI();
    });

    document.getElementById('btn-voice-clear')?.addEventListener('click', async () => {
      stopSpeaking();
      state.messages = [];
      state.pendingConfirmation = null;
      await fetch('/api/voice/session/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: state.sessionId }),
      }).catch(() => {});
      renderUI();
    });

    document.getElementById('btn-voice-confirm')?.addEventListener('click', () => {
      sendUtterance('confirm', { confirm: true });
    });

    document.getElementById('btn-voice-cancel-confirm')?.addEventListener('click', () => {
      sendUtterance('cancel');
    });

    document.getElementById('voice-text-form')?.addEventListener('submit', e => {
      e.preventDefault();
      const input = document.getElementById('voice-text-input');
      if (!input || !input.value.trim()) return;
      const val = input.value.trim();
      input.value = '';
      sendUtterance(val);
    });

    document.querySelectorAll('[data-voice-sample]').forEach(btn => {
      btn.addEventListener('click', () => {
        const text = btn.getAttribute('data-voice-sample');
        if (text) sendUtterance(text);
      });
    });

    document.querySelectorAll('[data-select-voice-agent]').forEach(tile => {
      tile.addEventListener('click', () => {
        const id = tile.getAttribute('data-select-voice-agent');
        if (id) {
          state.selectedAgentId = id;
          saveSettings();
          setStatus(`Selected ${getAgent(id).name} (${getAgent(id).role})`);
          renderUI();
        }
      });
    });
  }

  // Global Floating Voice Dock (mounted on non-Voice-Hub pages)
  function renderFloatingDock() {
    if (document.getElementById('voice-hub-root')) return;
    let mount = document.getElementById('shell-voice-dock');
    if (!mount) {
      mount = document.createElement('div');
      mount.id = 'shell-voice-dock';
      document.body.appendChild(mount);
    }

    const active = getAgent(state.speakingAgentId || state.selectedAgentId);
    const lastReply = [...state.messages].reverse().find(m => m.role === 'assistant');
    const agentOpts = state.agents.map(a =>
      `<option value="${escapeHtml(a.agent_id)}" ${a.agent_id === state.selectedAgentId ? 'selected' : ''}>${escapeHtml(a.icon)} ${escapeHtml(a.name)}</option>`
    ).join('');

    if (!state.dockExpanded) {
      mount.innerHTML = `
        <aside class="voice-floating-dock" aria-label="Taglish Voice Assistant Dock">
          <div class="voice-dock-pill ${state.isSpeaking ? 'is-speaking' : ''}">
            <button id="btn-dock-expand" type="button" class="flex items-center gap-2 text-left text-xs font-semibold text-[#F0F6FC] bg-transparent border-0 cursor-pointer">
              <span>${escapeHtml(active.icon)}</span>
              <span>${state.isSpeaking ? `Speaking: ${escapeHtml(active.name)}` : `Voice · ${escapeHtml(active.name)}`}</span>
            </button>
            <button id="btn-dock-ptt" type="button" class="estate-icon-btn" title="Push-to-Talk Taglish Voice">
              ${state.isListening ? '⏹' : '🎙️'}
            </button>
            ${state.isSpeaking ? '<button id="btn-dock-stop" type="button" class="estate-icon-btn" title="Interrupt / Stop">✋</button>' : ''}
          </div>
        </aside>
      `;
    } else {
      mount.innerHTML = `
        <aside class="voice-floating-dock" aria-label="Taglish Voice Assistant Panel">
          <div class="voice-dock-panel">
            <div class="voice-dock-header">
              <div class="flex items-center gap-2 min-w-0">
                <span>${escapeHtml(active.icon)}</span>
                <select id="dock-agent-select" class="estate-hud-select">${agentOpts}</select>
              </div>
              <div class="flex items-center gap-1">
                <a href="voice.html" class="estate-hud-btn" title="Open Full Voice Studio">Studio</a>
                <button id="btn-dock-collapse" type="button" class="estate-icon-btn" title="Minimize">▾</button>
              </div>
            </div>
            <p id="voice-dock-status" class="text-[11px] font-mono text-[#7C8EA6] mb-2">${escapeHtml(state.statusMessage)}</p>
            <div class="voice-dock-transcript">
              ${lastReply ? `<strong>${escapeHtml(lastReply.agentName || active.name)}:</strong> ${escapeHtml(lastReply.text)}` : `<span>Ready in Taglish! Ask ${escapeHtml(active.name)} or say "Ipasa kay Turing".</span>`}
            </div>
            <div class="flex flex-wrap gap-1.5 mb-2">
              <button id="btn-dock-ptt" type="button" class="voice-btn voice-btn-ptt ${state.isListening ? 'is-active' : ''} py-1 px-2.5 text-xs">
                ${state.isListening ? '⏹ Stop Mic' : '🎙️ Speak'}
              </button>
              <button id="btn-dock-interrupt" type="button" class="voice-btn voice-btn-interrupt py-1 px-2.5 text-xs" ${state.isSpeaking ? '' : 'disabled'}>✋ Interrupt</button>
              <button id="btn-dock-mute" type="button" class="voice-btn py-1 px-2.5 text-xs">${state.muted ? '🔇' : '🔊'}</button>
            </div>
            <form id="dock-text-form" class="flex gap-1.5">
              <input id="voice-dock-input" type="text" class="dashboard-control-input py-1.5 text-xs" placeholder="Taglish message…" autocomplete="off" />
              <button type="submit" class="cryo-btn cryo-btn-primary py-1.5 px-3 text-xs">Send</button>
            </form>
          </div>
        </aside>
      `;
    }

    document.getElementById('btn-dock-expand')?.addEventListener('click', () => {
      state.dockExpanded = true;
      renderFloatingDock();
    });
    document.getElementById('btn-dock-collapse')?.addEventListener('click', () => {
      state.dockExpanded = false;
      renderFloatingDock();
    });
    document.getElementById('btn-dock-ptt')?.addEventListener('click', () => {
      if (state.isListening) stopListening();
      else startListening();
    });
    document.getElementById('btn-dock-stop')?.addEventListener('click', interruptAssistant);
    document.getElementById('btn-dock-interrupt')?.addEventListener('click', interruptAssistant);
    document.getElementById('btn-dock-mute')?.addEventListener('click', () => {
      state.muted = !state.muted;
      if (state.muted) stopSpeaking();
      saveSettings();
      renderFloatingDock();
    });
    document.getElementById('dock-agent-select')?.addEventListener('change', e => {
      state.selectedAgentId = e.target.value;
      saveSettings();
      renderFloatingDock();
    });
    document.getElementById('dock-text-form')?.addEventListener('submit', e => {
      e.preventDefault();
      const inp = document.getElementById('voice-dock-input');
      if (!inp || !inp.value.trim()) return;
      const val = inp.value.trim();
      inp.value = '';
      sendUtterance(val);
    });
  }

  function renderUI() {
    renderHubPage();
    renderFloatingDock();
  }

  async function initVoiceSystem() {
    loadSettings();

    // Check URL parameter ?agent=...
    const params = new URLSearchParams(window.location.search);
    const agentParam = params.get('agent');
    if (agentParam) {
      state.selectedAgentId = agentParam;
    } else {
      const bodyAgent = document.body.getAttribute('data-agent-id');
      if (bodyAgent) state.selectedAgentId = bodyAgent;
    }

    try {
      const resp = await fetch('/api/voice/config', { cache: 'no-store' });
      if (resp.ok) {
        const cfg = await resp.json();
        state.agents = cfg.agents || [];
        state.agentMap = Object.fromEntries(state.agents.map(a => [a.agent_id, a]));
        state.providers = cfg.providers || {};
        state.recommendedProvider = cfg.recommended_provider || 'browser';
        state.benchmark = cfg.evaluation_summary || [];
        if (!state.agentMap[state.selectedAgentId] && state.agents.length) {
          state.selectedAgentId = state.agents[0].agent_id;
        }
      } else {
        setStatus(`Voice backend returned HTTP ${resp.status} — restart server.py to load /api/voice/config.`);
      }
    } catch (_) {
      setStatus('Could not connect to /api/voice/config — ensure server.py is running.');
    }

    if ('speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
      window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
    }

    // Spacebar Push-to-Talk shortcut on Voice Hub when not typing inside an input
    document.addEventListener('keydown', e => {
      if (e.code === 'Space' && document.getElementById('voice-hub-root')) {
        const tag = (e.target && e.target.tagName) || '';
        if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(tag)) return;
        e.preventDefault();
        if (state.isListening) stopListening();
        else startListening();
      }
    });

    window.addEventListener('beforeunload', () => {
      stopSpeaking();
      stopListening();
      releaseMicrophone();
    });

    renderUI();
  }

  window.EstateVoice = {
    focusAgent: (agentId, expand = true) => {
      if (agentId) state.selectedAgentId = agentId;
      if (expand) state.dockExpanded = true;
      saveSettings();
      renderUI();
    },
    sendUtterance,
    interrupt: interruptAssistant,
    stopSpeaking,
    getState: () => ({
      selectedAgentId: state.selectedAgentId,
      speakingAgentId: state.speakingAgentId,
      isListening: state.isListening,
      isSpeaking: state.isSpeaking,
      agentCount: state.agents.length,
    }),
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initVoiceSystem);
  } else {
    initVoiceSystem();
  }
})();
