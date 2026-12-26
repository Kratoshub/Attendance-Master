(() => {
  "use strict";

  const STORAGE_KEY = "attendance_master_records_v1";
  const THEME_STORAGE_KEY = "attendance_master_theme_v1";
  const EXPIRY_MS = 24 * 60 * 60 * 1000; // 24 hours
  const MAX_CLASS_STRENGTH = 500;

  const state = {
    view: "start", // "start" | "mark" | "summary" | "saved"
    summaryMode: "present", // "present" | "absent" | "report"
    storageAvailable: true,
    storageIssueMessage: "",
    records: [],
    current: null, // { id, className, strength, present: Set<number>, createdAt, updatedAt, expiresAt, saved }
    lastSavedSignature: "", // tracks dirty state relative to last saved or started snapshot
    pendingConfirmAction: null,
    toastTimer: null,
    copyFeedbackTimer: null,
  };

  // DOM references
  const els = {
    brandHomeBtn: document.getElementById("brand-home-btn"),
    themeToggleBtn: document.getElementById("theme-toggle-btn"),
    themeToggleLabel: document.getElementById("theme-toggle-label"),
    navSavedBtn: document.getElementById("nav-saved-btn"),
    savedCountBadge: document.getElementById("saved-count-badge"),

    storageWarning: document.getElementById("storage-warning"),
    storageWarningTitle: document.getElementById("storage-warning-title"),
    storageWarningMessage: document.getElementById("storage-warning-message"),

    mainContent: document.getElementById("main-content"),
    viewStart: document.getElementById("view-start"),
    viewMark: document.getElementById("view-mark"),
    viewSummary: document.getElementById("view-summary"),
    viewSaved: document.getElementById("view-saved"),

    startForm: document.getElementById("start-form"),
    classNameInput: document.getElementById("class-name"),
    classStrengthInput: document.getElementById("class-strength"),
    classNameError: document.getElementById("class-name-error"),
    classStrengthError: document.getElementById("class-strength-error"),

    markHeading: document.getElementById("mark-heading"),
    markMeta: document.getElementById("mark-meta"),
    presentCount: document.getElementById("present-count"),
    totalStrength: document.getElementById("total-strength"),
    markAbsentCount: document.getElementById("mark-absent-count"),
    markProgressFill: document.getElementById("mark-progress-fill"),
    selectAllBtn: document.getElementById("select-all-btn"),
    clearAllBtn: document.getElementById("clear-all-btn"),
    markCancelBtn: document.getElementById("mark-cancel-btn"),
    studentGrid: document.getElementById("student-grid"),
    doneBtn: document.getElementById("done-btn"),

    summaryHeading: document.getElementById("summary-heading"),
    summaryTimestamp: document.getElementById("summary-timestamp"),
    summaryPresentCount: document.getElementById("summary-present-count"),
    summaryTotalStrength: document.getElementById("summary-total-strength"),
    copyBtn: document.getElementById("copy-btn"),
    exportCsvBtn: document.getElementById("export-csv-btn"),
    modeTabs: document.querySelectorAll("[data-summary-mode]"),
    copyIcon: document.getElementById("copy-icon"),
    copyBtnLabel: document.getElementById("copy-btn-label"),
    copyFeedback: document.getElementById("copy-feedback"),
    summaryNumbersOutput: document.getElementById("summary-numbers-output"),
    zeroPresentMessage: document.getElementById("zero-present-message"),
    summaryExpiryMeta: document.getElementById("summary-expiry-meta"),
    editCurrentBtn: document.getElementById("edit-current-btn"),
    newAttendanceBtn: document.getElementById("new-attendance-btn"),
    summaryViewSavedBtn: document.getElementById("summary-view-saved-btn"),

    savedNewBtn: document.getElementById("saved-new-btn"),
    savedList: document.getElementById("saved-list"),
    savedEmpty: document.getElementById("saved-empty"),
    savedEmptyStartBtn: document.getElementById("saved-empty-start-btn"),

    confirmDialog: document.getElementById("confirm-dialog"),
    confirmTitle: document.getElementById("confirm-title"),
    confirmMessage: document.getElementById("confirm-message"),
    confirmCancelBtn: document.getElementById("confirm-cancel-btn"),
    confirmAcceptBtn: document.getElementById("confirm-accept-btn"),

    toast: document.getElementById("toast"),
  };

  // ---------- Utility helpers ----------

  function generateId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return `rec-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function getSortedPresent(presentSet) {
    return Array.from(presentSet).sort((a, b) => a - b);
  }

  // ---------- Theme helpers ----------

  function getPreferredTheme() {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === "light" || saved === "dark") return saved;
    } catch {
      // Ignore storage access errors
    }
    return window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }

  function applyTheme(theme) {
    const isDark = theme === "dark";
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
    if (els.themeToggleBtn) {
      const nextLabel = isDark ? "Switch to light mode" : "Switch to dark mode";
      els.themeToggleBtn.setAttribute("aria-label", nextLabel);
      els.themeToggleBtn.setAttribute("title", nextLabel);
    }
    if (els.themeToggleLabel) {
      els.themeToggleLabel.textContent = isDark ? "Light" : "Dark";
    }
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    const next = current === "dark" ? "light" : "dark";
    applyTheme(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Keep theme change for this session even if storage is unavailable
    }
  }

  function getSelectionSignature(session) {
    if (!session) return "";
    return `${session.className}|${session.strength}|${getSortedPresent(session.present).join(",")}`;
  }

  function hasUnsavedMarkingProgress() {
    if (state.view !== "mark" || !state.current) return false;
    return getSelectionSignature(state.current) !== state.lastSavedSignature;
  }

  function formatDateTime(timestamp) {
    try {
      return new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(timestamp));
    } catch {
      return new Date(timestamp).toLocaleString();
    }
  }

  function formatTimeRemaining(expiresAt) {
    const remainingMs = expiresAt - Date.now();
    if (remainingMs <= 0) return "Expired";
    const totalMinutes = Math.ceil(remainingMs / 60000);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (hours > 0 && minutes > 0) return `Expires in ${hours}h ${minutes}m`;
    if (hours > 0) return `Expires in ${hours}h`;
    return `Expires in ${minutes}m`;
  }

  function showToast(message) {
    if (!els.toast) return;
    clearTimeout(state.toastTimer);
    els.toast.textContent = message;
    els.toast.hidden = false;
    state.toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 2800);
  }

  function setStorageWarning(title, message) {
    if (!title && !message) {
      els.storageWarning.hidden = true;
      return;
    }
    els.storageWarningTitle.textContent = title;
    els.storageWarningMessage.textContent = message;
    els.storageWarning.hidden = false;
  }

  // ---------- Storage helpers ----------

  function detectStorageAvailability() {
    try {
      const testKey = "__attendance_master_test__";
      window.localStorage.setItem(testKey, "1");
      window.localStorage.removeItem(testKey);
      state.storageAvailable = true;
      state.storageIssueMessage = "";
      return true;
    } catch {
      state.storageAvailable = false;
      state.storageIssueMessage =
        "Your browser blocked or disabled local storage. You can still mark and copy attendance right now, but records will not be saved after closing or reloading this page.";
      setStorageWarning("Browser storage unavailable", state.storageIssueMessage);
      return false;
    }
  }

  function isValidStoredRecord(item) {
    if (!item || typeof item !== "object") return false;
    if (typeof item.id !== "string" || item.id.trim() === "") return false;
    if (typeof item.className !== "string" || item.className.trim() === "") return false;
    if (!Number.isInteger(item.strength) || item.strength < 1 || item.strength > MAX_CLASS_STRENGTH) {
      return false;
    }
    if (!Array.isArray(item.present)) return false;
    if (typeof item.createdAt !== "number" || !Number.isFinite(item.createdAt)) return false;
    if (typeof item.expiresAt !== "number" || !Number.isFinite(item.expiresAt)) return false;
    return true;
  }

  function sanitizeRecord(item) {
    const cleanPresent = Array.from(
      new Set(
        item.present.filter(
          (n) => Number.isInteger(n) && n >= 1 && n <= item.strength
        )
      )
    ).sort((a, b) => a - b);

    return {
      id: item.id,
      className: item.className.trim().slice(0, 80),
      strength: item.strength,
      present: cleanPresent,
      createdAt: item.createdAt,
      updatedAt:
        typeof item.updatedAt === "number" && Number.isFinite(item.updatedAt)
          ? item.updatedAt
          : item.createdAt,
      expiresAt: item.expiresAt,
    };
  }

  function writeRecordsToStorage(records) {
    if (!state.storageAvailable) return false;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
      return true;
    } catch {
      state.storageAvailable = false;
      state.storageIssueMessage =
        "Browser storage is full or no longer writable. New changes are kept in memory for this session only.";
      setStorageWarning("Could not save to browser storage", state.storageIssueMessage);
      return false;
    }
  }

  function loadAndPruneRecords() {
    if (!state.storageAvailable) {
      updateSavedBadge();
      return state.records.filter((r) => r.expiresAt > Date.now());
    }

    let raw = null;
    try {
      raw = window.localStorage.getItem(STORAGE_KEY);
    } catch {
      state.storageAvailable = false;
      setStorageWarning(
        "Browser storage unavailable",
        "Could not read saved records from browser storage. You can continue using the app without saving."
      );
      updateSavedBadge();
      return [];
    }

    if (raw === null || raw === "") {
      state.records = [];
      updateSavedBadge();
      return [];
    }

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      setStorageWarning(
        "Saved data could not be read",
        "Stored attendance data appeared corrupted and was reset so you can keep using Attendance Master safely."
      );
      state.records = [];
      writeRecordsToStorage([]);
      updateSavedBadge();
      return [];
    }

    if (!Array.isArray(parsed)) {
      setStorageWarning(
        "Saved data format was invalid",
        "Previously stored attendance data had an unexpected format and was cleared."
      );
      state.records = [];
      writeRecordsToStorage([]);
      updateSavedBadge();
      return [];
    }

    const now = Date.now();
    const valid = [];
    let droppedCount = 0;

    for (const item of parsed) {
      if (isValidStoredRecord(item)) {
        const clean = sanitizeRecord(item);
        if (clean.expiresAt > now) {
          valid.push(clean);
        } else {
          droppedCount += 1;
        }
      } else {
        droppedCount += 1;
      }
    }

    valid.sort((a, b) => b.createdAt - a.createdAt);
    state.records = valid;

    if (droppedCount > 0) {
      writeRecordsToStorage(valid);
    }

    updateSavedBadge();
    return valid;
  }

  function saveCurrentRecord() {
    if (!state.current) return null;

    const now = Date.now();
    const existingIndex = state.records.findIndex((r) => r.id === state.current.id);
    const createdAt = existingIndex >= 0 ? state.records[existingIndex].createdAt : state.current.createdAt || now;
    const expiresAt = createdAt + EXPIRY_MS;

    const record = {
      id: state.current.id,
      className: state.current.className,
      strength: state.current.strength,
      present: getSortedPresent(state.current.present),
      createdAt,
      updatedAt: now,
      expiresAt,
    };

    state.current.createdAt = createdAt;
    state.current.updatedAt = now;
    state.current.expiresAt = expiresAt;
    state.current.saved = true;

    // Prune expired before saving
    state.records = state.records.filter((r) => r.expiresAt > now && r.id !== record.id);
    state.records.unshift(record);
    state.records.sort((a, b) => b.createdAt - a.createdAt);

    state.lastSavedSignature = getSelectionSignature(state.current);

    const wrote = writeRecordsToStorage(state.records);
    updateSavedBadge();
    return { record, wrote };
  }

  function deleteRecord(recordId) {
    state.records = state.records.filter((r) => r.id !== recordId);
    writeRecordsToStorage(state.records);
    if (state.current && state.current.id === recordId) {
      state.current.saved = false;
    }
    updateSavedBadge();
    renderSavedRecords();
    showToast("Record deleted");
  }

  function updateSavedBadge() {
    const activeCount = state.records.filter((r) => r.expiresAt > Date.now()).length;
    els.savedCountBadge.textContent = String(activeCount);
  }

  // ---------- View routing ----------

  function showView(viewName, focusHeading = true) {
    state.view = viewName;

    els.viewStart.hidden = viewName !== "start";
    els.viewMark.hidden = viewName !== "mark";
    els.viewSummary.hidden = viewName !== "summary";
    els.viewSaved.hidden = viewName !== "saved";

    if (viewName === "saved") {
      loadAndPruneRecords();
      renderSavedRecords();
    }

    if (focusHeading) {
      window.scrollTo({ top: 0, behavior: "auto" });
      const activeSection = document.getElementById(`view-${viewName}`);
      const heading = activeSection ? activeSection.querySelector("h1") : null;
      if (heading) {
        heading.setAttribute("tabindex", "-1");
        heading.focus({ preventScroll: true });
      }
    }
  }

  function requestNavigationWithGuard(proceed) {
    if (!hasUnsavedMarkingProgress()) {
      proceed();
      return;
    }
    openConfirmDialog(
      "Discard in-progress attendance?",
      "You have unsaved changes to this attendance session. Leaving now will discard your current selection.",
      "Discard changes",
      proceed
    );
  }

  function openConfirmDialog(title, message, confirmLabel, onConfirm) {
    els.confirmTitle.textContent = title;
    els.confirmMessage.textContent = message;
    els.confirmAcceptBtn.textContent = confirmLabel;
    state.pendingConfirmAction = onConfirm;

    if (typeof els.confirmDialog.showModal === "function") {
      els.confirmDialog.showModal();
    } else {
      const ok = window.confirm(`${title}\n\n${message}`);
      if (ok && typeof onConfirm === "function") {
        onConfirm();
      }
      state.pendingConfirmAction = null;
    }
  }

  function closeConfirmDialog() {
    state.pendingConfirmAction = null;
    if (els.confirmDialog.open) {
      els.confirmDialog.close();
    }
  }

  // ---------- Start form validation ----------

  function clearFieldError(inputEl, errorEl) {
    inputEl.removeAttribute("aria-invalid");
    errorEl.textContent = "";
    errorEl.hidden = true;
  }

  function setFieldError(inputEl, errorEl, message) {
    inputEl.setAttribute("aria-invalid", "true");
    errorEl.textContent = message;
    errorEl.hidden = false;
  }

  function validateStartInputs() {
    let isValid = true;
    const rawName = els.classNameInput.value;
    const trimmedName = rawName.trim();
    const rawStrength = els.classStrengthInput.value.trim();

    clearFieldError(els.classNameInput, els.classNameError);
    clearFieldError(els.classStrengthInput, els.classStrengthError);

    if (!trimmedName) {
      setFieldError(
        els.classNameInput,
        els.classNameError,
        "Please enter a class name before continuing."
      );
      isValid = false;
    }

    if (!rawStrength) {
      setFieldError(
        els.classStrengthInput,
        els.classStrengthError,
        "Please enter the class strength (a whole number from 1 to 500)."
      );
      isValid = false;
    } else if (!/^\d+$/.test(rawStrength)) {
      setFieldError(
        els.classStrengthInput,
        els.classStrengthError,
        "Class strength must be a positive whole number without decimals or symbols."
      );
      isValid = false;
    } else {
      const strengthNum = Number(rawStrength);
      if (!Number.isSafeInteger(strengthNum) || strengthNum < 1) {
        setFieldError(
          els.classStrengthInput,
          els.classStrengthError,
          "Class strength must be at least 1."
        );
        isValid = false;
      } else if (strengthNum > MAX_CLASS_STRENGTH) {
        setFieldError(
          els.classStrengthInput,
          els.classStrengthError,
          `Please enter a class strength of ${MAX_CLASS_STRENGTH} or fewer.`
        );
        isValid = false;
      }
    }

    if (!isValid) {
      const firstInvalid = els.startForm.querySelector('[aria-invalid="true"]');
      if (firstInvalid) firstInvalid.focus();
      return null;
    }

    return {
      className: trimmedName.slice(0, 80),
      strength: Number(rawStrength),
    };
  }

  function handleStartSubmit(event) {
    event.preventDefault();
    const validated = validateStartInputs();
    if (!validated) return;

    state.current = {
      id: generateId(),
      className: validated.className,
      strength: validated.strength,
      present: new Set(),
      createdAt: null,
      updatedAt: null,
      expiresAt: null,
      saved: false,
    };
    state.lastSavedSignature = getSelectionSignature(state.current);

    renderMarkingView();
    showView("mark");
  }

  // ---------- Marking view ----------

  function renderMarkingView() {
    if (!state.current) return;

    els.markHeading.textContent = state.current.className;
    els.markMeta.textContent = `Student numbers 1 to ${state.current.strength}`;
    els.totalStrength.textContent = String(state.current.strength);

    const fragment = document.createDocumentFragment();
    for (let num = 1; num <= state.current.strength; num += 1) {
      const btn = document.createElement("button");
      const isPresent = state.current.present.has(num);
      btn.type = "button";
      btn.className = "student-btn";
      btn.dataset.studentNumber = String(num);
      btn.textContent = String(num);
      btn.setAttribute("aria-pressed", String(isPresent));
      btn.setAttribute(
        "aria-label",
        `Student ${num}, ${isPresent ? "present" : "absent"}`
      );
      fragment.appendChild(btn);
    }

    els.studentGrid.innerHTML = "";
    els.studentGrid.appendChild(fragment);
    updateMarkingStats();
  }

  function updateMarkingStats() {
    if (!state.current) return;
    const presentCount = state.current.present.size;
    const absentCount = state.current.strength - presentCount;

    els.presentCount.textContent = String(presentCount);
    els.markAbsentCount.textContent = String(absentCount);
    if (els.markProgressFill) {
      const pct = state.current.strength > 0 ? Math.round((presentCount / state.current.strength) * 100) : 0;
      els.markProgressFill.style.width = `${pct}%`;
    }
    els.selectAllBtn.disabled = presentCount === state.current.strength;
    els.clearAllBtn.disabled = presentCount === 0;
  }

  function toggleStudentButton(button) {
    if (!state.current) return;
    const num = Number(button.dataset.studentNumber);
    if (!Number.isInteger(num) || num < 1 || num > state.current.strength) return;

    const isNowPresent = !state.current.present.has(num);
    if (isNowPresent) {
      state.current.present.add(num);
    } else {
      state.current.present.delete(num);
    }

    button.setAttribute("aria-pressed", String(isNowPresent));
    button.setAttribute(
      "aria-label",
      `Student ${num}, ${isNowPresent ? "present" : "absent"}`
    );
    updateMarkingStats();
  }

  function setAllStudents(present) {
    if (!state.current) return;
    state.current.present.clear();
    if (present) {
      for (let num = 1; num <= state.current.strength; num += 1) {
        state.current.present.add(num);
      }
    }

    const buttons = els.studentGrid.querySelectorAll(".student-btn");
    buttons.forEach((btn) => {
      const num = btn.dataset.studentNumber;
      btn.setAttribute("aria-pressed", String(present));
      btn.setAttribute(
        "aria-label",
        `Student ${num}, ${present ? "present" : "absent"}`
      );
    });
    updateMarkingStats();
    showToast(present ? "All students marked present" : "Selection cleared");
  }

  function handleDone() {
    if (!state.current) return;
    const result = saveCurrentRecord();
    renderSummaryView();
    showView("summary");
    if (result && result.wrote) {
      showToast("Attendance saved locally for 24 hours");
    } else if (result && !result.wrote) {
      showToast("Attendance ready (local storage unavailable)");
    }
  }

  // ---------- Summary view & Copy ----------

  function getSortedAbsent(strength, presentSet) {
    const absent = [];
    for (let i = 1; i <= strength; i += 1) {
      if (!presentSet.has(i)) absent.push(i);
    }
    return absent;
  }

  function buildSummaryOutputText() {
    if (!state.current) return "";
    const present = getSortedPresent(state.current.present);
    const absent = getSortedAbsent(state.current.strength, state.current.present);
    if (state.summaryMode === "absent") {
      return absent.length ? absent.join(", ") : "None (100% present)";
    }
    if (state.summaryMode === "report") {
      const pct = state.current.strength ? Math.round((present.length / state.current.strength) * 100) : 0;
      return [
        `Class: ${state.current.className}`,
        `Date: ${formatDateTime(state.current.createdAt || Date.now())}`,
        `Attendance: ${present.length}/${state.current.strength} (${pct}%)`,
        `Present (${present.length}): ${present.length ? present.join(", ") : "None"}`,
        `Absent (${absent.length}): ${absent.length ? absent.join(", ") : "None"}`,
      ].join("\n");
    }
    return present.length ? present.join(", ") : "None (0 students marked present)";
  }

  function exportCurrentCsv() {
    if (!state.current) return;
    const rows = ["Roll Number,Status"];
    for (let i = 1; i <= state.current.strength; i += 1) {
      rows.push(`${i},${state.current.present.has(i) ? "Present" : "Absent"}`);
    }
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const safeName = state.current.className.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "attendance";
    const dateSlug = new Date(state.current.createdAt || Date.now()).toISOString().slice(0, 10);
    a.href = url;
    a.download = `${safeName}_${dateSlug}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast("CSV exported");
  }

  function clearCopyFeedback() {
    clearTimeout(state.copyFeedbackTimer);
    els.copyFeedback.hidden = true;
    els.copyFeedback.textContent = "";
    els.copyFeedback.className = "copy-feedback";
    els.copyBtnLabel.textContent = "Copy";
    els.copyIcon.innerHTML =
      '<rect x="9" y="9" width="13" height="13" rx="2" ry="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />';
  }

  function showCopyFeedback(isSuccess, message) {
    clearTimeout(state.copyFeedbackTimer);
    els.copyFeedback.textContent = message;
    els.copyFeedback.className = `copy-feedback ${isSuccess ? "is-success" : "is-error"}`;
    els.copyFeedback.hidden = false;

    if (isSuccess) {
      els.copyBtnLabel.textContent = "Copied!";
      els.copyIcon.innerHTML = '<path d="M5 12.5l4.2 4.2L19 7" />';
    }

    state.copyFeedbackTimer = setTimeout(() => {
      clearCopyFeedback();
    }, 3500);
  }

  function renderSummaryView() {
    if (!state.current) return;
    clearCopyFeedback();

    const sorted = getSortedPresent(state.current.present);
    const hasPresent = sorted.length > 0;

    els.summaryHeading.textContent = state.current.className;
    els.summaryTimestamp.textContent = `Recorded on ${formatDateTime(state.current.createdAt || Date.now())}`;
    els.summaryPresentCount.textContent = String(sorted.length);
    els.summaryTotalStrength.textContent = String(state.current.strength);

    els.modeTabs.forEach((tab) => {
      const active = tab.dataset.summaryMode === state.summaryMode;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
    });

    const outputText = buildSummaryOutputText();
    els.summaryNumbersOutput.textContent = outputText;
    els.zeroPresentMessage.hidden = hasPresent || state.summaryMode !== "present";
    els.copyBtn.disabled = !hasPresent && state.summaryMode === "present";

    if (state.storageAvailable && state.current.expiresAt) {
      els.summaryExpiryMeta.textContent = `Saved locally in this browser. ${formatTimeRemaining(state.current.expiresAt)} (${formatDateTime(state.current.expiresAt)}). Expiry is checked when the site is opened or used.`;
    } else {
      els.summaryExpiryMeta.textContent =
        "Not saved in browser storage because local storage is unavailable. Copy your attendance list before closing this page.";
    }
  }

  async function copyTextToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // Fall through to legacy fallback
      }
    }

    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.left = "-9999px";
      textarea.style.top = "0";
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const copied = document.execCommand("copy");
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  }

  async function handleCopyNumbers() {
    if (!state.current) return;
    const text = buildSummaryOutputText();
    if (!text) {
      showCopyFeedback(false, "Nothing available to copy.");
      return;
    }

    const ok = await copyTextToClipboard(text);
    if (ok) {
      const label =
        state.summaryMode === "absent"
          ? "absent roll numbers"
          : state.summaryMode === "report"
          ? "formatted attendance report"
          : "present roll numbers";
      showCopyFeedback(true, `Copied ${label} to your clipboard.`);
    } else {
      showCopyFeedback(
        false,
        "Could not copy automatically. Please select the text below and copy manually."
      );
    }
  }

  // ---------- Saved records view ----------

  function renderSavedRecords() {
    const activeRecords = state.records.filter((r) => r.expiresAt > Date.now());
    els.savedList.innerHTML = "";

    if (activeRecords.length === 0) {
      els.savedEmpty.hidden = false;
      els.savedList.hidden = true;
      return;
    }

    els.savedEmpty.hidden = true;
    els.savedList.hidden = false;

    const fragment = document.createDocumentFragment();
    for (const record of activeRecords) {
      const item = document.createElement("article");
      item.className = "record-item";

      const info = document.createElement("div");
      info.className = "record-info";

      const title = document.createElement("h2");
      title.className = "record-title";
      title.textContent = record.className;

      const meta = document.createElement("p");
      meta.className = "record-meta";
      meta.textContent = `${record.present.length} of ${record.strength} present · ${formatDateTime(record.createdAt)}`;

      const expiry = document.createElement("p");
      expiry.className = "record-expiry";
      expiry.textContent = formatTimeRemaining(record.expiresAt);

      info.append(title, meta, expiry);

      const actions = document.createElement("div");
      actions.className = "record-actions";

      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "btn btn-secondary btn-sm";
      openBtn.textContent = "Open summary";
      openBtn.addEventListener("click", () => {
        openSavedRecord(record, "summary");
      });

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn btn-ghost btn-sm";
      editBtn.textContent = "Edit";
      editBtn.addEventListener("click", () => {
        openSavedRecord(record, "mark");
      });

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "btn btn-danger-ghost btn-sm";
      deleteBtn.textContent = "Delete";
      deleteBtn.setAttribute("aria-label", `Delete record for ${record.className}`);
      deleteBtn.addEventListener("click", () => {
        openConfirmDialog(
          "Delete saved record?",
          `This will permanently remove the attendance record for "${record.className}" from this browser.`,
          "Delete record",
          () => deleteRecord(record.id)
        );
      });

      actions.append(openBtn, editBtn, deleteBtn);
      item.append(info, actions);
      fragment.appendChild(item);
    }

    els.savedList.appendChild(fragment);
  }

  function openSavedRecord(record, targetView) {
    // Re-check expiry before opening
    if (record.expiresAt <= Date.now()) {
      loadAndPruneRecords();
      renderSavedRecords();
      showToast("That record has expired and was removed.");
      return;
    }

    state.current = {
      id: record.id,
      className: record.className,
      strength: record.strength,
      present: new Set(record.present),
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      expiresAt: record.expiresAt,
      saved: true,
    };
    state.lastSavedSignature = getSelectionSignature(state.current);

    if (targetView === "mark") {
      renderMarkingView();
      showView("mark");
    } else {
      renderSummaryView();
      showView("summary");
    }
  }

  function startNewAttendanceFlow() {
    clearFieldError(els.classNameInput, els.classNameError);
    clearFieldError(els.classStrengthInput, els.classStrengthError);
    els.startForm.reset();
    state.current = null;
    state.lastSavedSignature = "";
    showView("start");
    els.classNameInput.focus();
  }

  // ---------- Event wiring ----------

  function bindEvents() {
    els.brandHomeBtn.addEventListener("click", () => {
      requestNavigationWithGuard(() => showView("start"));
    });

    if (els.themeToggleBtn) {
      els.themeToggleBtn.addEventListener("click", toggleTheme);
    }

    els.navSavedBtn.addEventListener("click", () => {
      requestNavigationWithGuard(() => showView("saved"));
    });

    els.startForm.addEventListener("submit", handleStartSubmit);

    els.classNameInput.addEventListener("input", () => {
      if (els.classNameInput.getAttribute("aria-invalid") === "true") {
        clearFieldError(els.classNameInput, els.classNameError);
      }
    });

    els.classStrengthInput.addEventListener("input", () => {
      if (els.classStrengthInput.getAttribute("aria-invalid") === "true") {
        clearFieldError(els.classStrengthInput, els.classStrengthError);
      }
    });

    // Event delegation for student buttons
    els.studentGrid.addEventListener("click", (event) => {
      const btn = event.target.closest(".student-btn");
      if (!btn || !els.studentGrid.contains(btn)) return;
      toggleStudentButton(btn);
    });

    els.selectAllBtn.addEventListener("click", () => setAllStudents(true));
    els.clearAllBtn.addEventListener("click", () => setAllStudents(false));

    els.markCancelBtn.addEventListener("click", () => {
      requestNavigationWithGuard(() => {
        if (state.current) {
          els.classNameInput.value = state.current.className;
          els.classStrengthInput.value = String(state.current.strength);
        }
        showView("start");
      });
    });

    els.doneBtn.addEventListener("click", handleDone);

    els.copyBtn.addEventListener("click", handleCopyNumbers);
    if (els.exportCsvBtn) {
      els.exportCsvBtn.addEventListener("click", exportCurrentCsv);
    }
    els.modeTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        state.summaryMode = tab.dataset.summaryMode || "present";
        renderSummaryView();
      });
    });

    els.editCurrentBtn.addEventListener("click", () => {
      if (!state.current) return;
      renderMarkingView();
      showView("mark");
    });

    els.newAttendanceBtn.addEventListener("click", () => {
      startNewAttendanceFlow();
    });

    els.summaryViewSavedBtn.addEventListener("click", () => {
      showView("saved");
    });

    els.savedNewBtn.addEventListener("click", () => {
      startNewAttendanceFlow();
    });

    els.savedEmptyStartBtn.addEventListener("click", () => {
      startNewAttendanceFlow();
    });

    // Confirmation dialog events
    els.confirmCancelBtn.addEventListener("click", closeConfirmDialog);
    els.confirmAcceptBtn.addEventListener("click", () => {
      const action = state.pendingConfirmAction;
      closeConfirmDialog();
      if (typeof action === "function") action();
    });
    els.confirmDialog.addEventListener("cancel", () => {
      state.pendingConfirmAction = null;
    });

    // Warn before closing tab if marking has unsaved changes
    window.addEventListener("beforeunload", (event) => {
      if (hasUnsavedMarkingProgress()) {
        event.preventDefault();
        event.returnValue = "";
      }
    });
  }

  // ---------- Initialization ----------

  function init() {
    applyTheme(getPreferredTheme());
    detectStorageAvailability();
    loadAndPruneRecords();
    bindEvents();
    showView("start", false);
  }

  init();
})();
