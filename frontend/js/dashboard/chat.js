(function () {
  const D = window.DashboardApp;
  const { pluralize, escapeHtml, safeUrl } = window.Validators;
  const {
    state,
    ACCEPTED_POST_FILE_ATTR,
    getCurrentUserId,
    formatTimeShort,
    formatFileSize,
    getFileMeta,
    isProtectedFileUrl,
    isUserRestrictedOrMuted,
    renderWriteRestrictionBanner,
    updateBrowserUrl,
    renderShell,
    leaveAdminSectionIfNeeded,
  } = D;

  let chatSubscription = null;

  function closeChatStream() {
    if (chatSubscription) {
      chatSubscription.close();
      chatSubscription = null;
    }
    state.chat.status = 'disconnected';
  }


  function renderChatAttachmentList(attachments, isMine, isClubChat) {
    if (!Array.isArray(attachments) || !attachments.length) return '';
    return `
      <ul class="mt-2 space-y-1.5">
        ${attachments
          .map((att) => {
            const meta = getFileMeta(att.name, att.mimeType, att.type);
            const visibility =
              att.visibility || (isClubChat ? 'CLUB_PRIVATE' : 'PUBLIC');
            const safeAttUrl = safeUrl(att.url);
            const isPrivate = isProtectedFileUrl(safeAttUrl, visibility);
            return `
              <li class="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-xs ${
                isMine
                  ? 'bg-white/10 border-white/25 text-inverse'
                  : 'bg-surface-1 border-line text-slate-800'
              }">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="text-[10px] font-bold px-1.5 py-0.5 rounded border ${meta.badgeCls} shrink-0">${meta.label}</span>
                  <span class="font-medium truncate max-w-[180px]">${escapeHtml(att.name || 'File')}</span>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  ${
                    safeAttUrl && (meta.isPdf || meta.isImage)
                      ? `<button type="button" data-preview-file data-file-name="${escapeHtml(att.name)}" data-file-url="${escapeHtml(safeAttUrl)}" data-file-mime="${escapeHtml(att.mimeType || '')}" data-file-type="${escapeHtml(att.type || '')}" data-file-visibility="${escapeHtml(visibility)}" class="px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                          isMine
                            ? 'bg-white/15 hover:bg-white/25 text-inverse'
                            : 'bg-surface-2 hover:bg-surface-1 border border-line text-slate-700'
                        }">Preview</button>`
                      : ''
                  }
                  ${
                    !safeAttUrl
                      ? '<span class="text-[11px] opacity-70">Blocked</span>'
                      : isPrivate
                      ? `<button type="button" data-download-file data-file-name="${escapeHtml(att.name)}" data-file-url="${escapeHtml(safeAttUrl)}" data-file-visibility="${escapeHtml(visibility)}" class="px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                          isMine
                            ? 'bg-white/20 hover:bg-white/30 text-inverse'
                            : 'bg-brand-700 hover:bg-brand-800 text-inverse'
                        }">Download</button>`
                      : `<a href="${escapeHtml(safeAttUrl)}" download="${escapeHtml(att.name || 'file')}" target="_blank" rel="noopener noreferrer" class="px-2 py-1 rounded-md text-[11px] font-semibold ${
                          isMine
                            ? 'bg-white/20 hover:bg-white/30 text-inverse'
                            : 'bg-brand-700 hover:bg-brand-800 text-inverse'
                        }">Download</a>`
                  }
                </div>
              </li>
            `;
          })
          .join('')}
      </ul>
    `;
  }

  function renderChatMessageItems(messages) {
    const myId = getCurrentUserId();
    const isClubChat = state.chat.roomType === 'club';
    if (!messages.length) {
      return `
        <div class="py-12 text-center space-y-2">
          <i data-lucide="message-circle" class="w-8 h-8 text-slate-400 mx-auto"></i>
          <p class="text-sm font-semibold text-slate-900">No messages yet</p>
          <p class="text-xs text-slate-600">Start the conversation with your peers below.</p>
        </div>
      `;
    }

    return messages
      .map((msg) => {
        const isMine = msg.senderId === myId || msg.sender?.userId === myId;
        const senderName = msg.sender?.fullName || 'Student';
        const attsHtml = renderChatAttachmentList(msg.attachments, isMine, isClubChat);
        return `
          <div class="group flex ${isMine ? 'justify-end' : 'justify-start'}" data-chat-msg-id="${escapeHtml(msg.messageId)}">
            <div class="max-w-[82%] sm:max-w-[72%] space-y-1">
              <div class="flex items-center gap-2 text-[11px] text-slate-500 ${isMine ? 'justify-end' : 'justify-start'}">
                <span class="font-semibold text-slate-700">${escapeHtml(isMine ? 'You' : senderName)}</span>
                <span>${formatTimeShort(msg.createdAt)}</span>
                ${
                  !isMine
                    ? `<button
                        type="button"
                        data-report-chat-message="${escapeHtml(msg.messageId)}"
                        title="Report spam or abuse"
                        class="inline-flex items-center gap-0.5 text-[10px] font-semibold text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                      >
                        <i data-lucide="flag" class="w-3 h-3"></i>
                        <span>Report</span>
                      </button>`
                    : ''
                }
                ${
                  state.user?.role === 'ADMIN'
                    ? `${
                        !isMine && msg.sender?.userId
                          ? `<button
                              type="button"
                              data-open-admin-dossier="${escapeHtml(msg.sender.userId)}"
                              title="Open sender moderation dossier"
                              class="inline-flex items-center gap-0.5 text-[10px] font-semibold text-brand-700 hover:underline transition-colors cursor-pointer"
                            >
                              <i data-lucide="shield-alert" class="w-3 h-3"></i>
                              <span>Dossier</span>
                            </button>`
                          : ''
                      }
                      <button
                        type="button"
                        data-admin-delete-chat-msg="${escapeHtml(msg.messageId)}"
                        title="Delete chat message as moderator"
                        class="inline-flex items-center gap-0.5 text-[10px] font-semibold text-red-600 hover:text-red-700 transition-colors cursor-pointer"
                      >
                        <i data-lucide="trash-2" class="w-3 h-3"></i>
                        <span>Delete</span>
                      </button>`
                    : ''
                }
              </div>
              <div class="px-3.5 py-2.5 rounded-2xl text-sm ${
                isMine
                  ? 'bg-brand-700 text-inverse rounded-te-sm'
                  : 'bg-surface-2 border border-line text-slate-800 rounded-ts-sm'
              }">
                ${msg.content ? `<div dir="auto" class="whitespace-pre-wrap break-words">${escapeHtml(msg.content)}</div>` : ''}
                ${attsHtml}
              </div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function renderChatSection() {
    const { chat } = state;
    const backTarget = chat.roomType === 'club' ? 'clubs' : 'courses';
    const backLabel = chat.roomType === 'club' ? 'Back to Clubs' : 'Back to Course Groups';
    const statusBadge =
      chat.status === 'live'
        ? '<span class="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>Live</span>'
        : chat.status === 'connecting' || chat.status === 'reconnecting'
        ? '<span class="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">Connecting…</span>'
        : '<span class="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-line">Offline</span>';

    return `
      <div class="space-y-4">
        <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <button type="button" data-close-chat="${backTarget}" class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-brand-700 bg-surface-2 hover:bg-brand-50 border border-line px-3 min-h-9 rounded-lg cursor-pointer shrink-0">
              <i data-lucide="arrow-left" class="w-4 h-4 rtl-flip"></i>
              <span>${backLabel}</span>
            </button>
            <div class="min-w-0">
              <h1 class="text-base sm:text-lg font-bold text-slate-900 truncate">
                ${escapeHtml(chat.room?.title || (chat.roomType === 'club' ? 'Club Chat' : 'Course Chat'))}
              </h1>
              <p class="text-xs text-slate-500 truncate">
                ${
                  chat.room
                    ? `${escapeHtml(chat.room.subtitle || '')} · ${pluralize(chat.room.membersCount || 0, 'member')}`
                    : chat.roomType === 'club'
                    ? 'Members-only club discussion'
                    : 'Enrolled students course discussion'
                }
              </p>
            </div>
          </div>
          ${!chat.error && !chat.loading ? statusBadge : ''}
        </div>

        ${
          chat.loading
            ? `<div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-8 text-center space-y-3">
                <div class="w-6 h-6 border-2 border-brand-600 border-t-transparent rounded-full animate-spin mx-auto"></div>
                <p class="text-sm text-slate-600">Loading chat messages…</p>
              </div>`
            : chat.error
            ? `<div class="bg-surface-1 rounded-2xl border border-red-200 shadow-sm p-8 text-center space-y-3">
                <i data-lucide="${chat.errorCode === 'NOT_ENROLLED' || chat.errorCode === 'NOT_CLUB_MEMBER' ? 'lock' : 'alert-circle'}" class="w-8 h-8 text-red-600 mx-auto"></i>
                <h2 class="text-base font-bold text-slate-900">Unable to open chat</h2>
                <p class="text-sm text-slate-600 max-w-md mx-auto">${escapeHtml(chat.error)}</p>
                <div class="flex items-center justify-center gap-2 pt-1">
                  <button type="button" data-close-chat="${backTarget}" class="bg-surface-2 border border-line hover:bg-surface-3 text-slate-700 text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer">
                    ${backLabel}
                  </button>
                  <button type="button" id="retry-chat-btn" class="bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer">
                    Retry
                  </button>
                </div>
              </div>`
            : `<div class="bg-surface-1 rounded-2xl border border-line shadow-sm flex flex-col h-[65dvh] min-h-[420px]">
                <div id="chat-messages-list" class="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
                  ${renderChatMessageItems(chat.messages)}
                </div>
                ${
                  chat.pendingFiles?.length
                    ? `<div class="px-3 sm:px-4 pt-2.5 border-t border-line flex flex-wrap gap-2 bg-surface-2/60">
                        ${chat.pendingFiles
                          .map(
                            (f, idx) => `
                          <span class="inline-flex items-center gap-1.5 text-xs bg-surface-1 border border-line px-2.5 py-1 rounded-lg">
                            <i data-lucide="file-text" class="w-3.5 h-3.5 text-brand-600 shrink-0"></i>
                            <span class="truncate max-w-[180px] font-medium">${escapeHtml(f.name)}</span>
                            <span class="text-[11px] text-slate-500">${formatFileSize(f.size)}</span>
                            <button type="button" data-remove-chat-file="${idx}" class="text-slate-500 hover:text-red-600 cursor-pointer" aria-label="Remove file">
                              <i data-lucide="x" class="w-3.5 h-3.5"></i>
                            </button>
                          </span>
                        `
                          )
                          .join('')}
                      </div>`
                    : ''
                }
                ${
                  isUserRestrictedOrMuted().blocked
                    ? `<div class="p-3 sm:p-4 border-t border-line">${renderWriteRestrictionBanner()}</div>`
                    : `<form id="chat-message-form" class="p-3 sm:p-4 border-t border-line space-y-1.5">
                        <div class="flex items-center gap-2">
                          <label for="chat-file-input" title="Attach PDF or file" class="inline-flex items-center justify-center w-10 h-10 rounded-lg border border-line bg-surface-2 hover:bg-brand-50 text-slate-600 hover:text-brand-700 cursor-pointer shrink-0">
                            <i data-lucide="paperclip" class="w-4 h-4"></i>
                            <input id="chat-file-input" type="file" multiple accept="${ACCEPTED_POST_FILE_ATTR}" class="sr-only" />
                          </label>
                          <label for="chat-message-input" class="sr-only">Write a chat message</label>
                          <input
                            id="chat-message-input"
                            dir="auto"
                            type="text"
                            maxlength="4000"
                            autocomplete="off"
                            value="${escapeHtml(chat.draft || '')}"
                            placeholder="Message ${escapeHtml(chat.room?.title || 'this room')}…"
                            class="flex-1 text-sm bg-surface-2 border border-line rounded-lg px-3.5 py-2.5 focus:bg-surface-1 focus:border-brand-500 outline-none"
                          />
                          <button
                            type="submit"
                            id="chat-send-btn"
                            ${chat.sending ? 'disabled' : ''}
                            class="inline-flex items-center gap-1.5 bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-inverse text-sm font-semibold px-4 min-h-10 rounded-lg cursor-pointer shrink-0"
                          >
                            <i data-lucide="send" class="w-4 h-4"></i>
                            <span>${chat.sending ? 'Sending…' : 'Send'}</span>
                          </button>
                        </div>
                        ${
                          chat.roomType === 'club'
                            ? `<p class="text-[11px] text-slate-500 flex items-center gap-1"><i data-lucide="lock" class="w-3 h-3"></i><span>Files uploaded in club chat are private to active club members only.</span></p>`
                            : ''
                        }
                      </form>`
                }
              </div>`
        }
      </div>
    `;
  }


  function scrollChatToBottom() {
    requestAnimationFrame(() => {
      const list = document.getElementById('chat-messages-list');
      if (list) list.scrollTop = list.scrollHeight;
    });
  }

  function appendChatMessage(msg) {
    if (!msg || !msg.messageId) return;
    if (
      state.activeSection !== 'chat' ||
      state.chat.roomId !== msg.roomId ||
      state.chat.roomType !== msg.roomType
    ) {
      return;
    }
    if (state.chat.messages.some((m) => m.messageId === msg.messageId)) {
      return;
    }
    state.chat.messages = [...state.chat.messages, msg];
    const listEl = document.getElementById('chat-messages-list');
    if (listEl) {
      listEl.innerHTML = renderChatMessageItems(state.chat.messages);
      if (window.lucide) window.lucide.createIcons();
      if (window.I18n?.translateSubtree) window.I18n.translateSubtree(listEl);
      scrollChatToBottom();
    } else {
      renderShell();
      scrollChatToBottom();
    }
  }


  async function openChat(roomType, roomId) {
    closeChatStream();
    leaveAdminSectionIfNeeded('chat');
    state.activeSection = 'chat';
    state.chat = {
      roomType,
      roomId,
      room: null,
      messages: [],
      loading: true,
      error: null,
      errorCode: null,
      draft: '',
      pendingFiles: [],
      sending: false,
      status: 'connecting',
    };
    const nextUrl = `/index.html?tab=chat&roomType=${encodeURIComponent(roomType)}&roomId=${encodeURIComponent(roomId)}`;
    updateBrowserUrl(nextUrl, true);
    renderShell();
    window.scrollTo({ top: 0 });

    if (!roomType || !roomId) {
      state.chat.loading = false;
      state.chat.error = 'Missing chat room details. Please select a course or club first.';
      renderShell();
      return;
    }

    try {
      const data = await window.DataService.getChatMessages(roomType, roomId);
      if (state.activeSection !== 'chat' || state.chat.roomId !== roomId) return;
      state.chat.room = data.room || null;
      state.chat.messages = Array.isArray(data.messages) ? data.messages : [];
      state.chat.loading = false;
      state.chat.error = null;
      state.chat.errorCode = null;
      renderShell();
      scrollChatToBottom();

      chatSubscription = window.DataService.subscribeToChat(roomType, roomId, {
        onMessage: (msg) => appendChatMessage(msg),
        onMessageDeleted: (payload) => {
          if (!payload?.messageId) return;
          state.chat.messages = (state.chat.messages || []).filter(
            (m) => m.messageId !== payload.messageId
          );
          if (state.activeSection === 'chat' && state.chat.roomId === roomId) {
            renderShell();
          }
        },
        onStatus: (status) => {
          if (state.activeSection !== 'chat' || state.chat.roomId !== roomId) return;
          if (state.chat.status !== status) {
            state.chat.status = status;
            const inputEl = document.getElementById('chat-message-input');
            const wasFocused = document.activeElement === inputEl;
            if (!wasFocused) renderShell();
          }
        },
        onError: () => {
          state.chat.status = 'disconnected';
        },
      });
    } catch (err) {
      if (state.activeSection !== 'chat' || state.chat.roomId !== roomId) return;
      state.chat.loading = false;
      state.chat.error = err?.message || 'Unable to load chat messages.';
      state.chat.errorCode = err?.code || null;
      state.chat.status = 'disconnected';
      renderShell();
    }
  }


  Object.assign(D, {
    closeChatStream,
    renderChatAttachmentList,
    renderChatMessageItems,
    renderChatSection,
    scrollChatToBottom,
    appendChatMessage,
    openChat,
  });
})();
