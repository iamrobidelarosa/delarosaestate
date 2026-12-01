const RSVP_SPREADSHEET_ID_PROPERTY = "RSVP_SPREADSHEET_ID";
const RSVP_SUMMARY_SHEET_NAME = "RSVP Summary";
const RSVP_DETAILS_SHEET_NAME = "RSVP Details";
const RSVP_SUMMARY_HEADERS = ["Metric", "Count"];
const RSVP_DETAILS_HEADERS = [
  "Timestamp",
  "Attendee Name",
  "Attendance Status",
  "Guest Count",
  "Other Guest Names",
];
const LEGACY_RSVP_DETAILS_HEADERS = [
  ...RSVP_DETAILS_HEADERS,
  "After Party Swimming",
];
const RSVP_SUMMARY_FIELDS = {
  totalRsvps: "Total RSVPs",
  acceptedRsvps: "Accepted RSVPs",
  declinedRsvps: "Declined RSVPs",
  acceptedGuests: "Accepted Guest Count",
};
const RSVP_LEGACY_SUMMARY_METRIC = "Swimming Guest Count";
const RSVP_ALLOWED_FIELDS = ["name", "attendance", "guests", "message"];
const LEGACY_RSVP_ALLOWED_FIELDS = [
  ...RSVP_ALLOWED_FIELDS.slice(0, 3),
  "swimming",
  "message",
];
const RSVP_SUMMARY_ALLOWED_FIELDS = ["attendance", "guests"];
const LEGACY_RSVP_SUMMARY_FIELDS = [...RSVP_SUMMARY_ALLOWED_FIELDS, "swimming"];
const MAX_NAME_LENGTH = 200;
const MAX_GUEST_NAMES_LENGTH = 2000;

function doPost(e) {
  const lock = LockService.getScriptLock();
  let failureStage = "READ_REQUEST";
  try {
    const data = readRequestData(e);
    failureStage = "VALIDATE_RSVP";
    const includesDetails = isValidRsvpSubmission(data);
    if (!includesDetails && !isValidSummarySubmission(data)) {
      throw new Error("Invalid RSVP data.");
    }

    failureStage = "ACQUIRE_LOCK";
    lock.waitLock(10000);
    failureStage = "OPEN_SPREADSHEET";
    const spreadsheet = getRsvpSpreadsheet();
    failureStage = "READ_SUMMARY";
    const summarySheet = getRsvpSummarySheet(spreadsheet);
    const summary = readSummary(summarySheet);
    if (includesDetails) {
      failureStage = "WRITE_DETAILS";
      const detailsSheet = getRsvpDetailsSheet(spreadsheet);
      appendRsvpDetails(detailsSheet, data);
    }
    failureStage = "WRITE_SUMMARY";
    addSubmissionToSummary(summary, data);
    writeSummary(summarySheet, summary);

    return jsonResponse({ status: "success" });
  } catch (error) {
    const errorCode = "RSVP_" + failureStage;
    Logger.log("RSVP submission failed. code=" + errorCode);
    return jsonResponse({ status: "error", errorCode });
  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }
}

function readRequestData(e) {
  const parameters = e && e.parameter;
  const hasParameters = parameters && Object.keys(parameters).length > 0;
  const postData = e && e.postData;
  const content = postData && postData.contents;
  const contentType =
    postData && typeof postData.type === "string"
      ? postData.type.split(";")[0].trim().toLowerCase()
      : "";

  if (
    contentType === "application/x-www-form-urlencoded" &&
    hasParameters
  ) {
    return parameters;
  }

  if (typeof content === "string" && content.trim()) {
    try {
      return JSON.parse(content);
    } catch (error) {
      if (!(error instanceof SyntaxError)) {
        throw error;
      }
      throw new Error("Request data must be valid JSON.");
    }
  }

  if (hasParameters) {
    return parameters;
  }

  throw new Error("Missing request data.");
}

function isValidRsvpSubmission(data) {
  return (
    (hasExactFields(data, RSVP_ALLOWED_FIELDS) ||
      hasExactFields(data, LEGACY_RSVP_ALLOWED_FIELDS)) &&
    typeof data.name === "string" &&
    data.name.trim().length > 0 &&
    data.name.length <= MAX_NAME_LENGTH &&
    isValidResponseValues(data) &&
    typeof data.message === "string" &&
    data.message.length <= MAX_GUEST_NAMES_LENGTH
  );
}

function isValidSummarySubmission(data) {
  return (
    (hasExactFields(data, RSVP_SUMMARY_ALLOWED_FIELDS) ||
      hasExactFields(data, LEGACY_RSVP_SUMMARY_FIELDS)) &&
    isValidResponseValues(data)
  );
}

function hasExactFields(data, allowedFields) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return false;
  }
  const keys = Object.keys(data);
  return (
    keys.length === allowedFields.length &&
    keys.every((key) => allowedFields.includes(key))
  );
}

function isValidResponseValues(data) {
  return (
    ["Joyfully Accepts", "Regretfully Declines"].includes(data.attendance) &&
    ["1", "2", "3", "4"].includes(data.guests)
  );
}

function getRsvpSpreadsheet() {
  const spreadsheetId = PropertiesService
    .getScriptProperties()
    .getProperty(RSVP_SPREADSHEET_ID_PROPERTY);
  if (!spreadsheetId) {
    throw new Error("RSVP spreadsheet ID is not configured.");
  }
  return SpreadsheetApp.openById(spreadsheetId);
}

