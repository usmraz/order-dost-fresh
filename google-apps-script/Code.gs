/**
 * Order Dost Licensing Endpoint (Google Apps Script - V8 Runtime)
 *
 * Clean Google Sheet schema (Tab: "Licenses", Row 1 headers, 9 columns):
 *   A: deviceId
 *   B: franchiseeName
 *   C: status                  ("trial" | "active" | "disabled" | "revoked" | "expired")
 *   D: activatedDate           (YYYY-MM-DD, original start date)
 *   E: expiryDate              (YYYY-MM-DD, trial display expiry or paid expiry date)
 *   F: notes
 *   G: trialExtensionDays      (optional integer >= 0; adds 24h per day to trialExpiresAtMs)
 *   H: trialExtensionReason    (optional admin note for why trial was extended)
 *   I: trialExpiresAtMs        (epoch ms for exact 120-hour base trial expiry)
 *
 * Security model:
 *   - Public endpoint ONLY supports license status verification / new-device 5-day trial registration.
 *   - Administrative mutations (activating paid licenses, setting expiryDate, extending trials,
 *     disabling devices) are performed strictly by the administrator in Google Sheets.
 *   - Legacy exposed APK token ("orderdost@TOK") is rejected; no client secret is embedded.
 *   - Never exposes the full spreadsheet or lists other devices.
 */

var ALLOWED_PACKAGE_NAME = "com.nayasawera.orderdost";
var TRIAL_DAYS = 5;
var DEFAULT_TIMEZONE = "Asia/Karachi";
var LEGACY_EXPOSED_TOKEN = "orderdost@TOK";
var MIN_VALID_CLIENT_TIMESTAMP_MS = Date.UTC(2026, 0, 1);
var DAY_MS = 24 * 60 * 60 * 1000;
var TRIAL_DURATION_MS = TRIAL_DAYS * DAY_MS; // Exact 120 hours
var MAX_REQUEST_BODY_BYTES = 4096;
var MAX_NEW_REGISTRATIONS_PER_MINUTE = 15;
var MAX_NEW_REGISTRATIONS_PER_HOUR = 60;
var MAX_NEW_REGISTRATIONS_PER_DAY = 200;
var MAX_TOTAL_SHEET_ROWS = 5000;

var REQUIRED_HEADERS = [
  "deviceId",
  "franchiseeName",
  "status",
  "activatedDate",
  "expiryDate",
  "notes",
  "trialExtensionDays",
  "trialExtensionReason",
  "trialExpiresAtMs",
];

var DISABLED_STATUSES = {
  disabled: true,
  revoked: true,
  denied: true,
  blocked: true,
  suspended: true,
  inactive: true,
};

var EXPIRED_STATUSES = {
  expired: true,
};

/**
 * Public GET handler intentionally returns no spreadsheet or license data.
 */
function doGet() {
  return jsonResponse({
    ok: false,
    error: "Method not allowed",
  });
}

/**
 * Public POST handler for Order Dost license verification.
 */
function doPost(e) {
  try {
    if (!e || !e.postData || typeof e.postData.contents !== "string") {
      return jsonResponse({
        ok: false,
        status: "denied",
        type: "denied",
        code: "invalid_request",
        reason: "Missing request body",
      });
    }

    if (e.postData.contents.length > MAX_REQUEST_BODY_BYTES) {
      return jsonResponse({
        ok: false,
        status: "denied",
        type: "denied",
        code: "payload_too_large",
        reason: "Request body too large",
      });
    }

    var payload;
    try {
      payload = JSON.parse(e.postData.contents);
    } catch (_parseErr) {
      return jsonResponse({
        ok: false,
        status: "denied",
        type: "denied",
        code: "invalid_request",
        reason: "Invalid JSON payload",
      });
    }

    return jsonResponse(processLicenseRequest(payload));
  } catch (err) {
    Logger.log("doPost error: " + (err && err.stack ? err.stack : err));
    return jsonResponse({
      ok: false,
      status: "denied",
      type: "denied",
      code: "server_error",
      reason: "License server error",
    });
  }
}

/**
 * Core request processor (separated for testability).
 */
