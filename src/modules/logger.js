const LOG_LEVELS = {
  DEBUG: 0,
  INFO: 1,
  WARN: 2,
  ERROR: 3,
};

let CURRENT_LEVEL = LOG_LEVELS.DEBUG;

function formatMessage(level, message, data) {
  const timestamp = new Date().toISOString();
  const prefix = `[${level} ${timestamp}]`;
  if (data !== undefined) {
    return [prefix, message, data];
  }
  return [prefix, message];
}

export const logger = {
  debug(message, data) {
    if (CURRENT_LEVEL <= LOG_LEVELS.DEBUG) {
      console.debug(...formatMessage('DEBUG', message, data));
    }
  },

  info(message, data) {
    if (CURRENT_LEVEL <= LOG_LEVELS.INFO) {
      console.info(...formatMessage('INFO', message, data));
    }
  },

  warn(message, data) {
    if (CURRENT_LEVEL <= LOG_LEVELS.WARN) {
      console.warn(...formatMessage('WARN', message, data));
    }
  },

  error(message, error) {
    if (CURRENT_LEVEL <= LOG_LEVELS.ERROR) {
      const errorData =
        error instanceof Error ? { message: error.message, stack: error.stack } : error;
      console.error(...formatMessage('ERROR', message, errorData));
    }
  },

  setLevel(level) {
    if (LOG_LEVELS[level] !== undefined) {
      CURRENT_LEVEL = LOG_LEVELS[level];
    }
  },
};

export default logger;