function getRsvpSummarySheet(spreadsheet) {
  let sheet = spreadsheet.getSheetByName(RSVP_SUMMARY_SHEET_NAME);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(RSVP_SUMMARY_SHEET_NAME);
  }
  return sheet;
}

function getRsvpDetailsSheet(spreadsheet) {
  let sheet = spreadsheet.getSheetByName(RSVP_DETAILS_SHEET_NAME);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(RSVP_DETAILS_SHEET_NAME);
  }

  const rows = sheet.getDataRange().getValues();
  if (
    rows.length === 0 ||
    (rows.length === 1 && rows[0].every((value) => value === "" || value === null))
  ) {
    sheet.getRange(1, 1, 1, RSVP_DETAILS_HEADERS.length)
      .setValues([RSVP_DETAILS_HEADERS]);
    return sheet;
  }

  if (
    !hasHeaders(rows[0], RSVP_DETAILS_HEADERS) &&
    !hasHeaders(rows[0], LEGACY_RSVP_DETAILS_HEADERS)
  ) {
    throw new Error("RSVP Details has an unrecognized layout; refusing to write to it.");
  }
  return sheet;
}

function appendRsvpDetails(sheet, data) {
  const headers = sheet.getDataRange().getValues()[0];
  const row = [
    new Date(),
    literalCellValue(data.name.trim()),
    data.attendance,
    data.guests,
    literalCellValue(data.message.trim()),
  ];
  if (hasHeaders(headers, LEGACY_RSVP_DETAILS_HEADERS)) {
    row.push("");
  }
  sheet.appendRow(row);
}

function literalCellValue(value) {
  return /^[\s]*[=+\-@]/.test(value) ? "'" + value : value;
}

function emptySummary() {
  return {
    totalRsvps: 0,
    acceptedRsvps: 0,
    declinedRsvps: 0,
    acceptedGuests: 0,
  };
}

function addSubmissionToSummary(summary, data) {
  summary.totalRsvps += 1;
  if (data.attendance === "Joyfully Accepts") {
    summary.acceptedRsvps += 1;
    summary.acceptedGuests += Number(data.guests);
  } else {
    summary.declinedRsvps += 1;
  }
}

function readSummary(sheet) {
  const rows = sheet.getDataRange().getValues();
  if (
    rows.length === 0 ||
    (rows.length === 1 && rows[0].every((value) => value === "" || value === null))
  ) {
    return emptySummary();
  }

  if (hasHeaders(rows[0], RSVP_SUMMARY_HEADERS)) {
    return readSummaryRows(rows.slice(1));
  }
  throw new Error("RSVP Summary has an unrecognized layout; refusing to overwrite it.");
}

function hasHeaders(row, headers) {
  return (
    row.length === headers.length &&
    headers.every((header, index) => row[index] === header)
  );
}

function readSummaryRows(rows) {
  const summary = emptySummary();
  const metricFields = Object.keys(RSVP_SUMMARY_FIELDS);
  const seen = new Set();
  if (
    rows.length !== metricFields.length &&
    rows.length !== metricFields.length + 1
  ) {
    throw new Error("RSVP summary is incomplete; refusing to overwrite it.");
  }

  let hasLegacySwimmingMetric = false;
  rows.forEach((row) => {
    if (row[0] === RSVP_LEGACY_SUMMARY_METRIC) {
      if (hasLegacySwimmingMetric || row.length !== 2) {
        throw new Error("RSVP summary is invalid; refusing to overwrite it.");
      }
      readSummaryCount(row[1]);
      hasLegacySwimmingMetric = true;
      return;
    }

    const field = metricFields.find((key) => RSVP_SUMMARY_FIELDS[key] === row[0]);
    if (!field || seen.has(field) || row.length !== 2) {
      throw new Error("RSVP summary is invalid; refusing to overwrite it.");
    }
    summary[field] = readSummaryCount(row[1]);
    seen.add(field);
  });

  if (seen.size !== metricFields.length) {
    throw new Error("RSVP summary is incomplete; refusing to overwrite it.");
  }

  return summary;
}

function readSummaryCount(value) {
  const count =
    typeof value === "number"
      ? value
      : typeof value === "string" && /^\d+$/.test(value)
        ? Number(value)
        : NaN;
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new Error("RSVP summary is invalid; refusing to overwrite it.");
  }
  return count;
}

function writeSummary(sheet, summary) {
  const rows = [RSVP_SUMMARY_HEADERS];
  Object.keys(RSVP_SUMMARY_FIELDS).forEach((field) => {
    rows.push([RSVP_SUMMARY_FIELDS[field], summary[field]]);
  });

  const existingRows = sheet.getDataRange().getValues();
  const legacySwimmingRow = existingRows
    .slice(1)
    .find((row) => row[0] === RSVP_LEGACY_SUMMARY_METRIC);
  if (legacySwimmingRow) {
    rows.push([RSVP_LEGACY_SUMMARY_METRIC, legacySwimmingRow[1]]);
  }

  sheet.getRange(1, 1, rows.length, RSVP_SUMMARY_HEADERS.length).setValues(rows);
}

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}
