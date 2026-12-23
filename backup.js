(() => {
  "use strict";

  const PREFIX = "watchio:nvs:";
  const MAX_BYTES = 1024 * 1024;
  const FORMAT = "watchio-save";
  const VERSION = 1;
  const exportButton = document.getElementById("export-save");
  const importButton = document.getElementById("import-save");
  const fileInput = document.getElementById("save-file");
  const status = document.getElementById("backup-status");
  if (!exportButton || !importButton || !fileInput || !status) return;

  let ready = false;
  let busy = false;
  const encoder = new TextEncoder();
  const numberBytes = { c: 1, C: 1, s: 2, S: 2, i: 4, I: 4, l: 8, L: 8, f: 4, d: 8 };

  function updateButtons() {
    exportButton.disabled = !ready || busy || !!window.Module?.restoringSave;
    importButton.disabled = exportButton.disabled || !!window.Module?.storageConflict;
  }

  function say(message) {
    status.textContent = message;
  }

  function storageFailure(message) {
    say(`${message} 請檢查網站儲存權限及可用空間。若使用無痕模式，關閉視窗後存檔可能會消失。`);
  }

  function isRecord(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function validateData(data) {
    if (!isRecord(data)) throw new Error("存檔資料格式不正確。");
    for (const [key, value] of Object.entries(data)) {
      if (!key.startsWith(PREFIX)) throw new Error("存檔包含非遊戲資料。");
      // Preferences uses namespace:key, or partition:namespace:key.
      const parts = key.slice(PREFIX.length).split(":");
      if (
        (parts.length !== 2 && parts.length !== 3) ||
        parts.some((part) => !part || /[\x00-\x1f\x7f]/.test(part)) ||
        parts.slice(-2).some((part) => encoder.encode(part).length > 15)
      ) throw new Error("存檔資料名稱不正確。");
      if (typeof value !== "string" || !/^[cCsSiIlLfdbt](?:[0-9a-f]{2})*$/.test(value)) {
        throw new Error("存檔資料編碼不正確。");
      }
      const width = numberBytes[value[0]];
      if (width !== undefined && value.length !== 1 + width * 2) {
        throw new Error("存檔數值長度不正確。");
      }
    }
    return data;
  }

  function snapshot(storage) {
    const data = Object.create(null);
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key !== null && key.startsWith(PREFIX)) {
        const value = storage.getItem(key);
        if (value === null) throw new Error("儲存資料已變更，請重試。");
        data[key] = value;
      }
    }
    return data;
  }

  function replaceNamespace(storage, data) {
    const keys = Object.keys(snapshot(storage));
    keys.forEach((key) => storage.removeItem(key));
    Object.entries(data).forEach(([key, value]) => storage.setItem(key, value));
    const actual = snapshot(storage);
    if (Object.keys(actual).length !== Object.keys(data).length ||
        Object.entries(data).some(([key, value]) => actual[key] !== value)) {
      throw new Error("未能完整寫入存檔。");
    }
  }

  window.addEventListener("pocket-ready", () => {
    ready = typeof window.Module?._checkpoint === "function";
    updateButtons();
  });
  window.addEventListener("pocket-storage-conflict", () => {
    updateButtons();
    say("存檔已變更，只可下載瀏覽器現有存檔，唔會寫入此頁進度。");
  });
  updateButtons();

  function downloadBackup() {
    if (!ready || busy || window.Module.restoringSave) throw new Error("備份未準備好。");
    busy = true;
    updateButtons();
    let url;
    let link;
    try {
      // The shell increments this counter even when Preferences catches an error.
      const errorsBefore = window.Module.storageErrorCount;
      if (!Number.isSafeInteger(errorsBefore)) throw new Error("儲存狀態未能確認。");
      if (!window.Module.storageConflict) window.Module._checkpoint();
      if (window.Module.storageErrorCount !== errorsBefore) {
        throw new Error("最新進度未能儲存，未有匯出。");
      }
      const data = validateData(snapshot(window.localStorage));
      const text = JSON.stringify({ format: FORMAT, version: VERSION, data }, null, 2);
      const blob = new Blob([text], { type: "application/json" });
      if (blob.size > MAX_BYTES) throw new Error("存檔超過 1 MB，未有匯出。");
      url = URL.createObjectURL(blob);
      link = document.createElement("a");
      link.href = url;
      link.download = `watchio-save-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
      link.hidden = true;
      document.body.append(link);
      link.click();
      say(window.Module.storageConflict
        ? "已請求下載瀏覽器現有存檔，未寫入此頁進度。請確認備份後關閉其他分頁，再用瀏覽器重新載入。"
        : "已請求下載 JSON 存檔；請確認檔案已儲存，並妥善保管。");
      return true;
    } catch (error) {
      storageFailure(`未能匯出存檔。${error instanceof Error ? error.message : ""}`);
      throw error;
    } finally {
      link?.remove();
      // Give the browser time to start consuming the download URL.
      if (url) setTimeout(() => URL.revokeObjectURL(url), 60000);
      busy = false;
      updateButtons();
    }
  }
  window.pocketDownloadBackup = downloadBackup;
  window.pocketBackupBusy = () => busy;
  exportButton.addEventListener("click", () => {
    try { downloadBackup(); } catch (_) { /* The exporter reports the error. */ }
  });

  importButton.addEventListener("click", () => {
    if (!ready || busy || window.Module.restoringSave || window.Module.storageConflict) return;
    fileInput.value = "";
    fileInput.click();
  });

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file || !ready || busy || window.Module.restoringSave || window.Module.storageConflict) return;
    busy = true;
    updateButtons();
    let data;
    try {
      if (file.size > MAX_BYTES) throw new Error("檔案不可超過 1 MB。");
      const text = await file.text();
      if (window.Module.storageConflict) throw new Error("存檔已變更，請先重新載入。");
      if (encoder.encode(text).length > MAX_BYTES) throw new Error("檔案不可超過 1 MB。");
      const save = JSON.parse(text);
      if (!isRecord(save) || save.format !== FORMAT || save.version !== VERSION) {
        throw new Error("不支援此存檔格式或版本。");
      }
      data = validateData(save.data);
    } catch (error) {
      say(`未有匯入：${error instanceof SyntaxError ? "檔案不是有效的 JSON。" : error.message}`);
      busy = false;
      fileInput.value = "";
      updateButtons();
      return;
    }

    if (!window.confirm("匯入會取代此瀏覽器的全部 Watch IO 遊戲存檔，並重新載入遊戲。建議先匯出備份，並關閉其他遊戲分頁。確定繼續？")) {
      say("已取消匯入，現有存檔未有改動。");
      busy = false;
      fileInput.value = "";
      updateButtons();
      return;
    }

    let storage;
    let previous;
    let replacing = false;
    try {
      // Another tab may write while the native confirmation dialog is open,
      // before its storage event can be delivered here.
      if (window.Module.storageConflict || window.Module.storageCanWrite?.() === false) {
        say("存檔已變更，未有匯入。請先備份，關閉其他分頁，再用瀏覽器重新載入。");
        busy = false;
        fileInput.value = "";
        updateButtons();
        return;
      }
      storage = window.localStorage;
      previous = snapshot(storage);
      // Runtime frames and pagehide checkpoints must honor this until reload.
      window.Module.restoringSave = true;
      replacing = true;
      replaceNamespace(storage, data);
    } catch (error) {
      if (replacing) {
        try {
          replaceNamespace(storage, previous);
          window.Module.restoringSave = false;
          storageFailure("匯入失敗，已還原原有存檔。");
        } catch {
          // Never let the old in-memory game overwrite a partially restored save.
          storageFailure("匯入失敗，而且未能完整還原。遊戲儲存已暫停；請勿關閉或重新載入，先恢復儲存權限或空間。");
        }
      } else {
        storageFailure("未能讀取現有存檔；未有匯入或改動資料。");
      }
      busy = false;
      fileInput.value = "";
      updateButtons();
      return;
    }

    say("存檔已匯入，正在重新載入遊戲。如未自動載入，請手動重新整理。");
    fileInput.value = "";
    // Keep both the guard and disabled controls until the new runtime is loaded.
    try {
      window.location.reload();
    } catch {
      say("存檔已匯入；請手動重新整理以載入。舊遊戲的儲存已暫停。");
    }
  });
})();
