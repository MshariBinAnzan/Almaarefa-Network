(function () {
  const D = window.DashboardApp;
  const { pluralize, formatShortDate, escapeHtml, safeUrl } = window.Validators;
  const {
    state,
    ACCEPTED_POST_FILE_ATTR,
    formatCourseGroupTitle,
    formatFileSize,
    getFileMeta,
    isProtectedFileUrl,
    renderUserAvatar,
    isUserRestrictedOrMuted,
    renderWriteRestrictionBanner,
    updateBrowserUrl,
    closeChatStream,
    renderShell,
    renderPostCard,
    leaveAdminSectionIfNeeded,
  } = D;

  function renderFilesBrowser({
    files,
    loading,
    error,
    searchValue,
    typeValue,
    searchInputId,
    typeAttrName,
    sourceValue = 'all',
    sourceAttrName = null,
    canViewPrivateFiles = false,
    isClubBrowser = false,
    emptyActionAttr,
    emptyHint,
  }) {
    const typePills = [
      { id: 'all', label: 'All Types' },
      { id: 'pdf', label: 'PDFs' },
      { id: 'document', label: 'Documents' },
      { id: 'image', label: 'Images' },
    ];
    const sourcePills = [
      { id: 'all', label: 'All Sources' },
      { id: 'post', label: 'Public Posts' },
      { id: 'chat', label: 'Private Chat' },
    ];

    return `
      <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="relative flex-1 max-w-sm">
            <i data-lucide="search" class="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
            <input
              id="${searchInputId}"
              type="search"
              value="${escapeHtml(searchValue)}"
              placeholder="Search PDFs, slides, or uploader…"
              class="w-full ps-9 pe-3 py-2 text-xs bg-surface-2 border border-line rounded-lg focus:bg-surface-1 focus:border-brand-500 outline-none"
            />
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            ${typePills
              .map(
                (t) => `
              <button
                type="button"
                ${typeAttrName}="${t.id}"
                class="px-3 min-h-8 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  typeValue === t.id
                    ? 'bg-brand-700 text-inverse'
                    : 'bg-surface-2 text-slate-600 hover:text-slate-900 border border-line'
                }"
              >
                ${t.label}
              </button>
            `
              )
              .join('')}
          </div>
        </div>

        ${
          isClubBrowser && sourceAttrName && canViewPrivateFiles
            ? `<div class="flex flex-wrap items-center gap-1.5 pt-1 border-t border-line/70">
                <span class="text-[11px] font-semibold text-slate-500 me-1">Source:</span>
                ${sourcePills
                  .map(
                    (s) => `
                  <button
                    type="button"
                    ${sourceAttrName}="${s.id}"
                    class="px-2.5 min-h-7 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                      sourceValue === s.id
                        ? 'bg-brand-700 text-inverse'
                        : 'bg-surface-2 text-slate-600 hover:text-slate-900 border border-line'
                    }"
                  >
                    ${s.label}
                  </button>
                `
                  )
                  .join('')}
              </div>`
            : isClubBrowser && !canViewPrivateFiles
            ? `<div class="flex items-center gap-2 text-[11px] text-slate-600 bg-surface-2 border border-line rounded-lg px-3 py-2">
                <i data-lucide="lock" class="w-3.5 h-3.5 text-slate-500 shrink-0"></i>
                <span>Showing files attached to public club posts. Join this club to access private club chat files.</span>
              </div>`
            : ''
        }

        ${
          loading
            ? `<div class="py-10 text-center text-xs text-slate-500">Loading files…</div>`
            : error
            ? `<div class="py-8 text-center text-xs text-red-700">${escapeHtml(error)}</div>`
            : files.length === 0
            ? `<div class="py-10 border border-dashed border-line rounded-xl text-center space-y-2">
                <i data-lucide="folder-open" class="w-8 h-8 text-slate-400 mx-auto"></i>
                <p class="text-sm font-semibold text-slate-900">No files found</p>
                <p class="text-xs text-slate-600">${escapeHtml(emptyHint)}</p>
                <button type="button" ${emptyActionAttr} class="mt-1 inline-flex items-center gap-1.5 bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer">
                  Go to Posts
                </button>
              </div>`
            : `<ul class="divide-y divide-line border border-line rounded-xl overflow-hidden">
                ${files
                  .map((f) => {
                    const meta = getFileMeta(f.fileName, f.mimeType, f.attachmentType);
                    const sizeText = formatFileSize(f.sizeBytes);
                    const targetUrl = safeUrl(f.downloadUrl || f.fileUrl);
                    const isPrivate = isProtectedFileUrl(targetUrl, f.visibility) || f.source === 'CHAT';
                    const sourceBadge =
                      f.source === 'CHAT'
                        ? `<span class="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded border bg-amber-50 text-amber-800 border-amber-200 shrink-0"><i data-lucide="lock" class="w-2.5 h-2.5"></i>Private Chat</span>`
                        : f.source === 'POST'
                        ? `<span class="text-[10px] font-semibold px-1.5 py-0.5 rounded border bg-surface-2 text-slate-600 border-line shrink-0">Public Post</span>`
                        : '';
                    return `
                      <li class="p-3.5 bg-surface-1 hover:bg-surface-2/60 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div class="flex items-start gap-3 min-w-0">
                          <div class="w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${meta.badgeCls}">
                            <i data-lucide="${meta.icon}" class="w-5 h-5"></i>
                          </div>
                          <div class="min-w-0">
                            <div class="flex flex-wrap items-center gap-1.5">
                              <span class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(f.fileName)}</span>
                              <span class="text-[10px] font-bold px-1.5 py-0.5 rounded border ${meta.badgeCls} shrink-0">${meta.label}</span>
                              ${sourceBadge}
                            </div>
                            <div class="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
                              <a href="/profile/${escapeHtml(f.uploader?.userId || '')}" data-open-profile="${escapeHtml(f.uploader?.userId || '')}" class="group inline-flex items-center gap-1.5 cursor-pointer">
                                ${renderUserAvatar(f.uploader, 'xs')}
                                <span class="font-semibold text-slate-700 group-hover:text-brand-700 group-hover:underline">${escapeHtml(f.uploader?.fullName || 'Student')}</span>
                              </a>
                              <span>· ${formatShortDate(f.uploadedAt)}</span>
                              ${sizeText ? `<span>· ${sizeText}</span>` : ''}
                            </div>
                          </div>
                        </div>
                        <div class="flex items-center gap-2 shrink-0">
                          ${
                            targetUrl && (meta.isPdf || meta.isImage)
                              ? `<button
                                  type="button"
                                  data-preview-file
                                  data-file-name="${escapeHtml(f.fileName)}"
                                  data-file-url="${escapeHtml(targetUrl)}"
                                  data-file-mime="${escapeHtml(f.mimeType || '')}"
                                  data-file-type="${escapeHtml(f.attachmentType || '')}"
                                  data-file-visibility="${escapeHtml(f.visibility || (isPrivate ? 'CLUB_PRIVATE' : 'PUBLIC'))}"
                                  class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-brand-700 bg-surface-2 hover:bg-surface-1 border border-line px-3 min-h-9 rounded-lg cursor-pointer"
                                >
                                  <i data-lucide="eye" class="w-3.5 h-3.5"></i>
                                  <span>Preview</span>
                                </button>`
                              : ''
                          }
                          ${
                            !targetUrl
                              ? '<span class="text-[11px] text-slate-400">Blocked link</span>'
                              : isPrivate
                              ? `<button
                                  type="button"
                                  data-download-file
                                  data-file-name="${escapeHtml(f.fileName)}"
                                  data-file-url="${escapeHtml(targetUrl)}"
                                  data-file-visibility="CLUB_PRIVATE"
                                  class="inline-flex items-center gap-1.5 text-xs font-semibold bg-brand-700 hover:bg-brand-800 text-inverse px-3 min-h-9 rounded-lg cursor-pointer"
                                >
                                  <i data-lucide="download" class="w-3.5 h-3.5"></i>
                                  <span>Download</span>
                                </button>`
                              : `<a
                                  href="${escapeHtml(targetUrl)}"
                                  download="${escapeHtml(f.fileName)}"
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  class="inline-flex items-center gap-1.5 text-xs font-semibold bg-brand-700 hover:bg-brand-800 text-inverse px-3 min-h-9 rounded-lg cursor-pointer"
                                >
                                  <i data-lucide="download" class="w-3.5 h-3.5"></i>
                                  <span>Download</span>
                                </a>`
                          }
                        </div>
                      </li>
                    `;
                  })
                  .join('')}
              </ul>`
        }
      </div>
    `;
  }

  function renderMembersList(members, loading) {
    if (loading) {
      return `<div class="bg-surface-1 rounded-2xl border border-line p-8 text-center text-xs text-slate-500">Loading members…</div>`;
    }
    if (!members.length) {
      return `<div class="bg-surface-1 rounded-2xl border border-dashed border-line p-10 text-center text-sm text-slate-600">No active members yet.</div>`;
    }
    return `
      <ul class="bg-surface-1 rounded-2xl border border-line shadow-sm divide-y divide-line overflow-hidden">
        ${members
          .map(
            (m) => `
          <li class="p-4 flex items-center justify-between gap-3 hover:bg-surface-2/50 transition-colors">
            <a href="/profile/${escapeHtml(m.userId)}" data-open-profile="${escapeHtml(m.userId)}" class="group flex items-center gap-3 min-w-0 cursor-pointer">
              ${renderUserAvatar(m, 'card', 'group-hover:ring-2 group-hover:ring-brand-500/40 transition')}
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <span class="text-sm font-bold text-slate-900 group-hover:text-brand-700 group-hover:underline truncate">${escapeHtml(m.fullName)}</span>
                  ${m.isVerified ? '<i data-lucide="check-circle-2" class="w-3.5 h-3.5 text-brand-600 shrink-0"></i>' : ''}
                </div>
                <p class="text-xs text-slate-500 truncate">@${escapeHtml(m.username)} · Joined ${formatShortDate(m.joinedAt)}</p>
              </div>
            </a>
            <span class="text-[11px] font-semibold px-2.5 py-0.5 rounded-full border shrink-0 ${
              ['PRESIDENT', 'LEADER', 'OFFICER', 'ADMIN'].includes(String(m.memberRole || '').toUpperCase())
                ? 'bg-brand-50 text-brand-700 border-brand-200'
                : 'bg-surface-2 text-slate-600 border-line'
            }">
              ${escapeHtml(m.memberRole || 'MEMBER')}
            </span>
          </li>
        `
          )
          .join('')}
      </ul>
    `;
  }

  function renderCoursesSection() {
    return `
      <div class="space-y-5">
        <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 class="text-xl font-bold text-slate-900">Official Course Communities</h1>
            <p class="text-sm text-slate-600 mt-1">Open any course group to share lecture PDFs, browse study files, or chat with peers.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <button type="button" id="toggle-my-course-requests-btn" class="inline-flex items-center gap-1.5 border border-line bg-surface-1 hover:bg-surface-2 text-slate-700 text-xs font-semibold px-3.5 min-h-11 rounded-lg cursor-pointer">
              <i data-lucide="clipboard-list" class="w-4 h-4"></i>
              <span>${state.showMyCourseRequests ? 'Hide My Requests' : 'My Requests'}</span>
            </button>
            <button type="button" id="open-add-course-group-btn" class="inline-flex items-center gap-1.5 bg-brand-700 hover:bg-brand-800 text-inverse text-sm font-semibold px-4 min-h-11 rounded-lg cursor-pointer shrink-0">
              <i data-lucide="plus" class="w-4 h-4"></i>
              <span>Add Course Group</span>
            </button>
          </div>
        </div>
        ${D.renderMyCourseRequestsPanel ? D.renderMyCourseRequestsPanel() : ''}
        ${
          state.classGroups.length === 0
            ? `<div class="bg-surface-1 rounded-2xl border border-dashed border-line p-10 text-center text-sm text-slate-600">No course groups found.</div>`
            : `<ul class="grid grid-cols-1 xl:grid-cols-2 gap-4">
                ${state.classGroups
                  .map(
                    (g) => `
                  <li class="campus-card card-interactive bg-surface-1 rounded-2xl border border-line shadow-sm p-5 flex flex-col justify-between gap-4">
                    <div>
                      <div class="flex items-center justify-between gap-2">
                        <span class="text-xs font-bold px-2.5 py-1 rounded-md bg-brand-50 text-brand-700">${escapeHtml(g.courseCode || '')}</span>
                      </div>
                      <button type="button" data-open-course="${g.groupId}" data-course-subtab="posts" class="text-start group cursor-pointer mt-2 block">
                        <h2 class="text-base font-bold text-slate-900 group-hover:text-brand-700 group-hover:underline">${escapeHtml(formatCourseGroupTitle(g))}</h2>
                      </button>
                      <p class="text-sm text-slate-600 mt-1">${escapeHtml(g.description || '')}</p>
                    </div>
                    <div class="pt-3 border-t border-line flex flex-wrap items-center justify-between gap-2">
                      <span class="text-xs text-slate-600"><strong class="text-slate-900">${g.membersCount || 0}</strong> students · <strong class="text-slate-900">${g.filesCount || 0}</strong> files</span>
                      <div class="flex flex-wrap items-center gap-2">
                        <button type="button" data-open-course="${g.groupId}" data-course-subtab="files" class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg border border-line bg-surface-2 hover:bg-brand-50 text-slate-700 hover:text-brand-700 text-xs px-3 min-h-10 cursor-pointer">
                          <i data-lucide="folder-open" class="w-4 h-4"></i>
                          <span>Files (${g.filesCount || 0})</span>
                        </button>
                        <button type="button" data-open-course="${g.groupId}" data-course-subtab="posts" class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg border border-line bg-surface-1 hover:bg-surface-2 text-slate-800 text-xs px-3 min-h-10 cursor-pointer">
                          <span>Open Group</span>
                        </button>
                        ${
                          g.isMember
                            ? `<button type="button" data-open-chat="course" data-room-id="${g.groupId}" class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg border border-brand-200 bg-brand-50 hover:bg-brand-100 text-brand-700 text-xs px-3 min-h-10 cursor-pointer">
                                <i data-lucide="message-circle" class="w-4 h-4"></i>
                                <span>Chat</span>
                              </button>`
                            : ''
                        }
                        <button type="button" data-toggle-group="${g.groupId}" ${state.busyIds.has(`group-${g.groupId}`) ? 'disabled' : ''} class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg border text-xs px-3.5 min-h-10 cursor-pointer disabled:opacity-60 transition-colors ${
                          g.isMember
                            ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                            : 'bg-brand-700 text-inverse border-brand-700 hover:bg-brand-800'
                        }">
                          ${g.isMember ? 'Leave' : 'Join'}
                        </button>
                      </div>
                    </div>
                  </li>
                `
                  )
                  .join('')}
              </ul>`
        }
      </div>
    `;
  }

  function renderCourseDetailSection() {
    const cd = state.courseDetail;
    const g =
      cd.group || state.classGroups.find((item) => item.groupId === cd.groupId);

    if (!g) {
      return `
        <div class="bg-surface-1 rounded-2xl border border-line p-8 text-center space-y-3">
          <p class="text-sm font-semibold text-slate-900">Loading course group…</p>
        </div>
      `;
    }

    const canPost = Boolean(g.isMember || state.user?.role === 'ADMIN');
    const filesCount = g.filesCount ?? cd.files.length;

    return `
      <div class="space-y-5">
        <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5 sm:p-6 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <button type="button" data-nav-section="courses" class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-brand-700 bg-surface-2 hover:bg-brand-50 border border-line px-3 min-h-9 rounded-lg cursor-pointer">
              <i data-lucide="arrow-left" class="w-4 h-4"></i>
              <span>All Course Groups</span>
            </button>
            <div class="flex items-center gap-2">
              ${
                g.isMember
                  ? `<button type="button" data-open-chat="course" data-room-id="${g.groupId}" class="inline-flex items-center gap-1.5 font-semibold rounded-lg border border-brand-200 bg-brand-50 hover:bg-brand-100 text-brand-700 text-xs px-3.5 min-h-9 cursor-pointer">
                      <i data-lucide="message-circle" class="w-4 h-4"></i>
                      <span>Course Chat</span>
                    </button>`
                  : ''
              }
              <button type="button" data-toggle-group="${g.groupId}" ${state.busyIds.has(`group-${g.groupId}`) ? 'disabled' : ''} class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg border text-xs px-4 min-h-9 cursor-pointer disabled:opacity-60 transition-colors ${
                g.isMember
                  ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                  : 'bg-brand-700 text-inverse border-brand-700 hover:bg-brand-800'
              }">
                ${g.isMember ? 'Leave' : 'Join'}
              </button>
            </div>
          </div>

          <div>
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-xs font-bold px-2.5 py-0.5 rounded-md bg-brand-50 text-brand-700">${escapeHtml(g.courseCode || '')}</span>
              <span class="text-xs text-slate-500">${pluralize(g.membersCount || 0, 'member')}</span>
            </div>
            <h1 class="text-xl font-bold text-slate-900 mt-2">${escapeHtml(formatCourseGroupTitle(g))}</h1>
            ${g.description ? `<p class="text-sm text-slate-600 mt-1">${escapeHtml(g.description)}</p>` : ''}
          </div>

          <div class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-line">
            <button
              type="button"
              data-course-tab="posts"
              class="inline-flex items-center gap-2 px-4 min-h-10 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                cd.subtab === 'posts'
                  ? 'bg-brand-700 text-inverse shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-surface-2'
              }"
            >
              <i data-lucide="message-square" class="w-4 h-4"></i>
              <span>Posts &amp; Discussions</span>
            </button>
            <button
              type="button"
              data-course-tab="files"
              class="inline-flex items-center gap-2 px-4 min-h-10 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                cd.subtab === 'files'
                  ? 'bg-brand-700 text-inverse shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-surface-2'
              }"
            >
              <i data-lucide="folder-open" class="w-4 h-4"></i>
              <span>Files (${filesCount})</span>
            </button>
            <button
              type="button"
              data-course-tab="members"
              class="inline-flex items-center gap-2 px-4 min-h-10 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                cd.subtab === 'members'
                  ? 'bg-brand-700 text-inverse shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-surface-2'
              }"
            >
              <i data-lucide="users" class="w-4 h-4"></i>
              <span>Members (${g.membersCount || cd.members.length})</span>
            </button>
          </div>
        </div>

        ${
          cd.subtab === 'files'
            ? renderFilesBrowser({
                files: cd.files,
                loading: cd.filesLoading,
                error: cd.filesError,
                searchValue: cd.filesSearch,
                typeValue: cd.filesType,
                searchInputId: 'course-files-search',
                typeAttrName: 'data-course-file-type',
                emptyActionAttr: 'data-course-tab="posts"',
                emptyHint:
                  'PDFs, slides, and images attached to posts in this course group automatically appear here.',
              })
            : cd.subtab === 'members'
            ? renderMembersList(cd.members, cd.membersLoading)
            : renderCoursePostsTab(g, canPost)
        }
      </div>
    `;
  }

  function renderCoursePostsTab(group, canPost) {
    const cd = state.courseDetail;
    const writeBlocked = isUserRestrictedOrMuted().blocked;
    return `
      <div class="space-y-5">
        <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5">
          ${
            canPost && writeBlocked
              ? renderWriteRestrictionBanner()
              : canPost
              ? `<form id="course-post-composer-form" class="space-y-3">
                  <div class="flex items-start gap-3">
                    ${renderUserAvatar(state.user, 'card')}
                    <div class="flex-1 min-w-0 space-y-2.5">
                      <label for="course-post-input" class="sr-only">Share study notes or ask a question</label>
                      <textarea
                        id="course-post-input"
                        rows="3"
                        maxlength="5000"
                        placeholder="Share lecture PDFs, slides, summaries, or ask a question in ${escapeHtml(group.courseCode || group.title)}…"
                        class="w-full text-sm bg-surface-2 border border-line rounded-lg p-3 focus:bg-surface-1 focus:border-brand-500 outline-none resize-y"
                      >${escapeHtml(cd.newPostContent)}</textarea>

                      ${
                        cd.newPostFiles.length
                          ? `<ul class="flex flex-wrap gap-2">
                              ${cd.newPostFiles
                                .map(
                                  (f, idx) => `
                                <li class="inline-flex items-center gap-2 text-xs bg-surface-2 border border-line px-2.5 py-1.5 rounded-lg">
                                  <i data-lucide="file-text" class="w-3.5 h-3.5 text-brand-600 shrink-0"></i>
                                  <span class="truncate max-w-[200px] font-medium">${escapeHtml(f.name)}</span>
                                  <span class="text-[11px] text-slate-500">${formatFileSize(f.size)}</span>
                                  <button type="button" data-remove-course-file="${idx}" class="text-slate-500 hover:text-red-600 cursor-pointer" aria-label="Remove file">
                                    <i data-lucide="x" class="w-3.5 h-3.5"></i>
                                  </button>
                                </li>
                              `
                                )
                                .join('')}
                            </ul>`
                          : ''
                      }

                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <label for="course-post-files-input" class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-brand-700 bg-surface-2 hover:bg-brand-50 border border-line px-3 min-h-9 rounded-lg transition-colors cursor-pointer">
                          <i data-lucide="upload" class="w-3.5 h-3.5"></i>
                          <span>Upload PDF / Study Files</span>
                          <input id="course-post-files-input" type="file" multiple accept="${ACCEPTED_POST_FILE_ATTR}" class="sr-only" />
                        </label>
                        <button type="submit" ${cd.isPublishing ? 'disabled' : ''} class="inline-flex items-center gap-1.5 bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-inverse text-sm font-semibold px-4 min-h-10 rounded-lg cursor-pointer">
                          <i data-lucide="send" class="w-4 h-4"></i>
                          <span>${cd.isPublishing ? 'Uploading & Posting…' : 'Post to Group'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </form>`
              : `<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p class="text-sm font-semibold text-slate-900">Join this course group to post &amp; upload materials</p>
                    <p class="text-xs text-slate-600 mt-0.5">You can browse existing discussions and download shared files under the Files tab.</p>
                  </div>
                  <button type="button" data-toggle-group="${group.groupId}" class="bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer shrink-0">
                    Join
                  </button>
                </div>`
          }
        </div>

        ${
          cd.postsLoading
            ? `<div class="bg-surface-1 rounded-2xl border border-line p-8 text-center text-xs text-slate-500">Loading course group posts…</div>`
            : cd.postsError
            ? `<div class="bg-surface-1 rounded-2xl border border-red-200 p-6 text-center text-xs text-red-700">${escapeHtml(cd.postsError)}</div>`
            : cd.posts.length === 0
            ? `<div class="bg-surface-1 rounded-2xl border border-dashed border-line p-10 text-center space-y-2">
                <i data-lucide="book-open" class="w-8 h-8 text-slate-400 mx-auto"></i>
                <p class="text-sm font-semibold text-slate-900">No posts in this course group yet</p>
                <p class="text-xs text-slate-600">Share lecture notes, PDFs, or questions with your classmates above.</p>
              </div>`
            : `<div class="space-y-4">
                ${cd.posts.map((p) => renderPostCard(p)).join('')}
              </div>`
        }
      </div>
    `;
  }


  async function loadCourseGroupFiles(groupId) {
    state.courseDetail.filesLoading = true;
    state.courseDetail.filesError = null;
    renderShell();
    try {
      const res = await window.DataService.getClassGroupFiles(groupId, {
        search: state.courseDetail.filesSearch || undefined,
        type: state.courseDetail.filesType || 'all',
        limit: 100,
      });
      if (state.courseDetail.groupId !== groupId) return;
      state.courseDetail.files = res.files || [];
    } catch (err) {
      if (state.courseDetail.groupId !== groupId) return;
      state.courseDetail.filesError = err?.message || 'Unable to load course files.';
    } finally {
      if (state.courseDetail.groupId === groupId) {
        state.courseDetail.filesLoading = false;
        renderShell();
      }
    }
  }

  async function openCourseGroup(groupId, subtab = 'posts', { replaceHistory = false } = {}) {
    closeChatStream();
    leaveAdminSectionIfNeeded('course_detail');
    const existingGroup = state.classGroups.find((g) => g.groupId === groupId) || null;
    const validSub = subtab === 'files' || subtab === 'members' ? subtab : 'posts';
    state.activeSection = 'course_detail';
    state.courseDetail = {
      groupId,
      group: existingGroup,
      subtab: validSub,
      posts: [],
      postsLoading: true,
      postsError: null,
      files: [],
      filesLoading: true,
      filesError: null,
      filesSearch: '',
      filesType: 'all',
      filesSource: 'all',
      members: [],
      membersLoading: true,
      newPostContent: '',
      newPostFiles: [],
      isPublishing: false,
    };

    const nextUrl = `/index.html?tab=course_detail&groupId=${encodeURIComponent(groupId)}&subtab=${encodeURIComponent(validSub)}`;
    updateBrowserUrl(nextUrl, replaceHistory);
    renderShell();
    window.scrollTo({ top: 0 });

    try {
      const [group, postsRes, filesRes, membersRes] = await Promise.all([
        window.DataService.getClassGroup(groupId),
        window.DataService.getPosts({
          feedType: 'class_group',
          targetId: groupId,
          limit: 50,
        }),
        window.DataService.getClassGroupFiles(groupId, { limit: 100 }),
        window.DataService.getClassGroupMembers(groupId, { limit: 100 }),
      ]);
      if (state.activeSection !== 'course_detail' || state.courseDetail.groupId !== groupId) {
        return;
      }
      state.courseDetail.group = group;
      state.courseDetail.posts = postsRes.posts || [];
      state.courseDetail.files = filesRes.files || [];
      state.courseDetail.members = membersRes.members || [];
      state.courseDetail.postsLoading = false;
      state.courseDetail.filesLoading = false;
      state.courseDetail.membersLoading = false;
      state.classGroups = state.classGroups.map((g) =>
        g.groupId === groupId ? { ...g, ...group } : g
      );
    } catch (err) {
      if (state.activeSection !== 'course_detail' || state.courseDetail.groupId !== groupId) {
        return;
      }
      state.courseDetail.postsLoading = false;
      state.courseDetail.filesLoading = false;
      state.courseDetail.membersLoading = false;
      state.courseDetail.postsError = err?.message || 'Unable to load course group.';
      state.courseDetail.filesError = err?.message || 'Unable to load course files.';
    }
    renderShell();
  }


  Object.assign(D, {
    renderFilesBrowser,
    renderMembersList,
    renderCoursesSection,
    renderCourseDetailSection,
    loadCourseGroupFiles,
    openCourseGroup,
  });
})();
