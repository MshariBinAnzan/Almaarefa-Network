(function () {
  const D = window.DashboardApp;
  const { formatEventDate, escapeHtml } = window.Validators;
  const {
    state,
    getCurrentUserId,
    getEventOwnerLabel,
    formatTimeShort,
    formatCourseGroupTitle,
    getTodayDateValue,
  } = D;

  function renderCalendarSection() {
    const enrolledCourses = state.classGroups.filter((g) => g.isMember);
    const manageableClubs = state.clubs.filter(
      (c) => c.canManage || state.user?.role === 'ADMIN'
    );
    const draft = state.eventDraft || {
      title: '',
      location: '',
      date: getTodayDateValue(),
      startTime: '10:00',
      endTime: '11:30',
      target: '',
      description: '',
    };

    const isAdmin = state.user?.role === 'ADMIN';
    const mySubmittedEvents = (state.myEvents || []).filter(
      (ev) => ev.status === 'PENDING' || ev.status === 'REJECTED'
    );
    const getEventStatusBadge = (status) => {
      if (status === 'PENDING') {
        return `<span class="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">Pending Approval</span>`;
      }
      if (status === 'REJECTED') {
        return `<span class="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">Rejected</span>`;
      }
      return `<span class="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">Approved</span>`;
    };

    return `
      <div class="space-y-5">
        <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 class="text-xl font-bold text-slate-900">Campus Event Calendar</h1>
            <p class="text-sm text-slate-600 mt-1">Every upcoming Almaarefa University workshop, club activity, and seminar in one place.</p>
          </div>
          <button type="button" id="toggle-event-form-btn" class="inline-flex items-center gap-1.5 bg-brand-700 hover:bg-brand-800 text-inverse text-sm font-semibold px-4 min-h-11 rounded-lg cursor-pointer shrink-0">
            <i data-lucide="${state.showEventForm ? 'x' : 'plus'}" class="w-4 h-4"></i>
            <span>${state.showEventForm ? 'Cancel' : 'Create Event'}</span>
          </button>
        </div>

        ${
          state.showEventForm
            ? `
          <form id="create-event-form" novalidate class="bg-surface-1 rounded-2xl border border-line shadow-sm p-6 space-y-4">
            <div class="flex items-center justify-between gap-2">
              <h2 class="text-base font-bold text-slate-900">Schedule a New Event</h2>
            </div>
            ${
              !isAdmin
                ? `<div class="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center gap-2">
                    <i data-lucide="clock" class="w-4 h-4 shrink-0"></i>
                    <span>Student-created events are reviewed by an administrator before appearing on the public calendar.</span>
                  </div>`
                : ''
            }
            ${
              state.eventFormError
                ? `<div role="alert" class="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">${escapeHtml(state.eventFormError)}</div>`
                : ''
            }
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label for="event-title" class="block text-xs font-semibold text-slate-700 mb-1">Event Title <span class="text-red-600">*</span></label>
                <input id="event-title" type="text" required minlength="2" maxlength="200" value="${escapeHtml(draft.title)}" placeholder="e.g., CS312 Midterm Review Session" class="w-full px-3.5 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none" />
              </div>
              <div>
                <label for="event-location" class="block text-xs font-semibold text-slate-700 mb-1">Location (optional)</label>
                <input id="event-location" type="text" maxlength="255" value="${escapeHtml(draft.location)}" placeholder="e.g., Auditorium Hall B or Online" class="w-full px-3.5 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none" />
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label for="event-date" class="block text-xs font-semibold text-slate-700 mb-1">Date <span class="text-red-600">*</span></label>
                <input id="event-date" type="date" required value="${escapeHtml(draft.date)}" class="w-full px-3.5 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none" />
              </div>
              <div>
                <label for="event-start-time" class="block text-xs font-semibold text-slate-700 mb-1">Start Time <span class="text-red-600">*</span></label>
                <input id="event-start-time" type="time" required value="${escapeHtml(draft.startTime)}" class="w-full px-3.5 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none" />
              </div>
              <div>
                <label for="event-end-time" class="block text-xs font-semibold text-slate-700 mb-1">End Time <span class="text-red-600">*</span></label>
                <input id="event-end-time" type="time" required value="${escapeHtml(draft.endTime)}" class="w-full px-3.5 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none" />
              </div>
            </div>
            <div>
              <label for="event-target" class="block text-xs font-semibold text-slate-700 mb-1">Course or Club (optional)</label>
              <select id="event-target" class="w-full px-3.5 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none">
                <option value="" ${draft.target === '' ? 'selected' : ''}>General Campus Event</option>
                ${
                  enrolledCourses.length
                    ? `<optgroup label="My Course Groups">
                        ${enrolledCourses
                          .map(
                            (g) =>
                              `<option value="course:${escapeHtml(g.groupId)}" ${draft.target === `course:${g.groupId}` ? 'selected' : ''}>${escapeHtml(formatCourseGroupTitle(g))}</option>`
                          )
                          .join('')}
                      </optgroup>`
                    : ''
                }
                ${
                  manageableClubs.length
                    ? `<optgroup label="Clubs You Manage">
                        ${manageableClubs
                          .map(
                            (c) =>
                              `<option value="club:${escapeHtml(c.clubId)}" ${draft.target === `club:${c.clubId}` ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
                          )
                          .join('')}
                      </optgroup>`
                    : ''
                }
              </select>
            </div>
            <div>
              <label for="event-description" class="block text-xs font-semibold text-slate-700 mb-1">Description (optional)</label>
              <textarea id="event-description" rows="3" maxlength="3000" placeholder="Add agenda details, topics covered, or notes for attendees…" class="w-full px-3.5 py-2 text-sm rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-500 outline-none">${escapeHtml(draft.description)}</textarea>
            </div>
            <div class="flex items-center justify-end gap-2">
              <button type="button" id="cancel-event-form-btn" class="bg-surface-2 border border-line hover:bg-surface-3 text-slate-700 text-sm font-semibold px-4 min-h-10 rounded-lg cursor-pointer">
                Cancel
              </button>
              <button type="submit" ${state.isSubmittingEvent ? 'disabled' : ''} class="bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-inverse text-sm font-semibold px-4 min-h-10 rounded-lg cursor-pointer">
                ${state.isSubmittingEvent ? 'Submitting…' : isAdmin ? 'Publish Event' : 'Submit for Approval'}
              </button>
            </div>
          </form>
        `
            : ''
        }

        ${
          mySubmittedEvents.length > 0
            ? `
          <div class="bg-surface-1 rounded-2xl border border-line shadow-sm p-5 space-y-3">
            <div class="flex items-center justify-between gap-2">
              <h2 class="text-sm font-bold text-slate-900 flex items-center gap-2">
                <i data-lucide="inbox" class="w-4 h-4 text-brand-600"></i>
                <span>My Event Submissions</span>
              </h2>
              <span class="text-xs text-slate-500">${mySubmittedEvents.length}</span>
            </div>
            <ul class="space-y-3">
              ${mySubmittedEvents
                .map(
                  (ev) => `
                <li class="p-4 rounded-xl bg-surface-2 border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div class="space-y-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="text-xs font-bold text-brand-700">${escapeHtml(getEventOwnerLabel(ev))}</span>
                      ${getEventStatusBadge(ev.status)}
                    </div>
                    <h3 class="text-sm font-bold text-slate-900">${escapeHtml(ev.title)}</h3>
                    ${ev.description ? `<p class="text-xs text-slate-600">${escapeHtml(ev.description)}</p>` : ''}
                    <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                      <span>${formatEventDate(ev.startTime)} – ${formatTimeShort(ev.endTime)}</span>
                      ${ev.location ? `<span>· ${escapeHtml(ev.location)}</span>` : ''}
                    </div>
                    ${
                      ev.status === 'REJECTED' && ev.reviewNote
                        ? `<p class="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5 mt-1">Admin note: ${escapeHtml(ev.reviewNote)}</p>`
                        : ''
                    }
                  </div>
                  <div class="flex items-center gap-2 shrink-0">
                    <button type="button" data-edit-event="${escapeHtml(ev.eventId)}" class="inline-flex items-center justify-center gap-1 font-semibold rounded-lg border border-line bg-surface-1 hover:bg-surface-3 text-slate-700 text-xs px-3 min-h-9 cursor-pointer">
                      <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                      <span>Edit</span>
                    </button>
                    <button type="button" data-delete-event="${escapeHtml(ev.eventId)}" class="inline-flex items-center justify-center gap-1 font-semibold rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs px-3 min-h-9 cursor-pointer">
                      <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                      <span>Delete</span>
                    </button>
                  </div>
                </li>
              `
                )
                .join('')}
            </ul>
          </div>
        `
            : ''
        }

        ${
          state.events.length === 0
            ? `<div class="bg-surface-1 rounded-2xl border border-dashed border-line p-10 text-center text-sm text-slate-600">No upcoming campus events.</div>`
            : `<ul class="space-y-4">
                ${state.events
                  .map(
                    (ev) => `
                  <li class="campus-card card-interactive bg-surface-1 rounded-2xl border border-line shadow-sm p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div class="space-y-1.5">
                      <span class="text-xs font-bold text-brand-700">${escapeHtml(getEventOwnerLabel(ev))}</span>
                      <h2 class="text-base font-bold text-slate-900">${escapeHtml(ev.title)}</h2>
                      ${ev.description ? `<p class="text-sm text-slate-600">${escapeHtml(ev.description)}</p>` : ''}
                      <div class="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-slate-600">
                        <span>${formatEventDate(ev.startTime)} – ${formatTimeShort(ev.endTime)}</span>
                        ${ev.location ? `<span>· ${escapeHtml(ev.location)}</span>` : ''}
                        <span>· ${ev.goingCount || 0} going</span>
                      </div>
                    </div>
                    <div class="flex flex-wrap items-center gap-2 shrink-0">
                      ${(() => {
                        const myId = getCurrentUserId();
                        const clubMatch = ev.clubId
                          ? state.clubs.find((c) => c.clubId === ev.clubId)
                          : null;
                        const canManageEvent = Boolean(
                          (myId && ev.createdBy === myId) ||
                            state.user?.role === 'ADMIN' ||
                            clubMatch?.canManage
                        );
                        if (!canManageEvent) return '';
                        return `
                          <button type="button" data-edit-event="${escapeHtml(ev.eventId)}" class="inline-flex items-center justify-center gap-1 font-semibold rounded-lg border border-line bg-surface-2 hover:bg-surface-1 text-slate-700 text-xs px-3 min-h-11 cursor-pointer">
                            <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                            <span>Edit</span>
                          </button>
                          <button type="button" data-delete-event="${escapeHtml(ev.eventId)}" class="inline-flex items-center justify-center gap-1 font-semibold rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs px-3 min-h-11 cursor-pointer">
                            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                            <span>Delete</span>
                          </button>
                        `;
                      })()}
                      <button type="button" data-toggle-event="${ev.eventId}" aria-pressed="${Boolean(ev.isGoing)}" ${state.busyIds.has(`event-${ev.eventId}`) ? 'disabled' : ''} class="inline-flex items-center justify-center gap-1.5 font-semibold rounded-lg border text-sm px-4 min-h-11 shrink-0 cursor-pointer disabled:opacity-60 ${
                        ev.isGoing
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-brand-700 text-inverse border-brand-700 hover:bg-brand-800'
                      }">
                        ${ev.isGoing ? '<i data-lucide="check" class="w-4 h-4"></i>' : ''}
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
    `;
  }


  Object.assign(D, { renderCalendarSection });
})();
