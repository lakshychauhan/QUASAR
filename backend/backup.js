const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const db = require('./database');
const logger = require('./logger');

const backupsDir = path.join(__dirname, 'backups');

/**
 * Clean up old backups keeping only the configured retention count.
 */
function rotateBackups() {
  try {
    const retentionCount = parseInt(process.env.BACKUP_RETENTION_COUNT, 10) || 7;
    if (!fs.existsSync(backupsDir)) return;

    const files = fs.readdirSync(backupsDir)
      .filter(file => file.startsWith('quasar_backup_') && file.endsWith('.db'))
      .sort(); // Alphabetical sort of YYYYMMDD_HHMMSS timestamp puts oldest first

    const excessCount = files.length - retentionCount;
    if (excessCount > 0) {
      logger.info(`[Backup] Retention limit exceeded (${files.length}/${retentionCount}). Cleaning up ${excessCount} old backup(s)...`);
      for (let i = 0; i < excessCount; i++) {
        const fileToDelete = files[i];
        const filePath = path.join(backupsDir, fileToDelete);
        fs.unlinkSync(filePath);
        logger.info(`[Backup] Purged old backup file: ${fileToDelete}`);
      }
    }
  } catch (err) {
    logger.error(`[Backup] Error during backup rotation: ${err.message}`, { error: err });
  }
}

/**
 * Execute the external script or command if configured in .env.
 * @param {string} backupFilePath 
 */
function executeUploadScript(backupFilePath) {
  const uploadScript = process.env.BACKUP_UPLOAD_SCRIPT;
  if (!uploadScript) return;

  // Split by spaces but respect quotes to handle command and argument parsing safely
  const parts = uploadScript.trim().match(/(?:[^\s"]+|"[^"]*")+/g) || [];
  if (parts.length === 0) return;

  const executable = parts[0].replace(/^"|"$/g, '');
  const args = parts.slice(1).map(arg => arg.replace(/^"|"$/g, '')).concat(backupFilePath);

  logger.info(`[Backup] Triggering post-backup script: ${executable} ${args.slice(0, -1).join(' ')} "${backupFilePath}"`);

  execFile(executable, args, (err, stdout, stderr) => {
    if (err) {
      logger.error(`[Backup] Post-backup script execution failed: ${err.message}`, {
        error: err,
        stderr: stderr?.trim()
      });
      return;
    }
    if (stdout?.trim()) {
      logger.info(`[Backup] Post-backup script output: ${stdout.trim()}`);
    }
  });
}

/**
 * Perform a live hot backup of the SQLite database.
 */
async function performBackup() {
  try {
    // Ensure backups directory exists
    if (!fs.existsSync(backupsDir)) {
      fs.mkdirSync(backupsDir, { recursive: true });
    }

    const now = new Date();
    const pad = (num) => String(num).padStart(2, '0');
    const timestamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_` +
                      `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    
    const backupFileName = `quasar_backup_${timestamp}.db`;
    const backupFilePath = path.join(backupsDir, backupFileName);

    logger.info(`[Backup] Starting hot database backup to ${backupFileName}...`);
    
    // safe hot backup using better-sqlite3 Promise API
    await db.backup(backupFilePath);
    
    logger.info(`[Backup] Hot backup completed successfully: ${backupFileName}`);
    
    // Rotate old backups to avoid disk space accumulation
    rotateBackups();

    // Trigger upload script if configured
    executeUploadScript(backupFilePath);

    return backupFilePath;
  } catch (err) {
    logger.error(`[Backup] Database backup failed: ${err.message}`, { error: err });
    throw err;
  }
}

/**
 * Initialize the backup scheduler.
 * Performs a startup backup and registers a periodic interval timer.
 */
function initBackupScheduler() {
  // Perform immediate backup on startup
  performBackup().catch(err => {
    logger.error(`[Backup] Initial startup database backup failed: ${err.message}`);
  });

  const intervalMs = parseInt(process.env.BACKUP_INTERVAL_MS, 10) || 86400000;
  
  // Prevent zero or negative interval infinite loops
  if (intervalMs <= 0) {
    logger.warn(`[Backup] Invalid BACKUP_INTERVAL_MS (${intervalMs}). Automated backups disabled.`);
    return;
  }

  setInterval(async () => {
    logger.info('[Backup] Running scheduled database backup...');
    try {
      await performBackup();
    } catch (err) {
      // already logged in performBackup
    }
  }, intervalMs);

  logger.info(`[Backup] Automated backups scheduled every ${intervalMs}ms (${(intervalMs / 3600000).toFixed(2)} hours).`);
}

module.exports = {
  performBackup,
  rotateBackups,
  initBackupScheduler
};
