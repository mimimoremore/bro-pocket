(() => {
  "use strict";
  const button = document.getElementById("refresh-page");
  const status = document.getElementById("refresh-status");
  const notice = document.getElementById("refresh-notice");
  const confirmation = document.getElementById("refresh-confirm");
  const reloadButton = document.getElementById("refresh-reload");
  const cancelButton = document.getElementById("refresh-cancel");
  let awaitingBackup = false;
  const version = document.querySelector('meta[name="pocket-build"]').content;
  let busy = false, checking = false, lastCheck = -Infinity, available = false;
  async function check() {
    if (window.Module?.storageConflict || document.hidden || checking || Date.now() - lastCheck < 30000) return;
    lastCheck = Date.now();
    checking = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const url = new URL("./version.json", document.baseURI);
      url.searchParams.set("check", Date.now());
      const response = await fetch(url, {cache: "no-store", signal: controller.signal});
      if (!response.ok) throw new Error("Version unavailable");
      const data = await response.json();
      if (window.Module?.storageConflict) return;
      if (typeof data.version !== "string" || !/^[a-f0-9]{16}$/.test(data.version))
        throw new Error("Invalid version");
      if (data.version !== version) {
        available = true;
        if (notice) notice.textContent = " · 有新版本";
        if (!awaitingBackup && !busy) status.textContent = "有新版本！完成遊戲及開完禮物後，按備份並更新。";
      } else if (!available && !busy && !awaitingBackup) {
        status.textContent = "已是最新版本 · 自動檢查更新，唔會中途自動刷新。";
      }
    } catch (_) {
      if (!window.Module?.storageConflict && !available && !busy && !awaitingBackup) status.textContent = "暫時無法檢查更新；遊戲可以繼續，稍後會再檢查。";
    } finally {
      clearTimeout(timer);
      checking = false;
    }
  }
  button.addEventListener("click", () => {
    if (busy) return;
    awaitingBackup = false;
    confirmation.hidden = true;
    const game = window.Module;
    if (window.pocketBackupBusy?.() || game?.restoringSave || !game?._refreshReady?.()) {
      status.textContent = "請先完成設定／目前遊戲、動畫及開完禮物，再重新整理。";
      return;
    }
    busy = true;
    button.disabled = true;
    try {
      if (!window.confirm("先下載 JSON 存檔備份（Backup），並關閉其他遊戲分頁／主畫面 App。\n下載後仍需確認檔案已儲存，先會重新整理。確定下載？")) {
        status.textContent = "已取消重新整理。你可以先下載存檔備份，再按 Refresh 更新。";
        busy = false;
        button.disabled = false;
        return;
      }
      // A native dialog may remain open while runtime/restore state changes.
      // Recheck after confirmation; cancellation never checkpoints or navigates.
      if (game.restoringSave || !game._refreshReady?.()) {
        status.textContent = "請先完成設定／目前遊戲、動畫及開完禮物，再重新整理。";
        busy = false;
        button.disabled = false;
        return;
      }
      if (!Number.isSafeInteger(game.storageErrorCount) || game.storageErrorCount !== 0)
        throw new Error("Storage unavailable");
      if (game.storageConflict || game.storageCanWrite?.() === false) throw new Error("Save changed");
      if (typeof window.pocketDownloadBackup !== "function" || window.pocketDownloadBackup() !== true)
        throw new Error("Backup unavailable");
      if (!Number.isSafeInteger(game.storageErrorCount) || game.storageErrorCount !== 0)
        throw new Error("Save failed");
      awaitingBackup = true;
      confirmation.hidden = false;
      status.textContent = "已請求下載 JSON，未重新整理。網頁無法確認下載完成；請確認檔案已儲存，再按「已備份，重新整理」。備份只包含下載當刻進度；若繼續遊玩，請重新下載備份。";
      busy = false;
      button.disabled = false;
    } catch (_) {
      if (game.storageConflict) return;
      awaitingBackup = false;
      confirmation.hidden = true;
      status.textContent = "未能確認備份成功，已取消更新。請檢查儲存空間及下載權限，再重試。";
      busy = false;
      button.disabled = false;
    }
  });
  cancelButton.addEventListener("click", () => {
    awaitingBackup = false;
    confirmation.hidden = true;
    status.textContent = "已取消更新，未重新整理；已下載的備份可以保留。";
  });
  reloadButton.addEventListener("click", () => {
    if (busy || !awaitingBackup) return;
    const game = window.Module;
    if (window.pocketBackupBusy?.() || game?.restoringSave || !game?._refreshReady?.()) {
      status.textContent = "請先完成設定／目前遊戲、動畫及開完禮物；如有新進度，請重新下載備份。";
      return;
    }
    busy = true;
    try {
      if (!Number.isSafeInteger(game.storageErrorCount) || game.storageErrorCount !== 0) throw new Error("Storage unavailable");
      if (game.storageConflict || game.storageCanWrite?.() === false) throw new Error("Save changed");
      game._checkpoint();
      if (!Number.isSafeInteger(game.storageErrorCount) || game.storageErrorCount !== 0) throw new Error("Save failed");
      status.textContent = "已儲存，正在重新整理…";
      const url = new URL(window.location.href);
      url.searchParams.set("refresh", Date.now());
      window.location.replace(url.href);
    } catch (_) {
      if (game.storageConflict) return;
      status.textContent = "未能確認存檔成功，已取消重新整理。請先下載備份並檢查儲存空間。";
      busy = false;
      button.disabled = false;
    }
  });
  window.addEventListener("pocket-storage-conflict", () => {
    awaitingBackup = false;
    confirmation.hidden = true;
    button.disabled = true;
    status.textContent = "存檔已變更。請到「存檔 / 備份」下載現有存檔，再重新開啟遊戲。";
  });
  window.addEventListener("pocket-ready", () => { button.disabled = !!window.Module?.storageConflict; check(); });
  window.addEventListener("focus", check);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
  setInterval(check, 5 * 60 * 1000);
})();