function processLicenseRequest(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return {
      ok: false,
      status: "denied",
      type: "denied",
      code: "invalid_request",
      reason: "Invalid request payload",
    };
  }

  // Reject the exposed legacy shared token so rotated/old static secret cannot be abused.
  if (
    typeof payload.token === "string" &&
    payload.token.trim() === LEGACY_EXPOSED_TOKEN
  ) {
    return {
      ok: false,
      status: "denied",
      type: "denied",
      code: "token_revoked",
      reason: "Client version outdated — please update Order Dost",
    };
  }

  var action =
    typeof payload.action === "string" ? payload.action.trim().toLowerCase() : "";
  if (action !== "check") {
    return {
      ok: false,
      status: "denied",
      type: "denied",
      code: "unsupported_action",
      reason: "Unsupported action",
    };
  }

  if (
    typeof payload.packageName !== "string" ||
    payload.packageName.trim() !== ALLOWED_PACKAGE_NAME
  ) {
    return {
      ok: false,
      status: "denied",
      type: "denied",
      code: "invalid_package",
      reason: "Invalid application package",
    };
  }

  var deviceId = validateDeviceId(payload.deviceId);
  if (!deviceId) {
    return {
      ok: false,
      status: "denied",
      type: "denied",
      code: "invalid_device_id",
      reason: "Invalid device ID",
    };
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName("Licenses");
    if (!sheet) {
      throw new Error('Required worksheet "Licenses" not found');
    }

    var tz = ss.getSpreadsheetTimeZone() || DEFAULT_TIMEZONE;
    var serverNow = new Date();
    var serverNowMs = serverNow.getTime();
    var serverTodayYmd = formatDateYmd(serverNow, tz);

    var headerInfo = ensureHeaders(sheet);
    var col = headerInfo.colMap;
    var lastRow = sheet.getLastRow();
    var lastCol = headerInfo.totalCols;

    var matchingRows = [];
    if (lastRow >= 2) {
      var values = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
      for (var i = 0; i < values.length; i++) {
        var rowDeviceId = String(values[i][col.deviceId] || "").trim();
        if (rowDeviceId === deviceId) {
          matchingRows.push({
            rowNumber: i + 2,
            values: values[i],
          });
        }
      }
    }

    if (matchingRows.length === 0) {
      var abuseCheck = checkAndRecordNewRegistration(sheet, serverNowMs, serverTodayYmd);
      if (!abuseCheck.allowed) {
        Logger.log("New registration throttled (" + abuseCheck.code + ") for " + deviceId);
        return {
          ok: false,
          status: "denied",
          type: "denied",
          code: abuseCheck.code,
          reason: abuseCheck.reason,
          serverTimeMs: serverNowMs,
        };
      }

      var newRowInfo = registerNewTrialRow(
        sheet,
        col,
        lastCol,
        deviceId,
        payload.clientFirstLaunchAt,
        serverNow,
        serverTodayYmd,
        tz
      );
      return evaluateLicenseRow(newRowInfo.values, col, serverNowMs, serverTodayYmd, tz);
    }

    var selectedRow = selectCanonicalRow(matchingRows, col, deviceId);
    if (selectedRow.duplicateDisabled) {
      return {
        ok: true,
        status: "denied",
        type: "denied",
        code: "device_disabled",
        reason: "Device Disabled",
        franchiseeName: selectedRow.franchiseeName || undefined,
        serverTimeMs: serverNowMs,
      };
    }

    return evaluateLicenseRow(selectedRow.row.values, col, serverNowMs, serverTodayYmd, tz);
  } finally {
    try {
      lock.releaseLock();
    } catch (_ignore) {}
  }
}

function validateDeviceId(raw) {
  if (typeof raw !== "string") return null;
  var trimmed = raw.trim();
  if (trimmed.length < 4 || trimmed.length > 128) return null;
  if (!/^[A-Za-z0-9._:-]+$/.test(trimmed)) return null;
  if (trimmed.charAt(0) === "-") return null;
  if (/^([A-Za-z0-9._:-])\1+$/.test(trimmed)) return null;
  var lower = trimmed.toLowerCase();
  if (
    lower === "null" ||
    lower === "undefined" ||
    lower === "unknown" ||
    lower === "none" ||
    lower === "n/a" ||
    lower === "0000000000000000"
  ) {
    return null;
  }
  return trimmed;
}

