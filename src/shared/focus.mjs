// Focus / Do Not Disturb: timer and reminder system toasts should not break Focus.
// Visual in-app speech is fine; we never steal keyboard focus unless the user opened a panel.

export function shouldSendSystemNotification({ focusActive = false, kind = 'timer' } = {}) {
  if (focusActive && (kind === 'timer' || kind === 'reminder')) return false;
  return true;
}

// Timer/reminder banners are always silent so a chime cannot punch through Focus.
export function notificationShouldBeSilent(kind = 'timer') {
  return kind === 'timer' || kind === 'reminder';
}
