/**
 * @file maintenanceLiveDb.js
 * @description Canlı SQLite Veritabanı İzleyici ve Silme Onay İstemci Modülü
 *
 * 1. Silme (DELETE) formları için kullanıcı onayı ister.
 * 2. Bakım Kayıtları sayfasındaki "Veritabanını Anlık Sorgula" butonuyla
 *    sayfa yenilenmeden `/api/maintenance/user-logs` üzerinden canlı SQLite
 *    tablosunu okur ve tabloyu günceller.
 */

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatCost(value) {
  return `₺${Number(value || 0).toLocaleString('tr-TR')}`;
}

export function initMaintenanceLiveDb() {
  // 1. Tüm Silme (DELETE) formlarında güvenli onay diyaloğu
  document.addEventListener('submit', event => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const confirmMessage = form.getAttribute('data-delete-confirm');
    if (confirmMessage && !window.confirm(confirmMessage)) {
      event.preventDefault();
    }
  });

  // 2. Canlı Veritabanı İzleyici Paneli
  const panel = document.querySelector('[data-live-db-panel]');
  if (!panel) return;

  const refreshBtn = panel.querySelector('[data-refresh-live-db]');
  const tbody = panel.querySelector('[data-live-db-tbody]');
  const countEl = panel.querySelector('[data-live-db-count]');
  const costEl = panel.querySelector('[data-live-db-cost]');
  const checkedEl = panel.querySelector('[data-live-db-checked]');
  const statusEl = panel.querySelector('[data-live-db-status]');

  if (!refreshBtn || !tbody) return;

  async function refreshLiveDb() {
    const originalLabel = refreshBtn.textContent;
    refreshBtn.disabled = true;
    refreshBtn.textContent = 'SQLite sorgulanıyor…';

    try {
      const response = await fetch(`/api/maintenance/user-logs?_t=${Date.now()}`, {
        headers: { Accept: 'application/json' },
        cache: 'no-store'
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const payload = await response.json();
      const logs = Array.isArray(payload.logs) ? payload.logs : [];
      const dbInfo = payload.dbInfo || {};

      if (countEl) countEl.textContent = `${logs.length} satır`;
      if (costEl) costEl.textContent = formatCost(dbInfo.totalCost);
      if (checkedEl && dbInfo.checkedAt) checkedEl.textContent = dbInfo.checkedAt;

      if (logs.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align: center; color: var(--color-muted);">Tabloda şu an kayıt yok (0 satır).</td></tr>';
      } else {
        tbody.innerHTML = logs.map(row => {
          const safeId = escapeHtml(row.id);
          const safeVehicle = escapeHtml(row.vehicle);
          const confirmAttr = escapeHtml(
            `Bu kaydı (#${row.id} - ${row.vehicle}) canlı veritabanından kalıcı olarak silmek istediğinize emin misiniz?`
          );
          return `
            <tr class="live-db-flash">
              <td><strong>#${safeId}</strong></td>
              <td>${escapeHtml(row.date)}</td>
              <td><strong>${safeVehicle}</strong></td>
              <td>${escapeHtml(row.operation)}<small>${escapeHtml(row.part)}</small></td>
              <td>${escapeHtml(row.service)}</td>
              <td class="maintenance-table__cost"><strong>${formatCost(row.cost)}</strong></td>
              <td><small style="margin: 0;">${escapeHtml(row.updatedAt || '-')}</small></td>
              <td style="text-align: right; white-space: nowrap;">
                <div class="table-crud-actions">
                  <a class="button button--secondary button--xs" href="/Maintenance/Edit/${safeId}">Güncelle</a>
                  <form action="/Maintenance/Delete/${safeId}" method="POST" class="user-log-delete-form" data-delete-confirm="${confirmAttr}">
                    <button type="submit" class="button button--danger button--xs">Sil</button>
                  </form>
                </div>
              </td>
            </tr>
          `;
        }).join('');
      }

      if (statusEl) {
        statusEl.textContent = `✓ Canlı SQLite veritabanı (${dbInfo.relativePath || 'database/pitstop.sqlite'} · ${dbInfo.tableName || 'user_maintenance_logs'}) başarıyla sorgulandı — ${logs.length} güncel satır getirildi (${dbInfo.checkedAt || ''}).`;
      }
    } catch (error) {
      if (statusEl) {
        statusEl.textContent = `⚠ Canlı veritabanı sorgusu başarısız oldu: ${error.message}`;
      }
    } finally {
      refreshBtn.disabled = false;
      refreshBtn.textContent = originalLabel;
    }
  }

  refreshBtn.addEventListener('click', refreshLiveDb);
}
