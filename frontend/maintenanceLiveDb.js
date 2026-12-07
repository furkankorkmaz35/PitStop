/**
 * @file maintenanceLiveDb.js
 * @description Bakım kayıtları silme işlemi için kullanıcı onay diyaloğu.
 */

export function initMaintenanceLiveDb() {
  document.addEventListener('submit', event => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const confirmMessage = form.getAttribute('data-delete-confirm');
    if (confirmMessage && !window.confirm(confirmMessage)) {
      event.preventDefault();
    }
  });
}