/**
 * Protects against bulk new-device registration spam and unbounded sheet growth.
 * Only called for unseen deviceIds; existing devices are never throttled by this check.
 */
function checkAndRecordNewRegistration(sheet, serverNowMs, serverTodayYmd) {
  if (sheet.getLastRow() >= MAX_TOTAL_SHEET_ROWS) {
    return {
      allowed: false,
      code: "registration_capacity_reached",
      reason: "Registration temporarily unavailable — contact Naya Sawera",
    };
  }

  var minuteBucket = Math.floor(serverNowMs / 60000);
  var hourBucket = Math.floor(serverNowMs / 3600000);
  var minKey = "reg_m_" + minuteBucket;
  var hourKey = "reg_h_" + hourBucket;
  var dayPropKey = "reg_day_" + serverTodayYmd;

  var cache = null;
  var minuteCount = 0;
  var hourCount = 0;
  try {
    if (typeof CacheService !== "undefined" && CacheService.getScriptCache) {
      cache = CacheService.getScriptCache();
      minuteCount = Number(cache.get(minKey) || 0) || 0;
      hourCount = Number(cache.get(hourKey) || 0) || 0;
    }
  } catch (_cacheErr) {
    cache = null;
  }

  if (minuteCount >= MAX_NEW_REGISTRATIONS_PER_MINUTE) {
    return {
      allowed: false,
      code: "registration_throttled",
      reason: "Too many new registrations — please retry shortly",
    };
  }

  if (hourCount >= MAX_NEW_REGISTRATIONS_PER_HOUR) {
    return {
      allowed: false,
      code: "registration_throttled",
      reason: "Registration hourly limit reached — please retry shortly",
    };
  }

  var props = null;
  var dayCount = 0;
  try {
    if (typeof PropertiesService !== "undefined" && PropertiesService.getScriptProperties) {
      props = PropertiesService.getScriptProperties();
      dayCount = Number(props.getProperty(dayPropKey) || 0) || 0;
    }
  } catch (_propErr) {
    props = null;
  }

  if (dayCount >= MAX_NEW_REGISTRATIONS_PER_DAY) {
    return {
      allowed: false,
      code: "registration_throttled",
      reason: "Daily registration limit reached — please retry later",
    };
  }

  // Record incremented counters now that registration is permitted
  if (cache) {
    try {
      cache.put(minKey, String(minuteCount + 1), 120);
      cache.put(hourKey, String(hourCount + 1), 7200);
    } catch (_ignoreCachePut) {}
  }

  if (props) {
    try {
      var prevDayKey = props.getProperty("reg_day_active_key");
      if (prevDayKey && prevDayKey !== dayPropKey) {
        props.deleteProperty(prevDayKey);
      }
      props.setProperty("reg_day_active_key", dayPropKey);
      props.setProperty(dayPropKey, String(dayCount + 1));
    } catch (_ignorePropPut) {}
  }

  return { allowed: true };
}

function buildColMap(rawColMap) {
  return {
    deviceId: rawColMap.deviceid,
    franchiseeName: rawColMap.franchiseename,
    status: rawColMap.status,
    activatedDate: rawColMap.activateddate,
    expiryDate: rawColMap.expirydate,
    notes: rawColMap.notes,
    trialExtensionDays: rawColMap.trialextensiondays,
    trialExtensionReason: rawColMap.trialextensionreason,
    trialExpiresAtMs: rawColMap.trialexpiresatms,
  };
}

/**
 * Ensures row 1 matches the clean 9-column schema.
 * Initializes row 1 automatically on a completely empty sheet; otherwise validates
 * all required headers exist without mutating the sheet structure.
 */
