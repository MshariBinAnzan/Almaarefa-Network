(function () {
  const A = window.AdminPanelApp;
  const { escapeHtml } = window.Validators;
  const {
    adminState,
    runtime,
    toast,
    rerender,
    renderSkeletonList,
    renderClickableStudentLink,
    computePendingTotal,
  } = A;

  let supportAudioCtx = null;

  function resolveCurrentAdminAgentName() {
    const user = window.AuthService?.getCurrentUser?.();
    return (
      (user?.profile?.fullName || '').trim() ||
      'Campus Technical Support'
    );
  }

  function playSupportAlertSound() {
    if (!adminState.support.soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!supportAudioCtx || supportAudioCtx.state === 'closed') {
        supportAudioCtx = new AudioCtx();
      }
      if (supportAudioCtx.state === 'suspended') {
        void supportAudioCtx.resume();
      }
      const playTone = (freq, start, dur) => {
        const osc = supportAudioCtx.createOscillator();
        const gain = supportAudioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.12, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
        osc.connect(gain);
        gain.connect(supportAudioCtx.destination);
        osc.start(start);
        osc.stop(start + dur);
      };
      const now = supportAudioCtx.currentTime;
      playTone(660, now, 0.16);
      playTone(880, now + 0.14, 0.22);
    } catch {
      // Ignore autoplay blocks
    }
  }

  function upsertSupportSession(session) {
    if (!session || !session.sessionId) return;
    const list = adminState.support.sessions;
    const idx = list.findIndex((s) => s.sessionId === session.sessionId);
    if (idx === -1) {
      list.unshift(session);
    } else {
      list[idx] = { ...list[idx], ...session };
    }
  }

  function syncSupportPendingStatsFromList() {
    const waiting = adminState.support.sessions.filter(
      (s) => s.state === 'WAITING_FOR_HUMAN'
    ).length;
    if (adminState.stats) {
      adminState.stats.waitingSupportCount = waiting;
      window.DashboardHelpers?.setAdminPendingCount?.(
        computePendingTotal(adminState.stats)
      );
    }
  }

  function getFilteredSupportSessions() {
    const sup = adminState.support;
    const q = (sup.search || '').trim().toLowerCase();
    let list =
      sup.stateFilter === 'ALL'
        ? [...sup.sessions]
        : sup.sessions.filter((s) => s.state === sup.stateFilter);

    if (q) {
      list = list.filter((s) => {
        const hay = [
          s.visitorName || '',
          s.visitorEmail || '',
          s.studentUsername || '',
          s.sessionId || '',
          s.lastMessagePreview || '',
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      });
    }

    const priority = { WAITING_FOR_HUMAN: 0, HUMAN_ACTIVE: 1, BOT_ACTIVE: 2 };
    return list.sort((a, b) => {
      const pDiff = (priority[a.state] ?? 3) - (priority[b.state] ?? 3);
      if (pDiff !== 0) return pDiff;
      return String(b.lastMessageAt || '').localeCompare(
        String(a.lastMessageAt || '')
      );
    });
  }

  function scrollSupportMessagesToBottom() {
    const el = document.getElementById('admin-support-messages-stream');
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }

  function updateSupportDomSurgically() {
    if (adminState.activeTab !== 'support') return;
    const root = document.getElementById('admin-support-root');
    if (!root) return;

    const statusEl = document.getElementById('admin-support-stream-badge');
    if (statusEl) {
      const live = adminState.support.streamStatus === 'live';
      statusEl.className = `inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
        live
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
          : 'bg-surface-2 text-slate-600 border-line'
      }`;
      statusEl.innerHTML = `<span class="w-2 h-2 rounded-full ${
        live ? 'bg-emerald-500' : 'bg-slate-400 animate-pulse'
      }"></span><span>${live ? 'Live' : 'Connecting'}</span>`;
    }

    const waitBadge = document.getElementById('admin-support-waiting-badge');
    const waitingCount = adminState.support.sessions.filter(
      (s) => s.state === 'WAITING_FOR_HUMAN'
    ).length;
    if (waitBadge) {
      waitBadge.textContent = String(waitingCount);
      waitBadge.classList.toggle('hidden', waitingCount <= 0);
    }

    const queueWrap = document.getElementById('admin-support-queue-list');
    if (queueWrap) {
      queueWrap.innerHTML = renderSupportQueueListHtml();
    }

    const filterWrap = document.getElementById('admin-support-filter-counts');
    if (filterWrap) {
      filterWrap.innerHTML = renderSupportFilterButtonsHtml();
    }

    const chatHeader = document.getElementById('admin-support-chat-header');
    const selectedSess =
      adminState.support.sessions.find(
        (s) => s.sessionId === adminState.support.selectedSessionId
      ) || null;
    if (chatHeader && selectedSess) {
      chatHeader.innerHTML = renderSupportChatHeaderHtml(selectedSess);
    }

    const escBanner = document.getElementById('admin-support-escalation-banner');
    if (escBanner && selectedSess) {
      if (selectedSess.state === 'WAITING_FOR_HUMAN') {
        escBanner.classList.remove('hidden');
        escBanner.innerHTML = renderSupportEscalationBannerHtml(selectedSess);
      } else {
        escBanner.classList.add('hidden');
      }
    }

    const msgStream = document.getElementById('admin-support-messages-stream');
    if (msgStream && selectedSess) {
      msgStream.innerHTML = renderSupportMessagesHtml(selectedSess);
      scrollSupportMessagesToBottom();
    }

    const composerHint = document.getElementById('admin-support-composer-hint');
    if (composerHint && selectedSess) {
      composerHint.innerHTML = renderSupportComposerHintHtml(selectedSess);
    }

    window.lucide?.createIcons?.();
    if (window.I18n?.translateSubtree) {
      [statusEl, queueWrap, filterWrap, chatHeader, escBanner, msgStream, composerHint]
        .filter(Boolean)
        .forEach((el) => window.I18n.translateSubtree(el));
    }
  }

  function handleSupportStreamEvent(data) {
    if (!data || typeof data !== 'object') return;
    const sup = adminState.support;
    switch (data.type) {
      case 'dashboard_init':
        sup.sessions = Array.isArray(data.sessions) ? data.sessions : [];
        if (data.kbStats) sup.kbStats = data.kbStats;
        if (data.aiInfo) sup.aiInfo = data.aiInfo;
        if (data.agentName) sup.agentName = data.agentName;
        syncSupportPendingStatsFromList();
        if (!sup.selectedSessionId) {
          const ordered = getFilteredSupportSessions();
          if (ordered.length > 0) {
            void selectSupportSession(ordered[0].sessionId);
          }
        }
        if (adminState.activeTab === 'support') {
          if (document.getElementById('admin-support-root')) {
            updateSupportDomSurgically();
          } else {
            rerender();
          }
        }
        break;

      case 'session_updated':
      case 'state_change':
        if (data.session) {
          upsertSupportSession(data.session);
          syncSupportPendingStatsFromList();
          updateSupportDomSurgically();
        }
        break;

      case 'presence': {
        const idx = sup.sessions.findIndex(
          (s) => s.sessionId === data.sessionId
        );
        if (idx !== -1) {
          sup.sessions[idx] = {
            ...sup.sessions[idx],
            visitorOnline: Boolean(data.visitorOnline),
          };
          updateSupportDomSurgically();
        }
        break;
      }

      case 'message':
        if (data.session) upsertSupportSession(data.session);
        if (data.sessionId && data.message) {
          const list = sup.messagesBySession[data.sessionId];
          if (list && !list.some((m) => m.messageId === data.message.messageId)) {
            list.push(data.message);
          }
        }
        syncSupportPendingStatsFromList();
        updateSupportDomSurgically();
        break;

      case 'typing':
        if (data.sender === 'bot' && data.sessionId) {
          sup.botTypingSessions = {
            ...sup.botTypingSessions,
            [data.sessionId]: Boolean(data.isTyping),
          };
          updateSupportDomSurgically();
        }
        break;

      case 'escalation':
        if (data.session) upsertSupportSession(data.session);
        syncSupportPendingStatsFromList();
        playSupportAlertSound();
        toast(
          `Technical Support Requested by ${
            data.session?.visitorName || 'Student'
          }: ${data.reason || 'Needs live Administrator assistance'}`
        );
        updateSupportDomSurgically();
        break;

      case 'kb_updated':
        if (data.kbStats) sup.kbStats = data.kbStats;
        if (adminState.activeTab === 'support' && sup.subTab === 'kb') {
          void loadSupportKbDocuments();
        } else {
          updateSupportDomSurgically();
        }
        break;

      case 'session_deleted':
        sup.sessions = sup.sessions.filter(
          (s) => s.sessionId !== data.sessionId
        );
        delete sup.messagesBySession[data.sessionId];
        if (sup.selectedSessionId === data.sessionId) {
          const nextList = getFilteredSupportSessions();
          sup.selectedSessionId = nextList[0]?.sessionId || null;
          if (sup.selectedSessionId) {
            void selectSupportSession(sup.selectedSessionId);
          } else if (adminState.activeTab === 'support') {
            rerender();
          }
        } else {
          updateSupportDomSurgically();
        }
        syncSupportPendingStatsFromList();
        break;
    }
  }

  function ensureSupportStreamStarted() {
    adminState.support.agentName = resolveCurrentAdminAgentName();
    if (runtime.supportStreamSub) return;
    if (typeof window.DataService?.subscribeToAdminSupport !== 'function') return;

    runtime.supportStreamSub = window.DataService.subscribeToAdminSupport({
      onStatus(status) {
        adminState.support.streamStatus = status;
        updateSupportDomSurgically();
      },
      onEvent(payload) {
        handleSupportStreamEvent(payload);
      },
    });
  }

  async function loadSupportTab() {
    adminState.support.agentName = resolveCurrentAdminAgentName();
    ensureSupportStreamStarted();
    adminState.support.loading = true;
    rerender();
    try {
      const data = await window.DataService.getAdminSupportSessions({ limit: 200 });
      adminState.support.sessions = data.sessions || [];
      if (data.kbStats) adminState.support.kbStats = data.kbStats;
      if (data.aiInfo) adminState.support.aiInfo = data.aiInfo;
      if (data.agentName) adminState.support.agentName = data.agentName;
      syncSupportPendingStatsFromList();

      if (
        !adminState.support.selectedSessionId ||
        !adminState.support.sessions.some(
          (s) => s.sessionId === adminState.support.selectedSessionId
        )
      ) {
        const ordered = getFilteredSupportSessions();
        if (ordered.length > 0) {
          await selectSupportSession(ordered[0].sessionId, false);
        } else {
          adminState.support.selectedSessionId = null;
        }
      } else {
        await selectSupportSession(adminState.support.selectedSessionId, false);
      }

      if (adminState.support.subTab === 'kb') {
        await loadSupportKbDocuments(false);
      }
    } catch (err) {
      toast(err?.message || 'Unable to load AI Technical Support queue.', true);
    } finally {
      adminState.support.loading = false;
      rerender();
      setTimeout(scrollSupportMessagesToBottom, 30);
    }
  }

  async function selectSupportSession(sessionId, shouldRerender = true) {
    adminState.support.selectedSessionId = sessionId;
    adminState.support.mobileShowChat = true;
    try {
      const data = await window.DataService.getAdminSupportSessionDetail(
        sessionId
      );
      if (data.session) upsertSupportSession(data.session);
      adminState.support.messagesBySession[sessionId] = data.messages || [];
    } catch (err) {
      toast(err?.message || 'Unable to load support conversation.', true);
    }
    if (shouldRerender && adminState.activeTab === 'support') {
      rerender();
      setTimeout(scrollSupportMessagesToBottom, 30);
    }
  }

  async function loadSupportKbDocuments(shouldRerender = true) {
    adminState.support.docsLoading = true;
    if (shouldRerender) rerender();
    try {
      const data = await window.DataService.getAdminSupportKbDocuments();
      adminState.support.documents = data.documents || [];
      if (data.stats) adminState.support.kbStats = data.stats;
      if (data.aiInfo) adminState.support.aiInfo = data.aiInfo;
    } catch (err) {
      toast(err?.message || 'Unable to load Knowledge Base documents.', true);
    } finally {
      adminState.support.docsLoading = false;
      if (shouldRerender) rerender();
    }
  }


  // ===========================================================================
  // TAB 8: AI TECHNICAL SUPPORT CONTROL CENTER (RAG & HITL)
  // ===========================================================================

  function supportStateBadgeClass(state) {
    if (state === 'WAITING_FOR_HUMAN') {
      return 'bg-amber-50 text-amber-800 border border-amber-200';
    }
    if (state === 'HUMAN_ACTIVE') {
      return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
    }
    return 'bg-blue-50 text-blue-700 border border-blue-200';
  }

  function supportStateLabel(state) {
    if (state === 'WAITING_FOR_HUMAN') return 'WAITING FOR ADMIN';
    if (state === 'HUMAN_ACTIVE') return 'ADMIN ACTIVE';
    return 'AI BOT ACTIVE';
  }

  function formatSupportTime(iso) {
    if (!iso) return '';
    try {
      const locale = window.I18n?.getLocale ? window.I18n.getLocale() : [];
      return new Date(iso).toLocaleTimeString(locale, {
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  }

  function renderSupportFilterButtonsHtml() {
    const sup = adminState.support;
    const waitingCount = sup.sessions.filter(
      (s) => s.state === 'WAITING_FOR_HUMAN'
    ).length;
    const humanCount = sup.sessions.filter(
      (s) => s.state === 'HUMAN_ACTIVE'
    ).length;
    const botCount = sup.sessions.filter(
      (s) => s.state === 'BOT_ACTIVE'
    ).length;

    const btns = [
      { id: 'ALL', label: `All (${sup.sessions.length})`, activeCls: 'bg-surface-1 text-slate-900 shadow-xs', idleCls: 'text-slate-600' },
      { id: 'WAITING_FOR_HUMAN', label: `Wait (${waitingCount})`, activeCls: 'bg-amber-500 text-truewhite shadow-xs', idleCls: 'text-amber-700' },
      { id: 'HUMAN_ACTIVE', label: `Admin (${humanCount})`, activeCls: 'bg-emerald-600 text-truewhite shadow-xs', idleCls: 'text-emerald-700' },
      { id: 'BOT_ACTIVE', label: `Bot (${botCount})`, activeCls: 'bg-brand-700 text-inverse shadow-xs', idleCls: 'text-brand-700' },
    ];

    return btns
      .map(
        (b) => `
      <button
        type="button"
        data-support-state-filter="${b.id}"
        class="py-1.5 rounded-lg transition-colors cursor-pointer ${
          sup.stateFilter === b.id ? b.activeCls : b.idleCls
        }"
      >
        ${escapeHtml(b.label)}
      </button>
    `
      )
      .join('');
  }

  function renderSupportQueueListHtml() {
    const sup = adminState.support;
    const filtered = getFilteredSupportSessions();
    if (sup.loading && sup.sessions.length === 0) {
      return `<div class="p-3">${renderSkeletonList(3)}</div>`;
    }
    if (filtered.length === 0) {
      return `
        <div class="p-8 text-center text-slate-500 text-xs space-y-1.5">
          <i data-lucide="headset" class="w-7 h-7 mx-auto text-slate-400"></i>
          <p class="font-semibold text-slate-700">No support conversations match</p>
          <p>Messages sent via the floating Technical Support widget appear here in real time.</p>
        </div>
      `;
    }

    return filtered
      .map((sess) => {
        const isSelected = sup.selectedSessionId === sess.sessionId;
        const isWaiting = sess.state === 'WAITING_FOR_HUMAN';
        return `
          <button
            type="button"
            data-select-support-session="${escapeHtml(sess.sessionId)}"
            class="w-full text-start p-3.5 hover:bg-surface-2 transition-colors block border-b border-line cursor-pointer ${
              isSelected
                ? 'bg-brand-50/70 border-s-4 border-s-brand-600'
                : isWaiting
                ? 'bg-amber-50/40'
                : ''
            }"
          >
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <span
                  class="w-2.5 h-2.5 rounded-full shrink-0 ${
                    sess.visitorOnline ? 'bg-emerald-500' : 'bg-slate-300'
                  }"
                  title="${sess.visitorOnline ? 'Online' : 'Offline'}"
                ></span>
                <span class="font-semibold text-xs text-slate-900 truncate">${escapeHtml(sess.visitorName || 'Visitor')}</span>
                ${
                  sess.userId
                    ? `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-gold-50 text-gold-700 border border-gold-200 shrink-0">Verified</span>`
                    : `<span class="text-[10px] font-mono text-slate-400 shrink-0">#${escapeHtml(sess.sessionId.slice(0, 6))}</span>`
                }
              </div>
              <span class="text-[11px] text-slate-400 shrink-0">${escapeHtml(formatSupportTime(sess.lastMessageAt))}</span>
            </div>

            <div class="mt-1.5 flex items-center gap-1.5">
              <span class="text-[10px] font-bold px-2 py-0.5 rounded-full ${supportStateBadgeClass(sess.state)}">
                ${supportStateLabel(sess.state)}
              </span>
              ${
                sess.assignedAgent && sess.state === 'HUMAN_ACTIVE'
                  ? `<span class="text-[11px] text-slate-500 truncate">· ${escapeHtml(sess.assignedAgent)}</span>`
                  : ''
              }
            </div>

            <p class="mt-1.5 text-xs text-slate-600 truncate">${escapeHtml(sess.lastMessagePreview || 'No messages yet')}</p>
            ${
              isWaiting && sess.escalationReason
                ? `<p class="mt-1 text-[11px] text-amber-700 font-medium truncate">Escalated: ${escapeHtml(sess.escalationReason)}</p>`
                : ''
            }
          </button>
        `;
      })
      .join('');
  }

  function renderSupportChatHeaderHtml(sess) {
    const sup = adminState.support;
    return `
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            id="admin-support-mobile-back"
            class="md:hidden px-2.5 py-1 rounded-lg border border-line text-xs font-semibold text-slate-600 hover:bg-surface-2 cursor-pointer"
          >
            Back
          </button>
          <span class="text-sm font-bold text-slate-900 truncate">
            ${
              sess.userId
                ? renderClickableStudentLink(
                    { userId: sess.userId, fullName: sess.visitorName },
                    'Student'
                  )
                : escapeHtml(sess.visitorName || 'Visitor')
            }
          </span>
          <span class="text-[10.5px] font-bold px-2.5 py-0.5 rounded-full ${supportStateBadgeClass(sess.state)}">
            ${supportStateLabel(sess.state)}
          </span>
          <span class="text-xs font-medium ${sess.visitorOnline ? 'text-emerald-600' : 'text-slate-400'}">
            ${sess.visitorOnline ? '● Online' : '○ Offline'}
          </span>
        </div>
        <div class="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
          <span class="font-mono">Session: ${escapeHtml(sess.sessionId.slice(0, 12))}</span>
          ${
            sess.studentUsername
              ? `<span class="text-slate-600 font-medium">· @${escapeHtml(sess.studentUsername)}</span>`
              : ''
          }
          ${
            sess.visitorEmail
              ? `<span class="text-brand-700 font-medium">· ${escapeHtml(sess.visitorEmail)}</span>`
              : ''
          }
          ${
            sess.assignedAgent
              ? `<span>· Agent: <strong>${escapeHtml(sess.assignedAgent)}</strong></span>`
              : ''
          }
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2 shrink-0">
        ${
          sess.state !== 'HUMAN_ACTIVE'
            ? `<button
                type="button"
                data-support-takeover="${escapeHtml(sess.sessionId)}"
                ${sup.actionBusy ? 'disabled' : ''}
                class="inline-flex items-center gap-1.5 px-3.5 min-h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-truewhite text-xs font-semibold shadow-xs cursor-pointer"
              >
                <i data-lucide="user-check" class="w-3.5 h-3.5"></i>
                <span>Take Over Chat</span>
              </button>`
            : `<button
                type="button"
                data-support-release="${escapeHtml(sess.sessionId)}"
                ${sup.actionBusy ? 'disabled' : ''}
                class="inline-flex items-center gap-1.5 px-3.5 min-h-9 rounded-xl bg-brand-700 hover:bg-brand-800 disabled:opacity-50 text-inverse text-xs font-semibold shadow-xs cursor-pointer"
              >
                <i data-lucide="bot" class="w-3.5 h-3.5"></i>
                <span>Release to Bot</span>
              </button>`
        }
        <button
          type="button"
          data-support-export="${escapeHtml(sess.sessionId)}"
          class="px-3 min-h-9 rounded-xl border border-line bg-surface-2 hover:bg-surface-3 text-slate-700 text-xs font-semibold cursor-pointer"
        >
          Export
        </button>
        <button
          type="button"
          data-support-ask-delete="${escapeHtml(sess.sessionId)}"
          class="px-3 min-h-9 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold cursor-pointer"
        >
          Delete
        </button>
      </div>
    `;
  }

  function renderSupportEscalationBannerHtml(sess) {
    return `
      <div class="text-xs text-amber-900">
        <strong class="font-bold">Escalation Pending:</strong>
        <span>${escapeHtml(sess.escalationReason || 'Student requested live Technical Support.')}</span>
      </div>
      <button
        type="button"
        data-support-takeover="${escapeHtml(sess.sessionId)}"
        class="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-truewhite text-xs font-bold shrink-0 cursor-pointer"
      >
        Take Over Now
      </button>
    `;
  }

  function renderSupportMessagesHtml(sess) {
    const sup = adminState.support;
    const messages = sup.messagesBySession[sess.sessionId] || [];
    const botTyping = Boolean(sup.botTypingSessions[sess.sessionId]);

    if (messages.length === 0 && !botTyping) {
      return `
        <div class="h-full flex items-center justify-center text-xs text-slate-400 py-12">
          No messages in this support conversation yet.
        </div>
      `;
    }

    const itemsHtml = messages
      .map((msg) => {
        if (msg.sender === 'system') {
          return `
            <div class="flex justify-center">
              <div class="bg-surface-2 border border-line text-slate-600 text-[11px] font-medium px-3.5 py-1 rounded-full">
                <span>${escapeHtml(msg.content)}</span>
                <span class="opacity-70 ms-1">· ${escapeHtml(formatSupportTime(msg.createdAt))}</span>
              </div>
            </div>
          `;
        }

        const isUser = msg.sender === 'user';
        const isBot = msg.sender === 'bot';
        const senderLabel = isUser
          ? sess.visitorName || 'Visitor'
          : isBot
          ? 'AI Assistant'
          : (msg.metadata && msg.metadata.agentName) || sup.agentName;
        const sources =
          isBot && msg.metadata && Array.isArray(msg.metadata.sources)
            ? msg.metadata.sources
            : [];
        const confidence =
          isBot && msg.metadata && typeof msg.metadata.confidence === 'number'
            ? msg.metadata.confidence
            : null;

        return `
          <div class="flex flex-col ${isUser ? 'items-start' : 'items-end'}">
            <div class="max-w-[82%] sm:max-w-[74%]">
              <div class="text-[11px] font-medium text-slate-500 mb-1 px-1 flex items-center gap-1.5 ${isUser ? 'justify-start' : 'justify-end'}">
                <span>${escapeHtml(senderLabel)}</span>
                <span>·</span>
                <span>${escapeHtml(formatSupportTime(msg.createdAt))}</span>
              </div>
              <div
                dir="auto"
                class="px-4 py-2.5 rounded-2xl text-xs sm:text-sm whitespace-pre-wrap break-words shadow-xs ${
                  isUser
                    ? 'bg-surface-1 border border-line text-slate-900 rounded-bl-xs'
                    : isBot
                    ? 'bg-brand-700 text-inverse rounded-br-xs'
                    : 'bg-emerald-600 text-truewhite rounded-br-xs'
                }"
              >${escapeHtml(msg.content)}</div>
              ${
                sources.length > 0
                  ? `<div class="mt-1.5 flex flex-wrap justify-end gap-1">
                      ${
                        confidence !== null
                          ? `<span class="text-[10.5px] bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded-md font-medium">Confidence: ${Math.round(confidence * 100)}%</span>`
                          : ''
                      }
                      ${sources
                        .map(
                          (src) =>
                            `<span class="text-[10.5px] bg-surface-1 text-slate-600 border border-line px-2 py-0.5 rounded-md">${escapeHtml(src.documentTitle || 'KB')} (${Math.round((src.score || 0) * 100)}%)</span>`
                        )
                        .join('')}
                    </div>`
                  : ''
              }
            </div>
          </div>
        `;
      })
      .join('');

    const typingHtml = botTyping
      ? `<div class="flex justify-end">
           <div class="bg-blue-50 border border-blue-200 text-blue-700 text-xs font-medium px-3.5 py-2 rounded-2xl">
             AI is generating a response… (click <strong>Take Over Chat</strong> to abort)
           </div>
         </div>`
      : '';

    return itemsHtml + typingHtml;
  }

  function renderSupportComposerHintHtml(sess) {
    if (sess.state === 'WAITING_FOR_HUMAN') {
      return `<span class="text-amber-700 font-medium">AI is paused while waiting for Technical Support Admin.</span><span>Shift+Enter for new line</span>`;
    }
    if (sess.state === 'HUMAN_ACTIVE') {
      return `<span class="text-emerald-700 font-medium">Admin lock active — AI will not respond until you click "Release to Bot".</span><span>Shift+Enter for new line</span>`;
    }
    return `<span>AI is currently active. Sending a reply or clicking Take Over immediately locks this chat to Admin mode.</span><span>Shift+Enter for new line</span>`;
  }

  function renderSupportInboxSubTab() {
    const sup = adminState.support;
    const selectedSess =
      sup.sessions.find((s) => s.sessionId === sup.selectedSessionId) || null;

    return `
      <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm overflow-hidden flex flex-col md:flex-row h-[640px]">
        <!-- Left Queue -->
        <aside class="w-full md:w-80 lg:w-96 border-b md:border-b-0 md:border-e border-line flex flex-col min-h-0 shrink-0 ${
          sup.mobileShowChat && selectedSess ? 'hidden md:flex' : 'flex'
        }">
          <div class="p-3 border-b border-line space-y-2.5 bg-surface-1">
            <input
              id="admin-support-inbox-search"
              type="search"
              value="${escapeHtml(sup.search)}"
              placeholder="Search student, email, or message…"
              class="w-full px-3 py-1.5 rounded-xl border border-line bg-surface-2 text-xs text-slate-900 focus:bg-surface-1 focus:border-brand-500 outline-none"
            />
            <div id="admin-support-filter-counts" class="grid grid-cols-4 gap-1 bg-surface-2 p-1 rounded-xl text-[11px] font-semibold">
              ${renderSupportFilterButtonsHtml()}
            </div>
          </div>

          <div id="admin-support-queue-list" class="flex-1 overflow-y-auto">
            ${renderSupportQueueListHtml()}
          </div>
        </aside>

        <!-- Right Conversation -->
        <section class="flex-1 flex flex-col min-w-0 min-h-0 bg-surface-0 ${
          sup.mobileShowChat && selectedSess ? 'flex' : 'hidden md:flex'
        }">
          ${
            !selectedSess
              ? `<div class="flex-1 flex items-center justify-center p-8 text-center">
                   <div class="max-w-md space-y-3">
                     <div class="w-12 h-12 mx-auto rounded-2xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center">
                       <i data-lucide="headset" class="w-6 h-6"></i>
                     </div>
                     <h3 class="text-base font-bold text-slate-900">Select a support conversation</h3>
                     <p class="text-xs text-slate-500 leading-relaxed">
                       Monitor AI replies in real time, respond to student escalations, or click <strong>Take Over Chat</strong> to serve as the live Technical Support Agent.
                     </p>
                   </div>
                 </div>`
              : `
                <div id="admin-support-chat-header" class="bg-surface-1 border-b border-line px-4 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
                  ${renderSupportChatHeaderHtml(selectedSess)}
                </div>

                <div id="admin-support-escalation-banner" class="bg-amber-50 border-b border-amber-200 px-4 py-2.5 flex items-center justify-between gap-3 shrink-0 ${
                  selectedSess.state === 'WAITING_FOR_HUMAN' ? '' : 'hidden'
                }">
                  ${renderSupportEscalationBannerHtml(selectedSess)}
                </div>

                <div id="admin-support-messages-stream" class="flex-1 overflow-y-auto p-4 space-y-3.5">
                  ${renderSupportMessagesHtml(selectedSess)}
                </div>

                <form id="admin-support-reply-form" class="bg-surface-1 border-t border-line p-3.5 shrink-0">
                  <div class="flex items-end gap-2.5">
                    <textarea
                      id="admin-support-reply-input"
                      rows="2"
                      placeholder="${
                        selectedSess.state === 'HUMAN_ACTIVE'
                          ? `Reply as ${escapeHtml(sup.agentName)}… (Enter to send)`
                          : `Type a reply to Take Over & respond as ${escapeHtml(sup.agentName)}…`
                      }"
                      class="flex-1 resize-none rounded-xl border border-line bg-surface-2 focus:bg-surface-1 px-3.5 py-2 text-xs sm:text-sm text-slate-900 outline-none focus:border-brand-500"
                    >${escapeHtml(sup.replyText || '')}</textarea>
                    <button
                      type="button"
                      id="admin-support-suggest-btn"
                      ${sup.suggestBusy ? 'disabled' : ''}
                      title="Draft a grounded reply using Knowledge Base RAG"
                      class="px-3.5 h-[44px] rounded-xl border border-line bg-surface-2 hover:bg-surface-3 disabled:opacity-50 text-slate-700 font-semibold text-xs shrink-0 cursor-pointer"
                    >
                      ${sup.suggestBusy ? 'Drafting…' : 'Suggest Reply'}
                    </button>
                    <button
                      type="submit"
                      id="admin-support-send-btn"
                      class="px-4 h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-truewhite font-semibold text-xs sm:text-sm shrink-0 cursor-pointer"
                    >
                      Send
                    </button>
                  </div>
                  <div id="admin-support-composer-hint" class="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    ${renderSupportComposerHintHtml(selectedSess)}
                  </div>
                </form>
              `
          }
        </section>
      </div>
    `;
  }

  function renderSupportKbSubTab() {
    const sup = adminState.support;
    const ai = sup.aiInfo || {};
    const kb = sup.kbStats || { documentCount: 0, chunkCount: 0, embeddingModels: [] };
    const embedSnippet = `<script src="${window.location.origin}/widget.js" data-title="Almaarefa Technical Support" data-color="#0b6e7c"></script>`;

    return `
      <div class="space-y-5">
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div class="campus-card bg-surface-1 rounded-2xl border border-line p-4">
            <div class="text-[11px] font-semibold text-slate-500 uppercase">KB Documents</div>
            <div class="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">${Number(kb.documentCount || 0)}</div>
          </div>
          <div class="campus-card bg-surface-1 rounded-2xl border border-line p-4">
            <div class="text-[11px] font-semibold text-slate-500 uppercase">Indexed Chunks</div>
            <div class="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">${Number(kb.chunkCount || 0)}</div>
          </div>
          <div class="campus-card bg-surface-1 rounded-2xl border border-line p-4">
            <div class="text-[11px] font-semibold text-slate-500 uppercase">AI Chat Model</div>
            <div class="text-sm font-bold text-brand-700 mt-1 truncate">${
              ai.configured
                ? `${escapeHtml(ai.provider || '')} / ${escapeHtml(ai.chatModel || '')}`
                : 'Local BM25 Grounded FAQ'
            }</div>
          </div>
          <div class="campus-card bg-surface-1 rounded-2xl border border-line p-4">
            <div class="text-[11px] font-semibold text-slate-500 uppercase">Retrieval Engine</div>
            <div class="text-sm font-bold text-slate-800 mt-1 truncate">${
              ai.configured
                ? escapeHtml(ai.embeddingModel || 'Hybrid Vector + BM25')
                : 'BM25 Lexical Search'
            }</div>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div class="campus-card bg-surface-1 rounded-2xl border border-line p-5 shadow-sm">
            <h3 class="text-sm font-bold text-slate-900">Add Text or Markdown</h3>
            <p class="text-xs text-slate-500 mt-0.5">Automatically chunked (~500 chars with overlap) and indexed in PostgreSQL for RAG retrieval.</p>
            <form id="admin-support-kb-text-form" class="mt-4 space-y-3">
              <div class="grid grid-cols-3 gap-2.5">
                <input
                  id="support-kb-title-input"
                  type="text"
                  value="${escapeHtml(sup.kbTitle)}"
                  placeholder="Document title (e.g. Exam Rules)"
                  required
                  class="col-span-2 px-3 py-2 rounded-xl border border-line bg-surface-2 focus:bg-surface-1 text-xs outline-none focus:border-brand-500"
                />
                <select
                  id="support-kb-type-select"
                  class="px-3 py-2 rounded-xl border border-line bg-surface-2 text-xs font-semibold text-slate-700 outline-none"
                >
                  <option value="markdown" ${sup.kbSourceType === 'markdown' ? 'selected' : ''}>Markdown</option>
                  <option value="text" ${sup.kbSourceType === 'text' ? 'selected' : ''}>Plain Text</option>
                </select>
              </div>
              <textarea
                id="support-kb-content-input"
                rows="6"
                required
                placeholder="Paste university policy, FAQ, or technical troubleshooting steps here…"
                class="w-full px-3 py-2.5 rounded-xl border border-line bg-surface-2 focus:bg-surface-1 text-xs outline-none focus:border-brand-500"
              >${escapeHtml(sup.kbContent)}</textarea>
              <button
                type="submit"
                ${sup.kbBusy ? 'disabled' : ''}
                class="w-full min-h-9 rounded-xl bg-brand-700 hover:bg-brand-800 disabled:opacity-50 text-inverse font-semibold text-xs cursor-pointer"
              >
                ${sup.kbBusy ? 'Chunking & Indexing…' : 'Ingest & Index Document'}
              </button>
            </form>
          </div>

          <div class="space-y-5">
            <div class="campus-card bg-surface-1 rounded-2xl border border-line p-5 shadow-sm">
              <h3 class="text-sm font-bold text-slate-900">Upload .txt or .md File</h3>
              <p class="text-xs text-slate-500 mt-0.5">Upload campus documentation files up to 5 MB into the Knowledge Base.</p>
              <form id="admin-support-kb-file-form" class="mt-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <input
                  id="support-kb-file-input"
                  type="file"
                  accept=".txt,.md,.markdown"
                  required
                  class="flex-1 text-xs text-slate-600 file:me-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-brand-50 file:text-brand-700"
                />
                <button
                  type="submit"
                  ${sup.kbBusy ? 'disabled' : ''}
                  class="px-4 min-h-9 rounded-xl bg-brand-700 hover:bg-brand-800 disabled:opacity-50 text-truewhite text-xs font-semibold cursor-pointer"
                >
                  Upload &amp; Index
                </button>
              </form>
            </div>

            <div class="campus-card bg-surface-1 rounded-2xl border border-line p-5 shadow-sm">
              <h3 class="text-sm font-bold text-slate-900">Test RAG Retrieval</h3>
              <p class="text-xs text-slate-500 mt-0.5">Verify similarity scores and retrieved chunks before going live.</p>
              <form id="admin-support-kb-search-form" class="mt-3 flex gap-2">
                <input
                  id="support-kb-search-input"
                  type="text"
                  value="${escapeHtml(sup.kbSearchQuery)}"
                  placeholder="Ask a sample student question…"
                  required
                  class="flex-1 px-3 py-2 rounded-xl border border-line bg-surface-2 focus:bg-surface-1 text-xs outline-none focus:border-brand-500"
                />
                <button
                  type="submit"
                  ${sup.kbSearchBusy ? 'disabled' : ''}
                  class="px-4 min-h-9 rounded-xl bg-brand-700 hover:bg-brand-800 disabled:opacity-50 text-inverse text-xs font-semibold cursor-pointer"
                >
                  ${sup.kbSearchBusy ? 'Searching…' : 'Search'}
                </button>
              </form>
              ${
                sup.kbSearchResults !== null
                  ? `<div class="mt-3 space-y-2 max-h-48 overflow-y-auto">
                      ${
                        sup.kbSearchResults.length === 0
                          ? `<div class="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                               No chunks exceeded the similarity threshold — this query will trigger <strong>[ESCALATE]</strong> to Technical Support.
                             </div>`
                          : sup.kbSearchResults
                              .map(
                                (res) => `
                              <div class="text-xs bg-surface-2 border border-line rounded-xl p-2.5">
                                <div class="flex items-center justify-between font-semibold text-slate-800">
                                  <span>${escapeHtml(res.documentTitle)} (chunk #${Number(res.chunkIndex)})</span>
                                  <span class="text-emerald-700">Score: ${Number(res.score || 0).toFixed(3)}</span>
                                </div>
                                <p class="text-slate-600 mt-1 whitespace-pre-wrap">${escapeHtml(res.content)}</p>
                              </div>
                            `
                              )
                              .join('')
                      }
                    </div>`
                  : ''
              }
            </div>
          </div>
        </div>

        <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm overflow-hidden">
          <div class="px-5 py-3.5 border-b border-line flex items-center justify-between">
            <h3 class="text-sm font-bold text-slate-900">Indexed Knowledge Base Documents</h3>
            <button type="button" id="admin-support-kb-refresh" class="text-xs font-semibold text-brand-700 hover:underline cursor-pointer">Refresh</button>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-start text-xs">
              <thead class="bg-surface-2 text-[11px] text-slate-500 uppercase border-b border-line">
                <tr>
                  <th class="px-5 py-3 text-start">Title</th>
                  <th class="px-5 py-3 text-start">Type</th>
                  <th class="px-5 py-3 text-start">Chunks</th>
                  <th class="px-5 py-3 text-start">Size</th>
                  <th class="px-5 py-3 text-start">Engine / Model</th>
                  <th class="px-5 py-3 text-end">Action</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-line">
                ${
                  sup.docsLoading
                    ? `<tr><td colspan="6" class="px-5 py-6 text-center text-slate-500">Loading documents…</td></tr>`
                    : sup.documents.length === 0
                    ? `<tr><td colspan="6" class="px-5 py-8 text-center text-slate-500">No documents indexed yet. Add text, Markdown, or upload a .txt/.md file above.</td></tr>`
                    : sup.documents
                        .map(
                          (doc) => `
                        <tr class="hover:bg-surface-2/60">
                          <td class="px-5 py-3 font-semibold text-slate-900">${escapeHtml(doc.title)}</td>
                          <td class="px-5 py-3"><span class="px-2 py-0.5 rounded-md bg-surface-2 border border-line text-slate-700 font-medium">${escapeHtml(doc.sourceType)}</span></td>
                          <td class="px-5 py-3 text-slate-600">${Number(doc.chunkCount)}</td>
                          <td class="px-5 py-3 text-slate-600">${Number(doc.charCount).toLocaleString()} chars</td>
                          <td class="px-5 py-3 font-mono text-slate-500">${escapeHtml(doc.embeddingModel || '—')}</td>
                          <td class="px-5 py-3 text-end">
                            <button type="button" data-support-delete-doc="${escapeHtml(doc.documentId)}" class="font-semibold text-red-700 hover:underline cursor-pointer">Delete</button>
                          </td>
                        </tr>
                      `
                        )
                        .join('')
                }
              </tbody>
            </table>
          </div>
        </div>

        <div class="rounded-2xl bg-[#0f172a] text-truewhite p-5 border border-line">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 class="text-sm font-bold">Embed Support Widget Snippet</h3>
              <p class="text-xs text-inverse-muted mt-0.5">Already embedded across Almaarefa Network. Use this tag to embed on additional campus portals.</p>
            </div>
            <button type="button" id="admin-support-copy-snippet" class="px-3.5 min-h-8 rounded-lg bg-brand-700 hover:bg-brand-600 text-inverse text-xs font-semibold cursor-pointer">
              Copy Snippet
            </button>
          </div>
          <pre class="mt-3 p-3 rounded-xl bg-black/40 text-[11px] font-mono text-emerald-300 overflow-x-auto">${escapeHtml(embedSnippet)}</pre>
        </div>
      </div>
    `;
  }

  function renderSupportTab() {
    const sup = adminState.support;
    const ai = sup.aiInfo || {};
    const kb = sup.kbStats || { documentCount: 0, chunkCount: 0 };
    const waitingCount = sup.sessions.filter(
      (s) => s.state === 'WAITING_FOR_HUMAN'
    ).length;
    const live = sup.streamStatus === 'live';

    return `
      <div id="admin-support-root" class="space-y-4">
        <!-- Control Center Header & Sub-Tab Bar -->
        <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-10 h-10 rounded-xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center shrink-0">
              <i data-lucide="headset" class="w-5 h-5"></i>
            </div>
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <h2 class="text-sm font-bold text-slate-900">AI Technical Support Control Center</h2>
                <span id="admin-support-stream-badge" class="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                  live
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-surface-2 text-slate-600 border-line'
                }">
                  <span class="w-2 h-2 rounded-full ${live ? 'bg-emerald-500' : 'bg-slate-400 animate-pulse'}"></span>
                  <span>${live ? 'Live' : 'Connecting'}</span>
                </span>
              </div>
              <p class="text-[11px] text-slate-500 truncate mt-0.5">
                Technical Support Agent: <strong class="text-slate-800">${escapeHtml(sup.agentName)}</strong> ·
                Engine: <strong class="text-slate-800">${ai.configured ? `${escapeHtml(ai.provider)} (${escapeHtml(ai.chatModel)})` : 'Local BM25 KB + Live HITL'}</strong> ·
                KB: <strong>${Number(kb.documentCount || 0)}</strong> docs / <strong>${Number(kb.chunkCount || 0)}</strong> chunks
              </p>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <div class="inline-flex items-center bg-surface-2 p-1 rounded-xl border border-line">
              <button
                type="button"
                data-support-subtab="inbox"
                class="inline-flex items-center gap-1.5 px-3 min-h-8 rounded-lg text-xs font-semibold cursor-pointer ${
                  sup.subTab === 'inbox'
                    ? 'bg-surface-1 text-brand-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }"
              >
                <span>Live Support Chats</span>
                <span id="admin-support-waiting-badge" class="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500 text-truewhite ${
                  waitingCount > 0 ? '' : 'hidden'
                }">${waitingCount}</span>
              </button>
              <button
                type="button"
                data-support-subtab="kb"
                class="inline-flex items-center gap-1.5 px-3 min-h-8 rounded-lg text-xs font-semibold cursor-pointer ${
                  sup.subTab === 'kb'
                    ? 'bg-surface-1 text-brand-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }"
              >
                <span>Knowledge Base (RAG)</span>
              </button>
            </div>
            <button
              type="button"
              id="admin-support-sound-btn"
              class="px-3 min-h-8 rounded-xl border border-line bg-surface-2 hover:bg-surface-3 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              ${sup.soundEnabled ? 'Sound: On' : 'Sound: Muted'}
            </button>
          </div>
        </div>

        ${
          ai.configured === false
            ? `<div class="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-900">
                 <strong>Local Mode Active:</strong> <code class="px-1 py-0.5 rounded bg-amber-100">LLM_API_KEY</code> is not set in <code class="px-1 py-0.5 rounded bg-amber-100">backend/.env</code>. Local BM25 Knowledge Base FAQ replies &amp; live Admin takeover work right now; add an OpenAI or Gemini API key to enable neural vector embeddings &amp; token streaming.
               </div>`
            : ''
        }

        ${sup.subTab === 'kb' ? renderSupportKbSubTab() : renderSupportInboxSubTab()}
      </div>
    `;
  }


  Object.assign(A, {
    resolveCurrentAdminAgentName,
    playSupportAlertSound,
    upsertSupportSession,
    syncSupportPendingStatsFromList,
    getFilteredSupportSessions,
    scrollSupportMessagesToBottom,
    updateSupportDomSurgically,
    handleSupportStreamEvent,
    ensureSupportStreamStarted,
    loadSupportTab,
    selectSupportSession,
    loadSupportKbDocuments,
    renderSupportTab,
  });
})();
