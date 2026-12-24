(function () {
  const D = window.DashboardApp;
  const { pluralize, formatShortDate, formatEventDate, escapeHtml, safeUrl } =
    window.Validators;
  const {
    state,
    ACCEPTED_POST_FILE_ATTR,
    getCurrentUserId,
    isOwnPost,
    canManagePostClub,
    isPostBookmarked,
    getEventOwnerLabel,
    formatCourseGroupTitle,
    formatFileSize,
    getFileMeta,
    renderUserAvatar,
    isUserRestrictedOrMuted,
    renderWriteRestrictionBanner,
    showToast,
    renderShell,
  } = D;

  function buildCommentTree(items) {
    const byId = new Map();
    const roots = [];
    (items || []).forEach((c) => {
      byId.set(c.commentId, { ...c, replies: [] });
    });
    byId.forEach((node) => {
      const parentId = node.parentCommentId || null;
      if (parentId && byId.has(parentId)) {
        byId.get(parentId).replies.push(node);
      } else {
        roots.push(node);
      }
    });
    return roots;
  }

  function renderCommentNode(postId, c, entry, depth = 0) {
    const isReplyingHere = entry.replyToCommentId === c.commentId;
    const replyDraft = (entry.replyDrafts && entry.replyDrafts[c.commentId]) || '';
    const isSubmittingThis = entry.submittingParentId === c.commentId;
    const myId = getCurrentUserId();
    const isOwnComment = Boolean(myId && c.author?.userId === myId);
    const parentPost = findPostById(postId);
    const isPostAuthor = Boolean(myId && parentPost?.author?.userId === myId);
    const canDeleteComment = Boolean(
      isOwnComment || state.user?.role === 'ADMIN' || isPostAuthor
    );
    const writeDisabled = isUserRestrictedOrMuted().blocked;
    const childIndentCls =
      depth < 4 ? 'ms-4 sm:ms-6 ps-3 border-s-2 border-brand-200/80' : 'ms-2 ps-2.5 border-s-2 border-brand-200/60';

    return `
      <li class="space-y-2">
        <div class="p-2.5 rounded-xl bg-surface-2 border border-line text-xs space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <a href="/profile/${escapeHtml(c.author?.userId || '')}" data-open-profile="${escapeHtml(c.author?.userId || '')}" class="group inline-flex items-center gap-2 cursor-pointer">
              ${renderUserAvatar(c.author, 'xs', 'group-hover:ring-2 group-hover:ring-brand-500/40 transition')}
              <span class="font-semibold text-slate-900 group-hover:text-brand-700 group-hover:underline">${escapeHtml(c.author?.fullName || 'Student')}</span>
            </a>
            <span class="text-[11px] text-slate-500">${formatShortDate(c.createdAt)}</span>
          </div>
          <p dir="auto" class="text-slate-700 whitespace-pre-line ps-8 break-words">${escapeHtml(c.content)}</p>
          <div class="ps-8 pt-0.5 flex items-center gap-3">
            ${
              !writeDisabled
                ? `<button
                    type="button"
                    data-reply-to-comment="${escapeHtml(c.commentId)}"
                    data-post-id="${escapeHtml(postId)}"
                    class="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-brand-700 transition-colors cursor-pointer"
                  >
                    <i data-lucide="corner-down-right" class="w-3 h-3"></i>
                    <span>${isReplyingHere ? 'Cancel reply' : 'Reply'}</span>
                  </button>`
                : ''
            }
            ${
              !isOwnComment
                ? `<button
                    type="button"
                    data-report-comment="${escapeHtml(c.commentId)}"
                    data-post-id="${escapeHtml(postId)}"
                    class="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-red-700 transition-colors cursor-pointer"
                  >
                    <i data-lucide="flag" class="w-3 h-3"></i>
                    <span>Report</span>
                  </button>`
                : ''
            }
            ${
              canDeleteComment
                ? `<button
                    type="button"
                    data-delete-comment="${escapeHtml(c.commentId)}"
                    data-post-id="${escapeHtml(postId)}"
                    class="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-red-700 transition-colors cursor-pointer"
                  >
                    <i data-lucide="trash-2" class="w-3 h-3"></i>
                    <span>Delete</span>
                  </button>`
                : ''
            }
            ${
              c.replies.length > 0
                ? `<span class="text-[11px] text-slate-400">${pluralize(c.replies.length, 'reply', 'replies')}</span>`
                : ''
            }
          </div>
          ${
            isReplyingHere
              ? `<form
                  data-nested-reply-form="${escapeHtml(postId)}"
                  data-parent-comment-id="${escapeHtml(c.commentId)}"
                  class="ps-8 pt-2 space-y-1.5"
                >
                  <div class="flex items-center justify-between text-[11px] text-slate-500">
                    <span>Replying to <strong class="text-slate-800">${escapeHtml(c.author?.fullName || 'Student')}</strong></span>
                    <button
                      type="button"
                      data-cancel-nested-reply="${escapeHtml(postId)}"
                      class="text-slate-500 hover:text-slate-800 hover:underline cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                  <div class="flex items-center gap-2">
                    <input
                      type="text"
                      data-nested-reply-input="${escapeHtml(c.commentId)}"
                      data-post-id="${escapeHtml(postId)}"
                      value="${escapeHtml(replyDraft)}"
                      placeholder="Write a reply to ${escapeHtml(c.author?.fullName || 'Student')}…"
                      class="flex-1 text-xs bg-surface-1 border border-line rounded-lg px-3 py-1.5 focus:border-brand-500 outline-none"
                    />
                    <button
                      type="submit"
                      ${isSubmittingThis ? 'disabled' : ''}
                      class="bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-inverse text-xs font-semibold px-3 min-h-8 rounded-lg cursor-pointer shrink-0"
                    >
                      ${isSubmittingThis ? 'Sending…' : 'Reply'}
                    </button>
                  </div>
                </form>`
              : ''
          }
        </div>
        ${
          c.replies.length > 0
            ? `<ul class="space-y-2 ${childIndentCls}">
                ${c.replies.map((child) => renderCommentNode(postId, child, entry, depth + 1)).join('')}
              </ul>`
            : ''
        }
      </li>
    `;
  }

  function renderCommentsBlock(postId) {
    const entry = state.expandedComments[postId];
    if (!entry) return '';

    const commentTree = buildCommentTree(entry.items);

    return `
      <div class="pt-3 border-t border-line space-y-3">
        ${
          entry.loading
            ? `<p class="text-xs text-slate-500">Loading replies…</p>`
            : entry.error
            ? `<p class="text-xs text-red-700">${escapeHtml(entry.error)}</p>`
            : commentTree.length === 0
            ? `<p class="text-xs text-slate-500">No replies yet. Be the first to reply!</p>`
            : `<ul class="space-y-2.5">
                ${commentTree.map((c) => renderCommentNode(postId, c, entry, 0)).join('')}
              </ul>`
        }
        ${
          isUserRestrictedOrMuted().blocked
            ? `<p class="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">Replying is currently disabled while your posting restriction or timeout is active.</p>`
            : `<form data-comment-form="${postId}" class="flex items-center gap-2">
                <input
                  type="text"
                  data-comment-input="${postId}"
                  value="${escapeHtml(entry.draft || '')}"
                  placeholder="Write a helpful reply…"
                  class="flex-1 text-xs bg-surface-2 border border-line rounded-lg px-3 py-2 focus:bg-surface-1 focus:border-brand-500 outline-none"
                />
                <button
                  type="submit"
                  ${entry.submitting ? 'disabled' : ''}
                  class="bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-inverse text-xs font-semibold px-3 min-h-9 rounded-lg cursor-pointer"
                >
                  ${entry.submitting ? 'Sending…' : 'Reply'}
                </button>
              </form>`
        }
      </div>
    `;
  }

  const POST_TYPE_META = {
    ACADEMIC: { label: 'Course Q&A', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
    CLUB_EVENT: { label: 'Club Activity', cls: 'bg-teal-50 text-teal-700 border-teal-200' },
    GENERAL: { label: 'Campus Update', cls: 'bg-slate-100 text-slate-700 border-line' },
  };

  function renderAttachmentCard(att) {
    const meta = getFileMeta(att.name, att.mimeType, att.type);
    const sizeText = formatFileSize(att.sizeBytes);
    const safeAttUrl = safeUrl(att.url);
    return `
      <li class="rounded-xl bg-surface-2 border border-line overflow-hidden">
        ${
          meta.isImage && safeAttUrl
            ? `<div class="border-b border-line bg-surface-0/40 max-h-72 overflow-hidden flex items-center justify-center">
                <img src="${escapeHtml(safeAttUrl)}" alt="${escapeHtml(att.name)}" class="max-h-72 w-auto object-contain" />
              </div>`
            : ''
        }
        <div class="flex items-center justify-between gap-3 p-3">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${meta.badgeCls}">
              <i data-lucide="${meta.icon}" class="w-4 h-4"></i>
            </div>
            <div class="min-w-0">
              <div class="text-xs font-semibold text-slate-900 truncate">${escapeHtml(att.name)}</div>
              <div class="flex items-center gap-2 text-[11px] text-slate-500">
                <span class="font-semibold">${meta.label}</span>
                ${sizeText ? `<span>· ${sizeText}</span>` : ''}
              </div>
            </div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            ${
              safeAttUrl && (meta.isPdf || meta.isImage)
                ? `<button
                    type="button"
                    data-preview-file
                    data-file-name="${escapeHtml(att.name)}"
                    data-file-url="${escapeHtml(safeAttUrl)}"
                    data-file-mime="${escapeHtml(att.mimeType || '')}"
                    data-file-type="${escapeHtml(att.type || '')}"
                    class="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-brand-700 hover:bg-surface-1 border border-line px-2.5 min-h-8 rounded-md transition-colors cursor-pointer"
                  >
                    <i data-lucide="eye" class="w-3.5 h-3.5"></i>
                    <span>Preview</span>
                  </button>`
                : ''
            }
            ${
              safeAttUrl
                ? `<a
                    href="${escapeHtml(safeAttUrl)}"
                    download="${escapeHtml(att.name)}"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:bg-brand-50 px-2.5 min-h-8 rounded-md transition-colors cursor-pointer"
                  >
                    <i data-lucide="download" class="w-3.5 h-3.5"></i>
                    <span>Download</span>
                  </a>`
                : '<span class="text-[11px] text-slate-400 px-2">Blocked link</span>'
            }
          </div>
        </div>
      </li>
    `;
  }

  function renderPostCard(post, options = {}) {
    const meta = POST_TYPE_META[post.postType] || POST_TYPE_META.GENERAL;
    const isReported = state.reportedPostIds.has(post.postId);
    const authorId = post.author?.userId || post.authorId || '';
    const authorName = post.author?.fullName || 'Almaarefa Student';
    const ownPost = isOwnPost(post);
    const isAdmin = state.user?.role === 'ADMIN';
    const clubManager = Boolean(options.canManageClub || canManagePostClub(post));
    const canEditPost = post.clubId ? clubManager : ownPost || isAdmin;
    const canDirectDelete = post.clubId ? clubManager : ownPost;
    const bookmarked = isPostBookmarked(post);

    return `
      <div class="campus-card card-interactive bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-3.5">
        <div class="flex items-start justify-between gap-3">
          <a
            href="/profile/${escapeHtml(authorId)}"
            data-open-profile="${escapeHtml(authorId)}"
            class="group flex items-center gap-3 min-w-0 cursor-pointer rounded-xl -m-1 p-1 hover:bg-surface-2/70 transition-colors"
          >
            ${renderUserAvatar(post.author, 'card', 'group-hover:ring-2 group-hover:ring-brand-500/40 transition')}
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-x-1.5">
                <h2 data-i18n-skip class="text-sm font-bold text-slate-900 group-hover:text-brand-700 group-hover:underline transition-colors">${escapeHtml(authorName)}</h2>
                ${post.author?.isVerified ? '<i data-lucide="check-circle-2" class="w-4 h-4 text-gold-600 icon-bold" title="Verified Academic Member"></i>' : ''}
                <span data-i18n-skip class="text-xs text-slate-500">@${escapeHtml(post.author?.username || 'student')}</span>
              </div>
              <p class="text-xs text-slate-500">
                <span data-i18n-skip>${escapeHtml(
                  post.author?.departmentName && window.I18n?.translateDepartment
                    ? window.I18n.translateDepartment(post.author.departmentName, post.author.departmentCode)
                    : post.author?.departmentName || (window.I18n?.translateDepartment ? window.I18n.translateDepartment('Almaarefa University') : 'Almaarefa University')
                )}</span> · ${formatShortDate(post.createdAt)}
              </p>
            </div>
          </a>
          <span class="text-[11px] font-semibold px-2.5 py-1 rounded-full border shrink-0 ${meta.cls}">
            ${meta.label}
          </span>
        </div>

        <p dir="auto" class="text-sm text-slate-800 leading-relaxed whitespace-pre-line break-words">${escapeHtml(post.content)}</p>

        ${
          post.attachments?.length
            ? `<ul class="space-y-2 pt-1">
                ${post.attachments.map((att) => renderAttachmentCard(att)).join('')}
              </ul>`
            : ''
        }

        <div class="pt-2 border-t border-line flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div class="flex items-center gap-1.5">
            <button type="button" data-like-post="${post.postId}" ${state.busyIds.has(`like-${post.postId}`) ? 'disabled' : ''} class="inline-flex items-center gap-1.5 px-2.5 min-h-9 rounded-lg transition-colors cursor-pointer disabled:opacity-60 ${
              post.stats?.hasLiked
                ? 'text-rose-600 font-semibold hover:bg-rose-50'
                : 'font-medium hover:text-slate-900 hover:bg-surface-2'
            }">
              <i data-lucide="heart" class="w-4 h-4 ${post.stats?.hasLiked ? 'fill-current' : ''}"></i>
              <span>${pluralize(post.stats?.likesCount || 0, 'Like')}</span>
            </button>
            <button type="button" data-toggle-comments="${post.postId}" class="inline-flex items-center gap-1.5 font-medium px-2.5 min-h-9 rounded-lg hover:text-slate-900 hover:bg-surface-2 transition-colors cursor-pointer">
              <i data-lucide="message-square" class="w-4 h-4"></i>
              <span>${pluralize(post.stats?.commentsCount || 0, 'Reply', 'Replies')}</span>
            </button>
            <button type="button" data-toggle-bookmark="${post.postId}" aria-label="${bookmarked ? 'Remove bookmark' : 'Bookmark post'}" title="${bookmarked ? 'Saved' : 'Save post'}" ${state.busyIds.has(`bookmark-${post.postId}`) ? 'disabled' : ''} class="inline-flex items-center gap-1.5 px-2.5 min-h-9 rounded-lg transition-colors cursor-pointer disabled:opacity-60 ${
              bookmarked
                ? 'text-brand-700 font-semibold hover:bg-brand-50'
                : 'font-medium hover:text-slate-900 hover:bg-surface-2'
            }">
              <i data-lucide="bookmark" class="w-4 h-4 ${bookmarked ? 'fill-current' : ''}"></i>
              <span>${bookmarked ? 'Saved' : 'Save'}</span>
            </button>
          </div>
          <div class="flex items-center gap-1.5">
            ${
              canEditPost
                ? `<button type="button" data-ask-edit-post="${post.postId}" class="inline-flex items-center gap-1.5 font-medium px-2.5 min-h-9 rounded-lg transition-colors cursor-pointer text-slate-500 hover:text-brand-700 hover:bg-brand-50">
                    <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                    <span>Edit</span>
                  </button>`
                : ''
            }
            ${
              canDirectDelete
                ? `<button type="button" data-ask-delete-own-post="${post.postId}" class="inline-flex items-center gap-1.5 font-medium px-2.5 min-h-9 rounded-lg transition-colors cursor-pointer text-slate-500 hover:text-red-700 hover:bg-red-50">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                    <span>Delete</span>
                  </button>`
                : isAdmin
                ? `<div class="flex items-center gap-1">
                    ${
                      authorId
                        ? `<button type="button" data-open-admin-dossier="${escapeHtml(authorId)}" title="Open author moderation dossier" class="inline-flex items-center gap-1 font-medium px-2 min-h-9 rounded-lg transition-colors cursor-pointer text-slate-500 hover:text-brand-700 hover:bg-brand-50">
                            <i data-lucide="shield-alert" class="w-3.5 h-3.5"></i>
                            <span>Dossier</span>
                          </button>`
                        : ''
                    }
                    <button type="button" data-ask-admin-delete-post="${post.postId}" class="inline-flex items-center gap-1.5 font-medium px-2.5 min-h-9 rounded-lg transition-colors cursor-pointer text-slate-500 hover:text-red-700 hover:bg-red-50">
                      <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                      <span>Remove</span>
                    </button>
                  </div>`
                : `<button type="button" data-report-post="${post.postId}" ${isReported || state.busyIds.has(`report-${post.postId}`) ? 'disabled' : ''} class="inline-flex items-center gap-1.5 font-medium px-2.5 min-h-9 rounded-lg transition-colors cursor-pointer disabled:opacity-60 text-slate-500 hover:text-red-700 hover:bg-red-50">
                    <i data-lucide="flag" class="w-3.5 h-3.5"></i>
                    <span>${isReported ? 'Reported' : 'Report'}</span>
                  </button>`
            }
          </div>
        </div>

        ${renderCommentsBlock(post.postId)}
      </div>
    `;
  }

  function renderBookmarksSection() {
    return `
      <div class="space-y-5">
        <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-6 flex items-center justify-between gap-4">
          <div>
            <h1 class="text-xl font-bold text-slate-900">Saved Bookmarks</h1>
            <p class="text-sm text-slate-600 mt-1">Posts you have bookmarked for quick access, newest first.</p>
          </div>
          <span class="text-xs font-semibold text-brand-700 bg-brand-50 border border-line px-3 py-1 rounded-full shrink-0">
            ${pluralize(state.bookmarks.length, 'saved post')}
          </span>
        </div>

        ${
          state.bookmarksLoading
            ? `<div class="bg-surface-1 rounded-2xl border border-line p-8 text-center text-xs text-slate-500">Loading your bookmarks…</div>`
            : state.bookmarksError
            ? `<div class="bg-surface-1 rounded-2xl border border-red-200 p-8 text-center space-y-3">
                <i data-lucide="alert-circle" class="w-7 h-7 text-red-600 mx-auto"></i>
                <p class="text-sm font-semibold text-slate-900">Unable to load bookmarks</p>
                <p class="text-xs text-slate-600">${escapeHtml(state.bookmarksError)}</p>
                <button type="button" id="retry-bookmarks-btn" class="bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer">Retry</button>
              </div>`
            : state.bookmarks.length === 0
            ? `<div class="bg-surface-1 rounded-2xl border border-dashed border-line p-10 text-center space-y-2.5">
                <i data-lucide="bookmark" class="w-8 h-8 text-slate-400 mx-auto"></i>
                <p class="text-sm font-semibold text-slate-900">No saved posts yet</p>
                <p class="text-xs text-slate-600">Tap the Save icon on any post in the Campus Feed to bookmark it here.</p>
                <button type="button" data-nav-section="feed" class="mt-2 inline-flex items-center gap-1.5 bg-brand-700 hover:bg-brand-800 text-inverse text-xs font-semibold px-4 min-h-9 rounded-lg cursor-pointer">
                  Browse Campus Feed
                </button>
              </div>`
            : `<div class="space-y-4">
                ${state.bookmarks.map((post) => renderPostCard(post)).join('')}
              </div>`
        }
      </div>
    `;
  }

  function renderFeedSection() {
    const { user } = state;
    const fullName = user.profile?.fullName || user.universityEmail;
    const firstName = fullName.split(' ')[0];
    const rawMajorName =
      user.profile?.departmentName ||
      user.profile?.department?.name ||
      'Almaarefa University';
    const majorName = window.I18n?.translateDepartment
      ? window.I18n.translateDepartment(
          user.profile?.department || rawMajorName,
          user.profile?.departmentCode
        )
      : rawMajorName;
    const hour = new Date().getHours();
    const t = window.I18n?.t?.bind(window.I18n);
    const greeting =
      hour < 12
        ? t
          ? t('dashboard.welcomeGreetingMorning')
          : 'Good morning'
        : hour < 17
        ? t
          ? t('dashboard.welcomeGreetingAfternoon')
          : 'Good afternoon'
        : t
        ? t('dashboard.welcomeGreetingEvening')
        : 'Good evening';
    const coursesCount = state.classGroups.length;
    const clubsCount = state.clubs.length;
    const eventsCount = state.events.length;
    const writeBlocked = isUserRestrictedOrMuted().blocked;

    const tabs = [
      { id: 'ALL', label: 'All Activity' },
      { id: 'ACADEMIC', label: 'Course Discussions' },
      { id: 'CLUB_EVENT', label: 'Club Announcements' },
      { id: 'GENERAL', label: 'Campus Updates' },
    ];

    return `
      <div class="space-y-5">
        <!-- Smart Welcome Card -->
        <section class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-5 sm:p-6">
          <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div class="flex items-center gap-4 min-w-0">
              ${renderUserAvatar(user, 'lg')}
              <div class="min-w-0 space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <h1 data-i18n-skip class="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight truncate">
                    ${escapeHtml(greeting)}${window.I18n?.isRtl?.() ? '،' : ','} ${escapeHtml(firstName)}
                  </h1>
                  ${
                    user.isVerified
                      ? `<span class="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-gold-50 text-gold-700 border border-gold-200">
                          <i data-lucide="badge-check" class="w-3.5 h-3.5 text-gold-600"></i>
                          <span>Verified Student</span>
                        </span>`
                      : `<span class="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-surface-2 text-slate-600 border border-line">
                          Campus Member
                        </span>`
                  }
                </div>
                <p class="text-xs sm:text-sm text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span data-i18n-skip class="inline-flex items-center gap-1 font-semibold text-brand-700">
                    <i data-lucide="graduation-cap" class="w-3.5 h-3.5"></i>
                    ${escapeHtml(majorName)}
                  </span>
                  <span class="text-slate-400">·</span>
                  <span data-i18n-skip>${escapeHtml(fullName)}</span>
                </p>
              </div>
            </div>

            <!-- 3 Quick-Stat One-Click Navigation Buttons -->
            <div class="grid grid-cols-3 gap-2.5 shrink-0">
              <button
                type="button"
                data-nav-section="courses"
                class="card-interactive flex flex-col items-start justify-between p-3 rounded-xl bg-surface-2 border border-line hover:bg-brand-50/60 text-start cursor-pointer min-w-[92px] sm:min-w-[108px]"
              >
                <div class="w-full flex items-center justify-between gap-2">
                  <i data-lucide="book-open" class="w-4 h-4 text-brand-700"></i>
                  <span class="text-base font-extrabold text-slate-900 tabular-nums">${coursesCount}</span>
                </div>
                <span class="text-[11px] font-semibold text-slate-600 mt-1.5">Courses</span>
              </button>

              <button
                type="button"
                data-nav-section="clubs"
                class="card-interactive flex flex-col items-start justify-between p-3 rounded-xl bg-surface-2 border border-line hover:bg-brand-50/60 text-start cursor-pointer min-w-[92px] sm:min-w-[108px]"
              >
                <div class="w-full flex items-center justify-between gap-2">
                  <i data-lucide="users" class="w-4 h-4 text-brand-700"></i>
                  <span class="text-base font-extrabold text-slate-900 tabular-nums">${clubsCount}</span>
                </div>
                <span class="text-[11px] font-semibold text-slate-600 mt-1.5">Clubs</span>
              </button>

              <button
                type="button"
                data-nav-section="calendar"
                class="card-interactive flex flex-col items-start justify-between p-3 rounded-xl bg-surface-2 border border-line hover:bg-brand-50/60 text-start cursor-pointer min-w-[92px] sm:min-w-[108px]"
              >
                <div class="w-full flex items-center justify-between gap-2">
                  <i data-lucide="calendar-days" class="w-4 h-4 text-gold-600"></i>
                  <span class="text-base font-extrabold text-slate-900 tabular-nums">${eventsCount}</span>
                </div>
                <span class="text-[11px] font-semibold text-slate-600 mt-1.5">Events</span>
              </button>
            </div>
          </div>
        </section>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div class="lg:col-span-8 space-y-5">
            ${
              writeBlocked
                ? renderWriteRestrictionBanner()
                : `<!-- Post Composer -->
                  <div class="campus-card bg-surface-1 rounded-2xl border border-line shadow-sm p-4 sm:p-5">
                    <form id="post-composer-form">
                      <div class="flex items-start gap-3">
                        ${renderUserAvatar(user, 'card')}
                        <div class="flex-1 min-w-0">
                          <label for="post-composer-input" class="sr-only">Write a post</label>
                          <textarea
                            id="post-composer-input"
                            dir="auto"
                            rows="3"
                            maxlength="2000"
                            placeholder="Ask a course question or share an update, ${escapeHtml(firstName)}…"
                            class="w-full text-sm bg-surface-2 border border-line rounded-xl p-3 focus:bg-surface-1 focus:border-brand-500 focus:outline-none resize-y transition-colors"
                          >${escapeHtml(state.newPostContent)}</textarea>
                          ${
                            state.postAttachmentFile
                              ? `<div class="mt-2 inline-flex items-center gap-2 text-xs bg-surface-2 border border-line px-2.5 py-1 rounded-lg">
                                  <i data-lucide="file-text" class="w-3.5 h-3.5 text-brand-600"></i>
                                  <span class="truncate max-w-xs">${escapeHtml(state.postAttachmentFile.name)}</span>
                                  <button type="button" id="clear-post-attachment" class="text-slate-500 hover:text-red-600 cursor-pointer" aria-label="Remove attachment">
                                    <i data-lucide="x" class="w-3.5 h-3.5"></i>
                                  </button>
                                </div>`
                              : ''
                          }
                          <div class="mt-2 flex flex-wrap items-center justify-between gap-2">
                            <div class="flex flex-wrap items-center gap-2">
                              <label for="post-type-select" class="sr-only">Post category</label>
                              <select id="post-type-select" class="text-xs bg-surface-2 border border-line rounded-xl px-2.5 min-h-9 font-medium text-slate-700 cursor-pointer">
                                <option value="ACADEMIC" ${state.newPostType === 'ACADEMIC' ? 'selected' : ''}>Academic / Course Q&amp;A</option>
                                <option value="GENERAL" ${state.newPostType === 'GENERAL' ? 'selected' : ''}>General Campus Discussion</option>
                              </select>
                              <label for="post-attachment-input" class="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-brand-700 px-2.5 min-h-9 rounded-xl hover:bg-surface-2 transition-colors cursor-pointer">
                                <i data-lucide="paperclip" class="w-3.5 h-3.5"></i>
                                <span>Attach file</span>
                                <input id="post-attachment-input" type="file" accept="${ACCEPTED_POST_FILE_ATTR}" class="sr-only" />
                              </label>
                            </div>
                            <button type="submit" ${state.isPublishingPost ? 'disabled' : ''} class="inline-flex items-center gap-1.5 bg-brand-700 hover:bg-brand-800 disabled:opacity-60 disabled:cursor-not-allowed text-inverse text-sm font-semibold px-4 min-h-10 rounded-xl transition-colors shadow-sm cursor-pointer">
                              <i data-lucide="send" class="w-4 h-4"></i>
                              <span>${state.isPublishingPost ? 'Publishing…' : 'Publish'}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </form>
                  </div>`
            }

          ${
            state.searchQuery
              ? `<div class="bg-surface-1 rounded-xl border border-line px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <span>Showing posts matching <strong class="text-slate-900">“${escapeHtml(state.searchQuery)}”</strong></span>
                  <button type="button" id="clear-post-search-btn" class="font-semibold text-brand-700 hover:underline cursor-pointer">Clear search</button>
                </div>`
              : ''
          }

          <!-- Feed Filter Tabs -->
          <div class="scroll-fade-x flex items-center gap-1 overflow-x-auto bg-surface-1 rounded-xl p-1.5 border border-line shadow-sm">
            ${tabs
              .map(
                (t) => `
              <button
                type="button"
                data-feed-filter="${t.id}"
                class="flex-1 whitespace-nowrap min-h-9 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  state.feedFilter === t.id
                    ? 'bg-brand-700 text-inverse shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-surface-2'
                }"
              >
                ${t.label}
              </button>
            `
              )
              .join('')}
          </div>

          <!-- Posts List -->
          <div class="space-y-4">
            ${
              state.feedLoading
                ? `<div class="bg-surface-1 rounded-2xl border border-line p-6 text-center text-xs text-slate-500">Refreshing campus feed…</div>`
                : state.posts.length === 0
                ? `<div class="bg-surface-1 rounded-2xl border border-dashed border-line p-10 text-center space-y-2">
                    <i data-lucide="inbox" class="w-8 h-8 text-slate-400 mx-auto"></i>
                    <p class="text-sm font-semibold text-slate-900">No posts match this view</p>
                    <p class="text-xs text-slate-600">Try clearing the filter or search, or start a new discussion above.</p>
                  </div>`
                : state.posts.map((post) => renderPostCard(post)).join('')
            }
          </div>
        </div>

        <!-- Right Widgets -->
        <aside class="lg:col-span-4 space-y-6">
          <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5">
            <div class="flex items-center justify-between mb-3.5">
              <h2 class="text-sm font-bold text-slate-900 flex items-center gap-2">
                <i data-lucide="book-open" class="w-4 h-4 text-brand-600"></i>
                <span>Official Course Groups</span>
              </h2>
              <button type="button" data-nav-section="courses" class="text-xs font-semibold text-brand-700 hover:underline cursor-pointer">View all</button>
            </div>
            ${
              state.classGroups.length === 0
                ? `<p class="text-xs text-slate-500">No course groups available yet.</p>`
                : `<ul class="space-y-3">
                    ${state.classGroups
                      .slice(0, 4)
                      .map(
                        (g) => `
                      <li class="p-3 rounded-lg bg-surface-2 border border-line space-y-2">
                        <div class="flex items-start justify-between gap-2">
                          <button type="button" data-open-course="${g.groupId}" data-course-subtab="posts" class="min-w-0 text-start group cursor-pointer">
                            <span class="text-[11px] font-bold text-brand-700 bg-brand-50 px-2 py-0.5 rounded">${escapeHtml(g.courseCode || '')}</span>
                            <h3 class="text-xs font-semibold text-slate-900 group-hover:text-brand-700 group-hover:underline mt-1 truncate">${escapeHtml(g.courseName || formatCourseGroupTitle(g))}</h3>
                            <p class="text-[11px] text-slate-500">${pluralize(g.membersCount || 0, 'student')}</p>
                          </button>
                          <button type="button" data-open-course="${g.groupId}" data-course-subtab="files" title="Open Course Files" class="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-md border border-line bg-surface-1 hover:bg-brand-50 text-slate-700 hover:text-brand-700 cursor-pointer shrink-0">
                            <i data-lucide="folder-open" class="w-3 h-3"></i>
                            <span>Files (${g.filesCount || 0})</span>
                          </button>
                        </div>
                        <div class="flex items-center justify-end gap-1.5">
                          ${
                            g.isMember
                              ? `<button type="button" data-open-chat="course" data-room-id="${g.groupId}" title="Open course chat" class="inline-flex items-center justify-center gap-1 font-semibold rounded-md border border-line bg-surface-1 hover:bg-brand-50 text-brand-700 text-xs px-2.5 min-h-8 cursor-pointer">
                                  <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
                                  <span>Chat</span>
                                </button>`
                              : ''
                          }
                          <button type="button" data-toggle-group="${g.groupId}" ${state.busyIds.has(`group-${g.groupId}`) ? 'disabled' : ''} class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-md border text-xs px-3 min-h-8 shrink-0 cursor-pointer disabled:opacity-60 transition-colors ${
                            g.isMember
                              ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                              : 'bg-brand-700 text-inverse border-brand-700 hover:bg-brand-800'
                          }">
                            ${g.isMember ? 'Leave' : 'Join'}
                          </button>
                        </div>
                      </li>
                    `
                      )
                      .join('')}
                  </ul>`
            }
          </div>

          <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5">
            <div class="flex items-center justify-between mb-3.5">
              <h2 class="text-sm font-bold text-slate-900 flex items-center gap-2">
                <i data-lucide="calendar" class="w-4 h-4 text-brand-600"></i>
                <span>Upcoming Campus Events</span>
              </h2>
              <button type="button" data-nav-section="calendar" class="text-xs font-semibold text-brand-700 hover:underline cursor-pointer">View calendar</button>
            </div>
            ${
              state.events.length === 0
                ? `<p class="text-xs text-slate-500">No upcoming events scheduled.</p>`
                : `<ul class="space-y-3">
                    ${state.events
                      .slice(0, 3)
                      .map(
                        (ev) => `
                      <li class="p-3.5 rounded-lg bg-surface-2 border border-line space-y-1.5">
                        <div class="text-[11px] font-semibold text-brand-700">${escapeHtml(getEventOwnerLabel(ev))}</div>
                        <h3 class="text-xs font-bold text-slate-900">${escapeHtml(ev.title)}</h3>
                        <div class="flex items-center gap-1.5 text-[11px] text-slate-600">
                          <i data-lucide="calendar" class="w-3.5 h-3.5 text-slate-500"></i>
                          <span>${formatEventDate(ev.startTime)}</span>
                        </div>
                        <div class="flex items-center gap-1.5 text-[11px] text-slate-600">
                          <i data-lucide="map-pin" class="w-3.5 h-3.5 text-slate-500"></i>
                          <span>${escapeHtml(ev.location)}</span>
                        </div>
                        <div class="pt-1.5 flex items-center justify-between gap-2">
                          <span class="text-[11px] text-slate-500">${pluralize(ev.goingCount || 0, 'student')} going</span>
                          <button type="button" data-toggle-event="${ev.eventId}" aria-pressed="${Boolean(ev.isGoing)}" ${state.busyIds.has(`event-${ev.eventId}`) ? 'disabled' : ''} class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-md border text-xs px-3 min-h-9 shrink-0 cursor-pointer disabled:opacity-60 ${
                            ev.isGoing
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-brand-700 text-inverse border-brand-700 hover:bg-brand-800'
                          }">
                            ${ev.isGoing ? '<i data-lucide="check" class="w-3.5 h-3.5"></i>' : ''}
                            <span>Going</span>
                          </button>
                        </div>
                      </li>
                    `
                      )
                      .join('')}
                  </ul>`
            }
            </div>
          </aside>
        </div>
      </div>
    `;
  }


  function findPostById(postId) {
    return (
      state.posts.find((p) => p.postId === postId) ||
      state.bookmarks.find((p) => p.postId === postId) ||
      state.courseDetail.posts.find((p) => p.postId === postId) ||
      state.clubDetail.posts.find((p) => p.postId === postId) ||
      state.profileView.posts.find((p) => p.postId === postId) ||
      null
    );
  }

  function syncPostInLists(postId, updater) {
    state.posts = state.posts.map((p) => (p.postId === postId ? updater(p) : p));
    state.bookmarks = state.bookmarks.map((p) =>
      p.postId === postId ? updater(p) : p
    );
    state.courseDetail.posts = state.courseDetail.posts.map((p) =>
      p.postId === postId ? updater(p) : p
    );
    state.clubDetail.posts = state.clubDetail.posts.map((p) =>
      p.postId === postId ? updater(p) : p
    );
    state.profileView.posts = state.profileView.posts.map((p) =>
      p.postId === postId ? updater(p) : p
    );
  }

  function removePostFromState(postId) {
    const wasInProfile = state.profileView.posts.some((p) => p.postId === postId);
    state.posts = state.posts.filter((p) => p.postId !== postId);
    state.bookmarks = state.bookmarks.filter((p) => p.postId !== postId);
    state.courseDetail.posts = state.courseDetail.posts.filter((p) => p.postId !== postId);
    state.clubDetail.posts = state.clubDetail.posts.filter((p) => p.postId !== postId);
    state.profileView.posts = state.profileView.posts.filter((p) => p.postId !== postId);
    state.adminReports = state.adminReports.filter((r) => r.postId !== postId);
    if (wasInProfile && state.profileView.profile?.stats) {
      state.profileView.profile.stats.postsCount = Math.max(
        0,
        state.profileView.profile.stats.postsCount - 1
      );
    }
    delete state.expandedComments[postId];
  }


  async function loadBookmarksOnly() {
    state.bookmarksLoading = true;
    state.bookmarksError = null;
    renderShell();
    try {
      const res = await window.DataService.getBookmarks();
      state.bookmarks = res.posts || [];
    } catch (err) {
      state.bookmarksError = err?.message || 'Failed to load saved bookmarks.';
    } finally {
      state.bookmarksLoading = false;
      renderShell();
    }
  }

  async function loadFeedOnly() {
    state.feedLoading = true;
    renderShell();
    try {
      const postType = state.feedFilter === 'ALL' ? undefined : state.feedFilter;
      const res = await window.DataService.getPosts({
        feedType: 'all',
        postType,
        search: state.searchQuery || undefined,
      });
      state.posts = res.posts || [];
    } catch (err) {
      showToast(err?.message || 'Failed to load feed posts.', true);
    } finally {
      state.feedLoading = false;
      renderShell();
    }
  }


  Object.assign(D, {
    renderPostCard,
    renderBookmarksSection,
    renderFeedSection,
    findPostById,
    syncPostInLists,
    removePostFromState,
    loadBookmarksOnly,
    loadFeedOnly,
  });
})();
