/**
 * Logs email processing events with structured data
 * @param {string} event - Type of event (e.g., 'invalid_payload', 'parsing_path_selected')
 * @param {Object} emailMetadata - Email metadata (fromEmail, subject, messageId, customerId, etc.)
 * @param {Object} additionalData - Additional details (errors, warnings, parsingPath, etc.)
 */
function logEmailProcessing(event, emailMetadata = {}, additionalData = {}) {
  const logEntry = {
    timestamp: new Date().toISOString(),
    event,
    ...emailMetadata,
    ...additionalData
  };

  // Log to appropriate level based on event type
  if (event === 'invalid_payload' || event.includes('error')) {
    console.error('[EmailProcessing]', JSON.stringify(logEntry));
  } else if (event === 'payload_warnings' || event.includes('warning')) {
    console.warn('[EmailProcessing]', JSON.stringify(logEntry));
  } else {
    console.log('[EmailProcessing]', JSON.stringify(logEntry));
  }
}

/**
 * Extracts email address from various formats
 * Handles: "Name <email@domain.com>", "<email@domain.com>", "email@domain.com"
 * @param {string} emailString - Email string to parse
 * @returns {string} Extracted email address or empty string
 */
function extractEmail(emailString) {
  if (!emailString || typeof emailString !== 'string') {
    return '';
  }

  const trimmed = emailString.trim();
  if (!trimmed) {
    return '';
  }

  // Match email in angle brackets: "Name <email@domain.com>" or "<email@domain.com>"
  const angleBracketMatch = trimmed.match(/<([^>]+@[^>]+)>/);
  if (angleBracketMatch?.[1]) {
    return angleBracketMatch[1].trim();
  }

  // Match plain email: "email@domain.com"
  const plainEmailMatch = trimmed.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
  if (plainEmailMatch) {
    return trimmed;
  }

  // Return as-is if contains @ (fallback)
  if (trimmed.includes('@')) {
    return trimmed;
  }

  return '';
}

/**
 * Safely accesses array element with bounds checking
 * @param {Array} arr - Array to access
 * @param {number} index - Index to access
 * @param {*} defaultValue - Default value if access fails
 * @returns {*} Array element or default value
 */
function safeArrayAccess(arr, index, defaultValue = '') {
  if (!Array.isArray(arr)) {
    return defaultValue;
  }
  if (index < 0 || index >= arr.length) {
    return defaultValue;
  }
  return arr[index] !== undefined ? arr[index] : defaultValue;
}

/**
 * Safely resolves nested object path
 * @param {Object} obj - Object to traverse
 * @param {string} path - Dot-separated path (e.g., 'body.content')
 * @param {*} defaultValue - Default value if path doesn't exist
 * @returns {*} Resolved value or default
 */
function safeGet(obj, path, defaultValue = '') {
  if (!obj || typeof obj !== 'object') {
    return defaultValue;
  }

  if (!path || typeof path !== 'string') {
    return defaultValue;
  }

  const keys = path.split('.');
  let current = obj;

  for (const key of keys) {
    if (current === null || current === undefined || typeof current !== 'object') {
      return defaultValue;
    }
    current = current[key];
  }

  return current !== undefined ? current : defaultValue;
}

/**
 * Safely splits string and returns array
 * @param {string} str - String to split
 * @param {string} delimiter - Delimiter
 * @param {*} defaultValue - Default if not a string
 * @returns {Array} Split array or default
 */
function safeSplit(str, delimiter, defaultValue = []) {
  if (!str || typeof str !== 'string') {
    return defaultValue;
  }
  return str.split(delimiter);
}

/**
 * Validates email payload structure
 * @param {Object} payload - Email payload to validate
 * @returns {Object} { isValid: boolean, errors: string[], warnings: string[] }
 */
function validateEmailPayload(payload) {
  const errors = [];
  const warnings = [];

  // Required: payload must be an object
  if (!payload || typeof payload !== 'object') {
    errors.push('Payload is null or not an object');
    return { isValid: false, errors, warnings };
  }

  // Required: payload.info must be an object
  if (!payload.info || typeof payload.info !== 'object') {
    errors.push('Missing or invalid payload.info');
  }

  // Required: payload.info.from must be a non-empty array
  if (!Array.isArray(payload.info?.from) || payload.info.from.length === 0) {
    errors.push('Missing or empty payload.info.from array');
  }

  // Required: payload.dbName must be a string
  if (!payload.dbName || typeof payload.dbName !== 'string') {
    errors.push('Missing or invalid payload.dbName');
  }

  // Required: originalReceiver or orginalReceiver (typo variant) must exist
  const hasOriginalReceiver = payload.originalReceiver && typeof payload.originalReceiver === 'string';
  const hasOrginalReceiver = payload.orginalReceiver && typeof payload.orginalReceiver === 'string';
  if (!hasOriginalReceiver && !hasOrginalReceiver) {
    errors.push('Missing or invalid payload.originalReceiver/orginalReceiver');
  }

  // Warning: missing subject (non-critical)
  if (!Array.isArray(payload.info?.subject) || payload.info.subject.length === 0) {
    warnings.push('Missing or empty payload.info.subject array');
  }

  // Warning: missing body (non-critical)
  if (!payload.body || typeof payload.body !== 'string') {
    warnings.push('Missing or invalid payload.body');
  }

  // Warning: attachments should be an array
  if (payload.attachments !== undefined && !Array.isArray(payload.attachments)) {
    warnings.push('payload.attachments is not an array');
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings
  };
}

module.exports = {
  extractEmail,
  logEmailProcessing,
  safeArrayAccess,
  safeGet,
  safeSplit,
  validateEmailPayload
};

