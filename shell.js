(() => {
  "use strict";
  const canvas = document.getElementById("screen");
  const boot = document.getElementById("boot-screen");
  const bootMessage = document.getElementById("boot-message");
  const handheld = document.getElementById("handheld");
  const shakeButton = document.getElementById("shake");
  const lockButton = document.getElementById("lock");
  const lockScreen = document.getElementById("lock-screen");
  let locked = true;
  let waking = false;
  let wakeTimer = null;
  const buttons = [...document.querySelectorAll("[data-button]")];
  let ready = false;
  let activePointer = null;
  let lastPoint = { x: 120, y: 140 };
  let shakeTimer = null;
  const shakeSources = new Set();

  function fail(message) {
    releaseTouch();
    ready = false;
    stopAllShaking();
    buttons.forEach((button) => {
      button.disabled = true;
    });
    shakeButton.disabled = true;
    lockButton.disabled = true;
    lockScreen.disabled = true;
    window.clearTimeout(wakeTimer);
    document.getElementById("power-led").classList.remove("on");
    boot.classList.remove("ready");
    boot.classList.add("error");
    bootMessage.textContent = message;
  }

  window.pocketLoadError = () => fail("遊戲未能載入，請重新整理再試。");
  window.Module = {
    canvas,
    storageErrorCount: 0,
    storageConflict: false,
    storageConflictNotice() {
      this.storageConflict = true;
      this.showStorageWarning("存檔已變更，此頁新進度唔會儲存。請停止遊玩，到「存檔 / 備份」下載現有存檔，關閉其他遊戲視窗，再重新開啟。");
      window.dispatchEvent(new Event("pocket-storage-conflict"));
    },
    sleepChanged(sleeping) {
      if (sleeping) showLock();
    },
    storageError() {
      this.storageErrorCount++;
      if (this.storageConflict) return;
      this.showStorageWarning("瀏覽器未能讀寫遊戲存檔，進度可能無法保留。請允許網站儲存資料並確認儲存空間充足；暫時唔好關閉遊戲。");
    },
    showStorageWarning(message) {
      let warning = document.getElementById("storage-warning");
      if (!warning) {
        warning = document.createElement("p");
        warning.id = "storage-warning";
        warning.setAttribute("role", "alert");
        warning.style.cssText = "padding:12px;margin:12px;border:2px solid #a26042;background:#fff1d6;color:#492d20;text-align:center";
        document.querySelector("main").before(warning);
      }
      warning.textContent = message;
    },
    locateFile: (path) => {
      const url = new URL(path, document.baseURI);
      // Cached legacy HTML can still fetch the new, unversioned shell.
      const build = document.querySelector('meta[name="pocket-build"]')?.content;
      if (build) url.searchParams.set("v", build);
      return url.href;
    },
    print: (...args) => console.log(...args),
    printErr: (...args) => console.warn(...args),
    onAbort: () => fail("遊戲暫時未能啟動，請重新整理再試。"),
    onRuntimeInitialized() {
      ready = true;
      boot.classList.add("ready");
      document.getElementById("power-led").classList.add("on");
      buttons.forEach((button) => {
        button.disabled = false;
      });
      shakeButton.disabled = false;
      lockButton.disabled = false;
      lockScreen.disabled = false;
      showLock();
      window.dispatchEvent(new Event("pocket-ready"));
    },
  };

  // A queued event may already be obsolete. Check the actual snapshot;
  // Preferences also checks synchronously before each write.
  let verifyTimer;
  window.addEventListener("storage", (event) => {
    if (Module.storageConflict || Module.restoringSave || event.storageArea !== window.localStorage) return;
    if (event.key !== null && event.key !== "watchio:device-id" && !event.key.startsWith("watchio:nvs:")) return;
    clearTimeout(verifyTimer);
    verifyTimer = setTimeout(() => {
      try { Module.storageCanWrite?.(); } catch (_) { Module.storageError(); }
    }, 100);
  });

  function showLock() {
    releaseInputs();
    window.clearTimeout(wakeTimer);
    waking = false;
    locked = true;
    lockScreen.hidden = false;
    lockScreen.classList.remove("waking");
    canvas.inert = true;
    document.getElementById("power-led").classList.remove("on");
    updateClock();
  }
  function updateClock() {
    document.getElementById("lock-time").textContent = new Date().toLocaleTimeString("zh-HK", {hour: "2-digit", minute: "2-digit", hour12: false});
  }
  updateClock();
  window.setInterval(updateClock, 10000);
  function wake() {
    if (!ready || !locked || waking) return;
    waking = true;
    Module._wakeScreen?.();
    lockScreen.classList.add("waking");
    document.getElementById("power-led").classList.add("on");
    const delay = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 650;
    wakeTimer = window.setTimeout(() => {
      locked = false;
      waking = false;
      lockScreen.hidden = true;
      canvas.inert = false;
      canvas.focus({preventScroll: true});
    }, delay);
  }
  lockScreen.addEventListener("click", wake);
  lockButton.addEventListener("click", () => {
    if (!ready) return;
    if (locked) return wake();
    releaseInputs();
    if (Module._lockScreen?.()) {
      showLock();
      lockScreen.focus({preventScroll: true});
    } else {
      lockButton.title = "完成目前遊戲／設定後先可以鎖屏";
    }
  });

  function point(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(
        0,
        Math.min(
          239,
          Math.floor(((event.clientX - rect.left) * 240) / rect.width),
        ),
      ),
      y: Math.max(
        0,
        Math.min(
          279,
          Math.floor(((event.clientY - rect.top) * 280) / rect.height),
        ),
      ),
    };
  }
  function sendTouch(pressed) {
    if (ready && typeof Module._touch === "function")
      Module._touch(lastPoint.x, lastPoint.y, pressed ? 1 : 0);
  }
  function releaseTouch() {
    if (activePointer === null) return;
    sendTouch(false);
    const pointer = activePointer;
    activePointer = null;
    if (canvas.hasPointerCapture(pointer))
      canvas.releasePointerCapture(pointer);
  }
  canvas.addEventListener("pointerdown", (event) => {
    if (
      !ready ||
      locked ||
      activePointer !== null ||
      (event.pointerType === "mouse" && event.button !== 0)
    )
      return;
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    activePointer = event.pointerId;
    lastPoint = point(event);
    canvas.setPointerCapture(event.pointerId);
    sendTouch(true);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (event.pointerId !== activePointer) return;
    event.preventDefault();
    lastPoint = point(event);
    sendTouch(true);
  });
  ["pointerup", "pointercancel", "lostpointercapture"].forEach((type) => {
    canvas.addEventListener(type, (event) => {
      if (event.pointerId === activePointer) releaseTouch();
    });
  });
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    fail("畫面連線中斷，請重新整理再試。");
  });

  function action(id) {
    if (locked) return wake();
    if (ready && typeof Module._button === "function") Module._button(id);
  }
  buttons.forEach((button) =>
    button.addEventListener("click", () =>
      action(Number(button.dataset.button)),
    ),
  );

  function pulseShake() {
    if (ready && !locked && typeof Module._motion === "function") Module._motion(2.8);
  }
  function startShaking(source) {
    if (!ready || locked || shakeSources.has(source)) return;
    shakeSources.add(source);
    if (shakeTimer !== null) return;
    pulseShake();
    shakeTimer = window.setInterval(pulseShake, 100);
    handheld.classList.add("shaking");
    shakeButton.classList.add("pressed");
  }
  function stopShaking(source) {
    shakeSources.delete(source);
    if (shakeSources.size) return;
    window.clearInterval(shakeTimer);
    shakeTimer = null;
    handheld.classList.remove("shaking");
    shakeButton.classList.remove("pressed");
  }
  function stopAllShaking() {
    shakeSources.clear();
    stopShaking("all");
  }
  shakeButton.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    shakeButton.setPointerCapture(event.pointerId);
    startShaking(`pointer-${event.pointerId}`);
  });
  ["pointerup", "pointercancel", "lostpointercapture"].forEach((type) => {
    shakeButton.addEventListener(type, (event) =>
      stopShaking(`pointer-${event.pointerId}`),
    );
  });
  // Keyboard- and assistive-technology-generated button activation.
  shakeButton.addEventListener("click", (event) => {
    if (event.detail === 0) pulseShake();
  });

  const keyMap = {
    ArrowUp: 3,
    ArrowDown: 4,
    ArrowLeft: 5,
    ArrowRight: 6,
    Enter: 2,
    KeyA: 2,
    KeyX: 2,
    Escape: 1,
    KeyB: 1,
    KeyZ: 1,
    KeyH: 0,
    KeyM: 7,
  };
  function isEditing(target) {
    return (
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
    );
  }
  document.addEventListener("keydown", (event) => {
    if (
      !ready ||
      isEditing(event.target) ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey
    )
      return;
    if (event.code === "Space" || event.code === "KeyS") {
      if (event.code === "Space" && event.target.closest("button, summary, a")) return;
      event.preventDefault();
      if (locked) return wake();
      startShaking(event.code);
      return;
    }
    const id = keyMap[event.code];
    if (id === undefined) return;
    // Retain native Enter activation for focused UI buttons and help disclosure.
    if (event.code === "Enter" && event.target.closest("button, summary, a"))
      return;
    event.preventDefault();
    if (event.repeat && !event.code.startsWith("Arrow")) return;
    action(id);
    buttons
      .find((button) => Number(button.dataset.button) === id)
      ?.classList.add("pressed");
  });
  document.addEventListener("keyup", (event) => {
    stopShaking(event.code);
    const id = keyMap[event.code];
    buttons
      .find((button) => Number(button.dataset.button) === id)
      ?.classList.remove("pressed");
  });
  function releaseInputs() {
    releaseTouch();
    stopAllShaking();
    buttons.forEach((button) => button.classList.remove("pressed"));
  }
  window.addEventListener("blur", releaseInputs);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) releaseInputs();
  });
})();
