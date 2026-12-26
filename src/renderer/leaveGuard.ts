/** Вихід у меню: активну локальну чи соло-партію й незбережену карту покидаємо лише після підтвердження. */
export function leaveWithConfirm(active: boolean, confirm: () => boolean, leave: () => void): void {
  if (active && !confirm()) return
  leave()
}