function ensureHeaders(sheet) {
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var rawHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var colMap = {};
  var nonEmptyCount = 0;

  for (var i = 0; i < rawHeaders.length; i++) {
    var key = String(rawHeaders[i] || "").trim().toLowerCase();
    if (key) {
      nonEmptyCount++;
      colMap[normalizeHeaderKey(key)] = i;
    }
  }

  // Initialize headers on a brand-new empty sheet
  if (nonEmptyCount === 0 && sheet.getLastRow() <= 1) {
    sheet.getRange(1, 1, 1, REQUIRED_HEADERS.length).setValues([REQUIRED_HEADERS]);
    for (var j = 0; j < REQUIRED_HEADERS.length; j++) {
      colMap[normalizeHeaderKey(REQUIRED_HEADERS[j])] = j;
    }
    return { colMap: buildColMap(colMap), totalCols: REQUIRED_HEADERS.length };
  }

  for (var k = 0; k < REQUIRED_HEADERS.length; k++) {
    var norm = normalizeHeaderKey(REQUIRED_HEADERS[k]);
    if (colMap[norm] === undefined) {
      throw new Error("Missing required sheet column: " + REQUIRED_HEADERS[k]);
    }
  }

  return {
    colMap: buildColMap(colMap),
    totalCols: rawHeaders.length,
  };
}

function normalizeHeaderKey(name) {
  return String(name || "").trim().toLowerCase().replace(/[\s_-]+/g, "");
}

function registerNewTrialRow(
  sheet,
  col,
  totalCols,
  deviceId,
  clientFirstLaunchAt,
  serverNow,
  _serverTodayYmd,
  tz
) {
  var serverNowMs = serverNow.getTime();
  var trialStartMs = serverNowMs;

  // Honor offline first launch timestamp if valid and not in the future,
  // so offline trial usage counts toward the exact 120-hour trial window.
  if (clientFirstLaunchAt !== undefined && clientFirstLaunchAt !== null) {
    var parsedClientMs = parseTimestampMs(clientFirstLaunchAt);
    if (
      parsedClientMs !== null &&
      parsedClientMs >= MIN_VALID_CLIENT_TIMESTAMP_MS &&
      parsedClientMs <= serverNowMs
    ) {
      trialStartMs = parsedClientMs;
    }
  }

  var trialStartYmd = formatDateYmd(new Date(trialStartMs), tz);
  var trialExpiresAtMs = trialStartMs + TRIAL_DURATION_MS;
  var trialExpiryYmd = formatDateYmd(new Date(trialExpiresAtMs), tz);
  var newRow = new Array(totalCols);
  for (var i = 0; i < totalCols; i++) newRow[i] = "";

  newRow[col.deviceId] = deviceId;
  newRow[col.franchiseeName] = "";
  newRow[col.status] = "trial";
  newRow[col.activatedDate] = trialStartYmd;
  newRow[col.expiryDate] = trialExpiryYmd;
  newRow[col.notes] = "Auto-registered 5-day trial";
  newRow[col.trialExtensionDays] = 0;
  newRow[col.trialExtensionReason] = "";
  newRow[col.trialExpiresAtMs] = trialExpiresAtMs;

  sheet.appendRow(newRow);
  return { values: newRow };
}

/**
 * Safely resolves duplicate rows for the same deviceId:
 * - Any disabled/revoked/blocked duplicate row forces denial.
 * - Otherwise prefer an active row if present; else earliest (first) row so trials never reset.
 */
function selectCanonicalRow(matchingRows, col, deviceId) {
  if (matchingRows.length === 1) {
    return { row: matchingRows[0], duplicateDisabled: false };
  }

  Logger.log("Warning: Duplicate deviceId rows found (" + matchingRows.length + ") for " + deviceId);

  var activeCandidate = null;
  for (var i = 0; i < matchingRows.length; i++) {
    var row = matchingRows[i];
    var st = String(row.values[col.status] || "").trim().toLowerCase();
    if (DISABLED_STATUSES[st]) {
      return {
        row: row,
        duplicateDisabled: true,
        franchiseeName: String(row.values[col.franchiseeName] || "").trim(),
      };
    }
    if (st === "active" && !activeCandidate) {
      activeCandidate = row;
    }
  }

  return {
    row: activeCandidate || matchingRows[0],
    duplicateDisabled: false,
  };
}

