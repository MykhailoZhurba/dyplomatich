/** Вихід у меню: активну локальну чи соло-партію покидаємо лише після підтвердження. */
export function leaveWithConfirm(active: boolean, confirm: () => boolean, leave: () => void): void {
  if (active && !confirm()) return
  leave()
}
