(function () {
  const D = window.DashboardApp;
  const { escapeHtml, safeUrl } = window.Validators;
  const { state, ACCEPTED_POST_FILE_ATTR, getFileMeta, isProtectedFileUrl } = D;

  function renderModal() {
    const container = document.getElementById('modal-container');
    if (!container) return;

    const adminModalHtml = window.AdminPanel?.renderModals?.();
    if (adminModalHtml) {
      container.innerHTML = adminModalHtml;
      if (window.lucide) window.lucide.createIcons();
      if (window.I18n?.translateSubtree) window.I18n.translateSubtree(container);
      return;
    }

    const finalizeModal = () => {
      if (window.lucide) window.lucide.createIcons();
      if (window.I18n?.translateSubtree) window.I18n.translateSubtree(container);
    };

    if (state.addCourseGroupModal && D.renderAddCourseGroupModal) {
      container.innerHTML = D.renderAddCourseGroupModal();
      finalizeModal();
      return;
    }

    if (state.reportModal) {
      const rm = state.reportModal;
      const targetLabel =
        rm.targetType === 'CHAT'
          ? 'Chat Message'
          : rm.targetType === 'COMMENT'
            ? 'Comment'
            : 'Post';
      container.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4" data-modal-backdrop>
          <form id="unified-report-form" role="dialog" aria-modal="true" class="w-full max-w-md bg-surface-1 rounded-2xl border border-line shadow-xl p-6 space-y-4">
            <div class="flex items-start justify-between gap-3">
              <div class="flex items-start gap-3">
                <div class="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0">
                  <i data-lucide="flag" class="w-5 h-5"></i>
                </div>
                <div>
                  <h2 class="text-base font-bold text-slate-900">Report ${targetLabel}</h2>
                  <p class="text-xs text-slate-500 mt-0.5">Help keep Almaarefa Network respectful, academic, and spam-free.</p>
                </div>
              </div>
              <button type="button" data-close-modal ${rm.submitting ? 'disabled' : ''} class="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-surface-2 cursor-pointer">
                <i data-lucide="x" class="w-4 h-4"></i>
              </button>
            </div>
            ${rm.preview
          ? `<p dir="auto" class="text-xs text-slate-700 bg-surface-2 border border-line rounded-xl p-3 line-clamp-3">“${escapeHtml(rm.preview)}”</p>`
          : ''
        }
            ${rm.error
          ? `<div role="alert" class="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">${escapeHtml(rm.error)}</div>`
          : ''
        }
            <div>
              <label for="unified-report-reason" class="block text-xs font-semibold text-slate-700 mb-1.5">Reason</label>
              <select id="unified-report-reason" class="w-full px-3.5 py-2 text-xs rounded-xl border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none">
                <option value="SPAM" ${rm.reason === 'SPAM' ? 'selected' : ''}>Spam / Flooding</option>
                <option value="HARASSMENT" ${rm.reason === 'HARASSMENT' ? 'selected' : ''}>Abusive Language / Harassment</option>
                <option value="COMMERCIAL" ${rm.reason === 'COMMERCIAL' ? 'selected' : ''}>Commercial Ads / Unauthorized Links</option>
                <option value="MISINFORMATION" ${rm.reason === 'MISINFORMATION' ? 'selected' : ''}>Misinformation / Academic Dishonesty</option>
                <option value="OFF_TOPIC" ${rm.reason === 'OFF_TOPIC' ? 'selected' : ''}>Off-Topic / Policy Violation</option>
              </select>
            </div>
            <div>
              <label for="unified-report-description" class="block text-xs font-semibold text-slate-700 mb-1.5">Additional Details (optional)</label>
              <textarea id="unified-report-description" rows="3" maxlength="1000" placeholder="Add context for campus moderators…" class="w-full px-3.5 py-2 text-xs rounded-xl border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none resize-y">${escapeHtml(rm.description || '')}</textarea>
            </div>
            <div class="flex items-center justify-end gap-2 pt-1">
              <button type="button" data-close-modal ${rm.submitting ? 'disabled' : ''} class="bg-surface-2 border border-line hover:bg-surface-3 text-slate-700 text-xs font-semibold px-4 min-h-9 rounded-xl cursor-pointer">
                Cancel
              </button>
              <button type="submit" ${rm.submitting ? 'disabled' : ''} class="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-inverse text-xs font-semibold px-4 min-h-9 rounded-xl cursor-pointer">
                <i data-lucide="flag" class="w-3.5 h-3.5"></i>
                <span>${rm.submitting ? 'Submitting…' : 'Submit Report'}</span>
              </button>
            </div>
          </form>
        </div>
      `;
      finalizeModal();
      return;
    }

    if (state.supportModal) {
      const sm = state.supportModal;
      const supportEmail = window.AppConfig?.SUPPORT_EMAIL || 'support@um.edu.sa';
      container.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4" data-modal-backdrop>
          <form id="support-appeal-form" role="dialog" aria-modal="true" class="w-full max-w-md bg-surface-1 rounded-2xl border border-line shadow-xl p-6 space-y-4">
            <div class="flex items-start justify-between gap-3">
              <div class="flex items-start gap-3">
                <div class="w-10 h-10 rounded-xl bg-brand-50 text-brand-700 border border-brand-200 flex items-center justify-center shrink-0">
                  <i data-lucide="life-buoy" class="w-5 h-5"></i>
                </div>
                <div>
                  <h2 class="text-base font-bold text-slate-900">Contact Campus Support</h2>
                  <p class="text-xs text-slate-500 mt-0.5">Request a review to regain posting and messaging privileges.</p>
                </div>
              </div>
              <button type="button" data-close-modal ${sm.submitting ? 'disabled' : ''} class="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-surface-2 cursor-pointer">
                <i data-lucide="x" class="w-4 h-4"></i>
              </button>
            </div>
            ${sm.submitted
          ? `<div class="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs space-y-1.5">
                    <p class="font-bold">Reinstatement Request Sent</p>
                    <p>Campus moderators have received your appeal and will notify you once reviewed. You can also email <a href="mailto:${escapeHtml(supportEmail)}" class="underline font-semibold">${escapeHtml(supportEmail)}</a>.</p>
                  </div>`
          : `
                ${sm.error ? `<div role="alert" class="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">${escapeHtml(sm.error)}</div>` : ''}
                <div>
                  <label for="support-appeal-message" class="block text-xs font-semibold text-slate-700 mb-1.5">Explain your request (min 10 characters)</label>
                  <textarea id="support-appeal-message" rows="4" required minlength="10" maxlength="2000" placeholder="Please explain why your posting privileges should be restored…" class="w-full px-3.5 py-2 text-xs rounded-xl border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none resize-y">${escapeHtml(sm.message || '')}</textarea>
                </div>
                <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <a href="mailto:${escapeHtml(supportEmail)}?subject=${encodeURIComponent(window.AppConfig?.SUPPORT_SUBJECT || 'Posting Privileges Review')}" class="text-xs font-semibold text-brand-700 hover:underline">
                    Email ${escapeHtml(supportEmail)}
                  </a>
                  <div class="flex items-center gap-2">
                    <button type="button" data-close-modal ${sm.submitting ? 'disabled' : ''} class="bg-surface-2 border border-line hover:bg-surface-3 text-slate-700 text-xs font-semibold px-4 min-h-9 rounded-xl cursor-pointer">
                      Cancel
                    </button>
                    <button type="submit" ${sm.submitting ? 'disabled' : ''} class="bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-inverse text-xs font-semibold px-4 min-h-9 rounded-xl cursor-pointer">
                      ${sm.submitting ? 'Sending…' : 'Send to Support'}
                    </button>
                  </div>
                </div>`
        }
          </form>
        </div>
      `;
      finalizeModal();
      return;
    }

    if (state.filePreviewModal) {
      const f = state.filePreviewModal;
      const meta = getFileMeta(f.name, f.mimeType, f.attachmentType);
      const safeFileUrl = safeUrl(f.url);
      const isProtected = isProtectedFileUrl(safeFileUrl, f.visibility);
      const viewUrl = safeUrl(f.blobUrl) || safeFileUrl;
      container.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4" data-modal-backdrop>
          <div role="dialog" aria-modal="true" aria-labelledby="file-preview-title" class="w-full max-w-4xl bg-surface-1 rounded-2xl border border-line shadow-xl overflow-hidden flex flex-col max-h-[90dvh]">
            <div class="px-5 py-3.5 border-b border-line flex items-center justify-between gap-3">
              <div class="flex items-center gap-2.5 min-w-0">
                <span class="text-[10px] font-bold px-2 py-0.5 rounded border ${meta.badgeCls} shrink-0">${meta.label}</span>
                ${isProtected
          ? `<span class="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded border bg-amber-50 text-amber-800 border-amber-200 shrink-0"><i data-lucide="lock" class="w-3 h-3"></i>Members Only</span>`
          : ''
        }
                <h2 id="file-preview-title" class="text-sm font-bold text-slate-900 truncate">${escapeHtml(f.name)}</h2>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                ${viewUrl && (!isProtected || f.blobUrl)
          ? `<a href="${escapeHtml(viewUrl)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:bg-surface-2 border border-line px-3 min-h-8 rounded-lg">
                        <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
                        <span>Open tab</span>
                      </a>`
          : ''
        }
                ${!safeFileUrl
          ? ''
          : isProtected
            ? `<button type="button" data-download-file data-file-url="${escapeHtml(safeFileUrl)}" data-file-name="${escapeHtml(f.name)}" data-file-visibility="${escapeHtml(f.visibility || 'CLUB_PRIVATE')}" class="inline-flex items-center gap-1.5 text-xs font-semibold bg-brand-700 hover:bg-brand-800 text-inverse px-3 min-h-8 rounded-lg cursor-pointer">
                        <i data-lucide="download" class="w-3.5 h-3.5"></i>
                        <span>Download</span>
                      </button>`
            : `<a href="${escapeHtml(safeFileUrl)}" download="${escapeHtml(f.name)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 text-xs font-semibold bg-brand-700 hover:bg-brand-800 text-inverse px-3 min-h-8 rounded-lg">
                        <i data-lucide="download" class="w-3.5 h-3.5"></i>
                        <span>Download</span>
                      </a>`
        }
                <button type="button" data-close-modal aria-label="Close preview" class="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-surface-2 cursor-pointer">
                  <i data-lucide="x" class="w-4 h-4"></i>
                </button>
              </div>
            </div>
            <div class="flex-1 bg-surface-2 p-4 overflow-auto flex items-center justify-center min-h-[360px]">
              ${f.loading
          ? `<div class="text-center space-y-2 p-8">
                      <div class="w-6 h-6 border-2 border-brand-600 border-t-transparent rounded-full animate-spin mx-auto"></div>
                      <p class="text-xs text-slate-600">Loading protected file preview…</p>
                    </div>`
          : f.error
            ? `<div class="text-center space-y-2 p-8 max-w-md">
                      <i data-lucide="lock" class="w-10 h-10 text-red-600 mx-auto"></i>
                      <p class="text-sm font-bold text-slate-900">Access Restricted</p>
                      <p class="text-xs text-slate-600">${escapeHtml(f.error)}</p>
                    </div>`
            : !viewUrl
              ? `<div class="text-center space-y-2 p-8 max-w-md">
                      <i data-lucide="shield-alert" class="w-10 h-10 text-amber-600 mx-auto"></i>
                      <p class="text-sm font-bold text-slate-900">Preview Unavailable</p>
                      <p class="text-xs text-slate-600">This file link uses an unsupported URL scheme and was blocked for your safety.</p>
                    </div>`
              : meta.isImage
                ? `<img src="${escapeHtml(viewUrl)}" alt="${escapeHtml(f.name)}" class="max-w-full max-h-[72dvh] rounded-lg object-contain shadow-sm" />`
                : meta.isPdf
                  ? `<iframe src="${escapeHtml(viewUrl)}" title="${escapeHtml(f.name)}" class="w-full h-[72dvh] rounded-lg border border-line bg-white"></iframe>`
                  : `<div class="text-center space-y-3 p-8">
                      <i data-lucide="file-text" class="w-12 h-12 text-brand-600 mx-auto"></i>
                      <p class="text-sm font-semibold text-slate-900">${escapeHtml(f.name)}</p>
                      <p class="text-xs text-slate-600">Preview is not available for this format. Download or open it directly.</p>
                      ${!safeFileUrl
                    ? ''
                    : isProtected
                      ? `<button type="button" data-download-file data-file-url="${escapeHtml(safeFileUrl)}" data-file-name="${escapeHtml(f.name)}" data-file-visibility="${escapeHtml(f.visibility || 'CLUB_PRIVATE')}" class="inline-flex items-center gap-1.5 text-xs font-semibold bg-brand-700 hover:bg-brand-800 text-inverse px-4 min-h-9 rounded-lg cursor-pointer">
                              <i data-lucide="download" class="w-4 h-4"></i>
                              <span>Download File</span>
                            </button>`
                      : `<a href="${escapeHtml(safeFileUrl)}" download="${escapeHtml(f.name)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 text-xs font-semibold bg-brand-700 hover:bg-brand-800 text-inverse px-4 min-h-9 rounded-lg">
                              <i data-lucide="download" class="w-4 h-4"></i>
                              <span>Download File</span>
                            </a>`
                  }
                    </div>`
        }
            </div>
          </div>
        </div>
      `;
      finalizeModal();
      return;
    }

    if (state.editPostModal) {
      const m = state.editPostModal;
      container.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4" data-modal-backdrop>
          <form id="edit-post-modal-form" role="dialog" aria-modal="true" aria-labelledby="edit-post-modal-title" class="w-full max-w-lg bg-surface-1 rounded-2xl border border-line shadow-xl p-6 space-y-4">
            <div class="flex items-center justify-between gap-2">
              <h2 id="edit-post-modal-title" class="text-base font-bold text-slate-900">Edit Post</h2>
              <button type="button" data-close-modal ${m.submitting ? 'disabled' : ''} class="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-surface-2 cursor-pointer">
                <i data-lucide="x" class="w-4 h-4"></i>
              </button>
            </div>
            ${m.error
          ? `<div role="alert" class="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">${escapeHtml(m.error)}</div>`
          : ''
        }
            <div>
              <label for="edit-post-content" class="block text-xs font-semibold text-slate-700 mb-1">Post Content</label>
              <textarea id="edit-post-content" rows="4" required maxlength="10000" class="w-full px-3.5 py-2.5 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none resize-y">${escapeHtml(m.content || '')}</textarea>
            </div>
            <div class="space-y-2">
              <div class="flex items-center justify-between">
                <span class="text-xs font-semibold text-slate-700">Attachments</span>
                <label for="edit-post-files-input" class="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline cursor-pointer">
                  <i data-lucide="paperclip" class="w-3.5 h-3.5"></i>
                  <span>Add PDF / Files</span>
                  <input id="edit-post-files-input" type="file" multiple accept="${ACCEPTED_POST_FILE_ATTR}" class="sr-only" />
                </label>
              </div>
              ${m.attachments.length || m.newFiles.length
          ? `<ul class="flex flex-wrap gap-2">
                      ${m.attachments
            .map(
              (att, idx) => `
                        <li class="inline-flex items-center gap-1.5 text-xs bg-surface-2 border border-line px-2.5 py-1 rounded-lg">
                          <i data-lucide="file-text" class="w-3.5 h-3.5 text-brand-600"></i>
                          <span class="truncate max-w-[180px]">${escapeHtml(att.name)}</span>
                          <button type="button" data-remove-edit-att="${idx}" class="text-slate-500 hover:text-red-600 cursor-pointer" aria-label="Remove attachment">
                            <i data-lucide="x" class="w-3.5 h-3.5"></i>
                          </button>
                        </li>
                      `
            )
            .join('')}
                      ${m.newFiles
            .map(
              (f, idx) => `
                        <li class="inline-flex items-center gap-1.5 text-xs bg-brand-50 border border-brand-200 px-2.5 py-1 rounded-lg">
                          <i data-lucide="upload" class="w-3.5 h-3.5 text-brand-700"></i>
                          <span class="truncate max-w-[180px]">${escapeHtml(f.name)}</span>
                          <button type="button" data-remove-edit-newfile="${idx}" class="text-slate-500 hover:text-red-600 cursor-pointer" aria-label="Remove file">
                            <i data-lucide="x" class="w-3.5 h-3.5"></i>
                          </button>
                        </li>
                      `
            )
            .join('')}
                    </ul>`
          : `<p class="text-xs text-slate-500">No files attached.</p>`
        }
            </div>
            <div class="flex items-center justify-end gap-2 pt-2">
              <button type="button" data-close-modal ${m.submitting ? 'disabled' : ''} class="bg-surface-2 border border-line hover:bg-surface-3 text-slate-700 text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer disabled:opacity-60">
                Cancel
              </button>
              <button type="submit" ${m.submitting ? 'disabled' : ''} class="bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer disabled:opacity-60">
                ${m.submitting ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      `;
      finalizeModal();
      return;
    }

    if (state.deleteOwnPostModal) {
      const m = state.deleteOwnPostModal;
      container.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4" data-modal-backdrop>
          <div role="dialog" aria-modal="true" aria-labelledby="delete-own-modal-title" class="w-full max-w-md bg-surface-1 rounded-2xl border border-line shadow-xl p-6 space-y-4">
            <div class="flex items-start gap-3">
              <div class="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <i data-lucide="trash-2" class="w-5 h-5"></i>
              </div>
              <div class="min-w-0 flex-1">
                <h2 id="delete-own-modal-title" class="text-base font-bold text-slate-900">Delete post?</h2>
                <p class="text-xs text-slate-600 mt-1">This will permanently remove this post from the feed, files list, and bookmarks.</p>
              </div>
            </div>
            ${m.preview
          ? `<p class="text-xs text-slate-700 bg-surface-2 border border-line rounded-lg p-3 line-clamp-3">“${escapeHtml(m.preview)}”</p>`
          : ''
        }
            <div class="flex items-center justify-end gap-2 pt-2">
              <button type="button" data-close-modal ${m.submitting ? 'disabled' : ''} class="bg-surface-2 border border-line hover:bg-surface-3 text-slate-700 text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer disabled:opacity-60">
                Cancel
              </button>
              <button type="button" id="confirm-delete-own-post-btn" ${m.submitting ? 'disabled' : ''} class="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-inverse text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer disabled:opacity-60">
                <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                <span>${m.submitting ? 'Deleting…' : 'Delete Post'}</span>
              </button>
            </div>
          </div>
        </div>
      `;
      finalizeModal();
      return;
    }

    if (state.adminDeleteModal) {
      const m = state.adminDeleteModal;
      container.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4" data-modal-backdrop>
          <form id="admin-report-delete-form" role="dialog" aria-modal="true" aria-labelledby="admin-delete-modal-title" class="w-full max-w-md bg-surface-1 rounded-2xl border border-line shadow-xl p-6 space-y-4">
            <div class="flex items-start gap-3">
              <div class="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <i data-lucide="shield-alert" class="w-5 h-5"></i>
              </div>
              <div class="min-w-0 flex-1">
                <h2 id="admin-delete-modal-title" class="text-base font-bold text-slate-900">Report &amp; Delete Post</h2>
                <p class="text-xs text-slate-600 mt-1">Policy requires logging a moderation report before an admin can delete another user's post.</p>
              </div>
            </div>
            ${m.preview
          ? `<p class="text-xs text-slate-700 bg-surface-2 border border-line rounded-lg p-3 line-clamp-3">“${escapeHtml(m.preview)}”</p>`
          : ''
        }
            ${m.error
          ? `<div role="alert" class="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">${escapeHtml(m.error)}</div>`
          : ''
        }
            <div>
              <label for="admin-report-category" class="block text-xs font-semibold text-slate-700 mb-1">Report Category</label>
              <select id="admin-report-category" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none">
                <option value="POLICY_VIOLATION" ${m.reasonCategory === 'POLICY_VIOLATION' ? 'selected' : ''}>Campus Policy Violation</option>
                <option value="SPAM" ${m.reasonCategory === 'SPAM' ? 'selected' : ''}>Spam / Commercial Advertising</option>
                <option value="HARASSMENT" ${m.reasonCategory === 'HARASSMENT' ? 'selected' : ''}>Harassment / Abusive Content</option>
                <option value="MISINFORMATION" ${m.reasonCategory === 'MISINFORMATION' ? 'selected' : ''}>Misinformation / Academic Integrity</option>
                <option value="OTHER" ${m.reasonCategory === 'OTHER' ? 'selected' : ''}>Other</option>
              </select>
            </div>
            <div>
              <span class="block text-[11px] font-semibold text-slate-500 mb-1">Quick policy reason</span>
              <div class="flex flex-wrap gap-1.5 mb-2">
                ${[
          'Commercial spam / unauthorized promotion',
          'Abusive language — Student Conduct Policy',
          'Academic integrity / unauthorized exam leak',
          'Off-topic / misleading campus information',
        ]
          .map(
            (chip) =>
              `<button type="button" data-fill-admin-delete-reason="${escapeHtml(chip)}" class="text-[11px] px-2 py-1 rounded-md border border-line bg-surface-2 hover:bg-brand-50 hover:text-brand-700 text-slate-600 cursor-pointer">${escapeHtml(chip)}</button>`
          )
          .join('')}
              </div>
              <label for="admin-report-reason" class="block text-xs font-semibold text-slate-700 mb-1">Report Reason (required)</label>
              <textarea id="admin-report-reason" rows="3" required minlength="2" placeholder="Explain why this post is being reported and removed…" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none">${escapeHtml(m.reasonText || '')}</textarea>
            </div>
            <div class="flex items-center justify-end gap-2 pt-2">
              <button type="button" data-close-modal ${m.submitting ? 'disabled' : ''} class="bg-surface-2 border border-line hover:bg-surface-3 text-slate-700 text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer disabled:opacity-60">
                Cancel
              </button>
              <button type="submit" ${m.submitting ? 'disabled' : ''} class="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-inverse text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer disabled:opacity-60">
                <i data-lucide="flag" class="w-3.5 h-3.5"></i>
                <span>${m.submitting ? 'Submitting…' : 'Submit Report & Delete'}</span>
              </button>
            </div>
          </form>
        </div>
      `;
      finalizeModal();
      return;
    }

    if (state.editEventModal) {
      const m = state.editEventModal;
      container.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4" data-modal-backdrop>
          <form id="edit-event-modal-form" role="dialog" aria-modal="true" aria-labelledby="edit-event-modal-title" class="w-full max-w-lg bg-surface-1 rounded-2xl border border-line shadow-xl p-6 space-y-4">
            <div class="flex items-center justify-between gap-2">
              <h2 id="edit-event-modal-title" class="text-base font-bold text-slate-900">Edit Campus Event</h2>
              <button type="button" data-close-modal class="p-1.5 rounded-lg text-slate-500 hover:bg-surface-2 cursor-pointer" aria-label="Close modal">
                <i data-lucide="x" class="w-4 h-4"></i>
              </button>
            </div>
            ${m.error
          ? `<div role="alert" class="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">${escapeHtml(m.error)}</div>`
          : ''
        }
            <div>
              <label for="edit-event-title" class="block text-xs font-semibold text-slate-700 mb-1">Event Title</label>
              <input id="edit-event-title" type="text" required minlength="2" maxlength="200" value="${escapeHtml(m.title)}" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none" />
            </div>
            <div>
              <label for="edit-event-location" class="block text-xs font-semibold text-slate-700 mb-1">Location</label>
              <input id="edit-event-location" type="text" maxlength="255" value="${escapeHtml(m.location)}" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none" />
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label for="edit-event-date" class="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                <input id="edit-event-date" type="date" required value="${escapeHtml(m.date)}" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none" />
              </div>
              <div>
                <label for="edit-event-start" class="block text-xs font-semibold text-slate-700 mb-1">Start</label>
                <input id="edit-event-start" type="time" required value="${escapeHtml(m.startTime)}" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none" />
              </div>
              <div>
                <label for="edit-event-end" class="block text-xs font-semibold text-slate-700 mb-1">End</label>
                <input id="edit-event-end" type="time" required value="${escapeHtml(m.endTime)}" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none" />
              </div>
            </div>
            <div>
              <label for="edit-event-description" class="block text-xs font-semibold text-slate-700 mb-1">Description</label>
              <textarea id="edit-event-description" rows="3" maxlength="3000" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none">${escapeHtml(m.description)}</textarea>
            </div>
            <div class="flex items-center justify-end gap-2 pt-2">
              <button type="button" data-close-modal ${m.submitting ? 'disabled' : ''} class="bg-surface-2 border border-line hover:bg-surface-3 text-slate-700 text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer disabled:opacity-60">Cancel</button>
              <button type="submit" ${m.submitting ? 'disabled' : ''} class="bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer disabled:opacity-60">${m.submitting ? 'Saving…' : 'Save Changes'}</button>
            </div>
          </form>
        </div>
      `;
      finalizeModal();
      return;
    }

    if (state.editClubModal) {
      const m = state.editClubModal;
      container.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4" data-modal-backdrop>
          <form id="edit-club-modal-form" role="dialog" aria-modal="true" aria-labelledby="edit-club-modal-title" class="w-full max-w-lg bg-surface-1 rounded-2xl border border-line shadow-xl p-6 space-y-4">
            <div class="flex items-center justify-between gap-2">
              <h2 id="edit-club-modal-title" class="text-base font-bold text-slate-900">Edit Student Club</h2>
              <button type="button" data-close-modal class="p-1.5 rounded-lg text-slate-500 hover:bg-surface-2 cursor-pointer" aria-label="Close modal">
                <i data-lucide="x" class="w-4 h-4"></i>
              </button>
            </div>
            ${m.error
          ? `<div role="alert" class="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">${escapeHtml(m.error)}</div>`
          : ''
        }
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label for="edit-club-name" class="block text-xs font-semibold text-slate-700 mb-1">Club Name</label>
                <input id="edit-club-name" type="text" required minlength="3" maxlength="150" value="${escapeHtml(m.name)}" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none" />
              </div>
              <div>
                <label for="edit-club-category" class="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                <input id="edit-club-category" type="text" required minlength="2" maxlength="100" value="${escapeHtml(m.category)}" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none" />
              </div>
            </div>
            <div>
              <label for="edit-club-logo" class="block text-xs font-semibold text-slate-700 mb-1">Logo URL (optional HTTPS/HTTP)</label>
              <input id="edit-club-logo" type="url" maxlength="500" placeholder="https://..." value="${escapeHtml(m.logoUrl || '')}" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none" />
            </div>
            <div>
              <label for="edit-club-description" class="block text-xs font-semibold text-slate-700 mb-1">Description</label>
              <textarea id="edit-club-description" rows="3" maxlength="2000" class="w-full px-3 py-2 text-xs rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none">${escapeHtml(m.description || '')}</textarea>
            </div>
            <div class="flex items-center justify-end gap-2 pt-2">
              <button type="button" data-close-modal ${m.submitting ? 'disabled' : ''} class="bg-surface-2 border border-line hover:bg-surface-3 text-slate-700 text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer disabled:opacity-60">Cancel</button>
              <button type="submit" ${m.submitting ? 'disabled' : ''} class="bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer disabled:opacity-60">${m.submitting ? 'Saving…' : 'Save Club'}</button>
            </div>
          </form>
        </div>
      `;
      finalizeModal();
      return;
    }

    if (state.logoutAllModal) {
      const m = state.logoutAllModal;
      container.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4" data-modal-backdrop>
          <div role="dialog" aria-modal="true" aria-labelledby="logout-all-modal-title" class="w-full max-w-md bg-surface-1 rounded-2xl border border-line shadow-xl p-6 space-y-4">
            <div class="flex items-start gap-3">
              <div class="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <i data-lucide="log-out" class="w-5 h-5"></i>
              </div>
              <div class="min-w-0 flex-1">
                <h2 id="logout-all-modal-title" class="text-base font-bold text-slate-900">Sign out of all devices?</h2>
                <p class="text-xs text-slate-600 mt-1">This will revoke every active session across all browsers and devices, including this one. You will need to sign in again.</p>
              </div>
            </div>
            ${m.error
          ? `<div role="alert" class="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">${escapeHtml(m.error)}</div>`
          : ''
        }
            <div class="flex items-center justify-end gap-2 pt-2">
              <button type="button" data-close-modal ${m.busy ? 'disabled' : ''} class="bg-surface-2 border border-line hover:bg-surface-3 text-slate-700 text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer disabled:opacity-60">
                Cancel
              </button>
              <button type="button" id="confirm-logout-all-btn" ${m.busy ? 'disabled' : ''} class="inline-flex items-center gap-1.5 bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer disabled:opacity-60">
                <i data-lucide="log-out" class="w-3.5 h-3.5"></i>
                <span>${m.busy ? 'Signing out…' : 'Sign Out Everywhere'}</span>
              </button>
            </div>
          </div>
        </div>
      `;
      finalizeModal();
      return;
    }

    if (state.deactivateModal) {
      const m = state.deactivateModal;
      container.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4" data-modal-backdrop>
          <form id="deactivate-account-form" role="dialog" aria-modal="true" aria-labelledby="deactivate-modal-title" class="w-full max-w-md bg-surface-1 rounded-2xl border border-red-200 shadow-xl p-6 space-y-4">
            <div class="flex items-start gap-3">
              <div class="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <i data-lucide="alert-triangle" class="w-5 h-5"></i>
              </div>
              <div class="min-w-0 flex-1">
                <h2 id="deactivate-modal-title" class="text-base font-bold text-slate-900">Deactivate your account?</h2>
                <p class="text-xs text-slate-600 mt-1">Your account will be disabled immediately, all active sessions will be signed out, and you will need Technical Support to reactivate it later.</p>
              </div>
            </div>
            ${m.error
          ? `<div role="alert" class="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">${escapeHtml(m.error)}</div>`
          : ''
        }
            <div>
              <label for="deactivate-password-input" class="block text-xs font-semibold text-slate-700 mb-1">Confirm your current password</label>
              <div class="relative">
                <input
                  id="deactivate-password-input"
                  type="password"
                  required
                  autocomplete="current-password"
                  value="${escapeHtml(m.password || '')}"
                  placeholder="Enter your password"
                  class="w-full ps-3.5 pe-10 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none"
                />
                <button
                  type="button"
                  data-password-toggle="deactivate-password-input"
                  aria-label="Show password"
                  aria-pressed="false"
                  title="Show password"
                  class="absolute inset-y-0 end-0 px-3 flex items-center text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <i data-lucide="eye" class="w-4 h-4"></i>
                </button>
              </div>
            </div>
            <label class="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer select-none">
              <input
                id="deactivate-confirm-checkbox"
                type="checkbox"
                ${m.confirmChecked ? 'checked' : ''}
                class="mt-0.5 rounded border-line text-red-600 focus:ring-red-500"
              />
              <span>I understand that my account will be deactivated and I will be signed out immediately.</span>
            </label>
            <div class="flex items-center justify-end gap-2 pt-2">
              <button type="button" data-close-modal ${m.busy ? 'disabled' : ''} class="bg-surface-2 border border-line hover:bg-surface-3 text-slate-700 text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer disabled:opacity-60">
                Cancel
              </button>
              <button type="submit" ${m.busy ? 'disabled' : ''} class="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-inverse text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer disabled:opacity-60">
                <i data-lucide="user-x" class="w-3.5 h-3.5"></i>
                <span>${m.busy ? 'Deactivating…' : 'Deactivate Account'}</span>
              </button>
            </div>
          </form>
        </div>
      `;
      finalizeModal();
      return;
    }

    container.innerHTML = '';
  }


  Object.assign(D, { renderModal });
})();