function evaluateLicenseRow(rowValues, col, serverNowMs, serverTodayYmd, tz) {
  var rawStatus = String(rowValues[col.status] || "").trim().toLowerCase();
  var franchiseeName = String(rowValues[col.franchiseeName] || "").trim();
  var activatedYmd = parseSheetDateYmd(rowValues[col.activatedDate], tz);
  var baseExpiryYmd = parseSheetDateYmd(rowValues[col.expiryDate], tz);

  if (DISABLED_STATUSES[rawStatus]) {
    return {
      ok: true,
      status: "denied",
      type: "denied",
      code: "device_disabled",
      reason: "Device Disabled",
      franchiseeName: franchiseeName || undefined,
      serverTimeMs: serverNowMs,
    };
  }

  if (EXPIRED_STATUSES[rawStatus]) {
    return {
      ok: true,
      status: "denied",
      type: "denied",
      code: "license_expired",
      reason: "License expired",
      expiryDate: baseExpiryYmd || undefined,
      franchiseeName: franchiseeName || undefined,
      serverTimeMs: serverNowMs,
    };
  }

  if (rawStatus === "trial") {
    var baseTrialExpiresAtMs = parseTimestampMs(rowValues[col.trialExpiresAtMs]);
    if (
      baseTrialExpiresAtMs === null ||
      baseTrialExpiresAtMs < MIN_VALID_CLIENT_TIMESTAMP_MS
    ) {
      return {
        ok: true,
        status: "denied",
        type: "denied",
        code: "invalid_record",
        reason: "Trial record incomplete — contact Naya Sawera",
        franchiseeName: franchiseeName || undefined,
        serverTimeMs: serverNowMs,
      };
    }

    var extensionDays = parseExtensionDays(rowValues[col.trialExtensionDays]);
    var effectiveExpiresAtMs = baseTrialExpiresAtMs + extensionDays * DAY_MS;
    var effectiveExpiryYmd = formatDateYmd(new Date(effectiveExpiresAtMs), tz);

    if (serverNowMs >= effectiveExpiresAtMs) {
      return {
        ok: true,
        status: "denied",
        type: "denied",
        code: "trial_expired",
        reason: "Trial expired",
        activatedDate: activatedYmd || undefined,
        expiryDate: effectiveExpiryYmd,
        expiresAtMs: effectiveExpiresAtMs,
        extensionDays: extensionDays,
        franchiseeName: franchiseeName || undefined,
        serverTimeMs: serverNowMs,
      };
    }

    var trialDaysLeft = Math.max(
      1,
      Math.ceil((effectiveExpiresAtMs - serverNowMs) / DAY_MS)
    );
    return {
      ok: true,
      status: "approved",
      type: "trial",
      code: "trial_active",
      daysLeft: trialDaysLeft,
      activatedDate: activatedYmd || undefined,
      baseExpiryDate: baseExpiryYmd || formatDateYmd(new Date(baseTrialExpiresAtMs), tz),
      expiryDate: effectiveExpiryYmd,
      expiresAtMs: effectiveExpiresAtMs,
      extensionDays: extensionDays,
      franchiseeName: franchiseeName || undefined,
      serverTimeMs: serverNowMs,
    };
  }

  if (rawStatus === "active") {
    if (!baseExpiryYmd) {
      return {
        ok: true,
        status: "denied",
        type: "denied",
        code: "invalid_record",
        reason: "License expiry date missing — contact Naya Sawera",
        franchiseeName: franchiseeName || undefined,
        serverTimeMs: serverNowMs,
      };
    }

    var paidExpiryEndMs = endOfDayMsInTz(baseExpiryYmd, tz);
    if (paidExpiryEndMs === null) {
      return {
        ok: true,
        status: "denied",
        type: "denied",
        code: "invalid_record",
        reason: "Invalid license expiry date — contact Naya Sawera",
        franchiseeName: franchiseeName || undefined,
        serverTimeMs: serverNowMs,
      };
    }

    if (serverNowMs > paidExpiryEndMs) {
      return {
        ok: true,
        status: "denied",
        type: "denied",
        code: "license_expired",
        reason: "License expired",
        activatedDate: activatedYmd || undefined,
        expiryDate: baseExpiryYmd,
        expiresAtMs: paidExpiryEndMs,
        franchiseeName: franchiseeName || undefined,
        serverTimeMs: serverNowMs,
      };
    }

    var paidDaysLeft = Math.max(0, calendarDaysBetween(serverTodayYmd, baseExpiryYmd));
    return {
      ok: true,
      status: "approved",
      type: "active",
      code: "license_active",
      daysLeft: paidDaysLeft,
      activatedDate: activatedYmd || undefined,
      expiryDate: baseExpiryYmd,
      expiresAtMs: paidExpiryEndMs,
      franchiseeName: franchiseeName || undefined,
      serverTimeMs: serverNowMs,
    };
  }

  // Unknown, blank, or unrecognized status must NEVER grant access.
  return {
    ok: true,
    status: "denied",
    type: "denied",
    code: "unknown_status",
    reason: "App Not Activated",
    franchiseeName: franchiseeName || undefined,
    serverTimeMs: serverNowMs,
  };
}

function parseExtensionDays(raw) {
  if (raw === undefined || raw === null || raw === "") return 0;
  var num = Number(raw);
  if (!isFinite(num) || num <= 0) return 0;
  return Math.floor(num);
}

function parseTimestampMs(raw) {
  if (typeof raw === "number" && isFinite(raw)) {
    return raw;
  }
  if (typeof raw === "string" && raw.trim()) {
    var trimmed = raw.trim();
    if (/^\d+$/.test(trimmed)) {
      var asNum = Number(trimmed);
      return isFinite(asNum) ? asNum : null;
    }
    var ms = Date.parse(trimmed);
    return isFinite(ms) ? ms : null;
  }
  return null;
}

function parseSheetDateYmd(value, tz) {
  if (value === undefined || value === null || value === "") return null;

  if (Object.prototype.toString.call(value) === "[object Date]") {
    if (isNaN(value.getTime())) return null;
    return formatDateYmd(value, tz);
  }

  if (typeof value === "string") {
    var trimmed = value.trim();
    if (!trimmed) return null;

    var ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (ymdMatch) {
      var y = Number(ymdMatch[1]);
      var m = Number(ymdMatch[2]);
      var d = Number(ymdMatch[3]);
      if (isValidCalendarDate(y, m, d)) {
        return ymdMatch[1] + "-" + ymdMatch[2] + "-" + ymdMatch[3];
      }
      return null;
    }

    var parsed = new Date(trimmed);
    if (!isNaN(parsed.getTime())) {
      return formatDateYmd(parsed, tz);
    }
  }

  return null;
}

function isValidCalendarDate(y, m, d) {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  var probe = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return (
    probe.getUTCFullYear() === y &&
    probe.getUTCMonth() === m - 1 &&
    probe.getUTCDate() === d
  );
}

function formatDateYmd(date, tz) {
  return Utilities.formatDate(date, tz, "yyyy-MM-dd");
}

function addDaysYmd(ymd, days) {
  var parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!parts) return null;
  var y = Number(parts[1]);
  var m = Number(parts[2]);
  var d = Number(parts[3]);
  var dt = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
  var yy = dt.getUTCFullYear();
  var mm = String(dt.getUTCMonth() + 1);
  if (mm.length < 2) mm = "0" + mm;
  var dd = String(dt.getUTCDate());
  if (dd.length < 2) dd = "0" + dd;
  return yy + "-" + mm + "-" + dd;
}

function calendarDaysBetween(startYmd, endYmd) {
  var s = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startYmd);
  var e = /^(\d{4})-(\d{2})-(\d{2})$/.exec(endYmd);
  if (!s || !e) return 0;
  var startUtc = Date.UTC(Number(s[1]), Number(s[2]) - 1, Number(s[3]));
  var endUtc = Date.UTC(Number(e[1]), Number(e[2]) - 1, Number(e[3]));
  return Math.round((endUtc - startUtc) / DAY_MS);
}

function endOfDayMsInTz(ymd, tz) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  try {
    var dt = Utilities.parseDate(ymd + " 23:59:59", tz, "yyyy-MM-dd HH:mm:ss");
    return dt.getTime() + 999;
  } catch (_err) {
    return null;
  }
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
