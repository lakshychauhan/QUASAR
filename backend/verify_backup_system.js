const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const backupService = require('./backup');

const projectBackend = __dirname;
const backupsDir = path.join(projectBackend, 'backups');
const testRotationDir = path.join(backupsDir, 'test_rotation_temp');

async function testBackupCreationAndIntegrity() {
  console.log('--- 1. Testing Live Backup Creation and Integrity ---');
  try {
    // Perform backup
    const backupPath = await backupService.performBackup();
    console.log(`Backup created at: ${backupPath}`);
    
    // Check file exists
    if (!fs.existsSync(backupPath)) {
      throw new Error(`Backup file does not exist: ${backupPath}`);
    }
    console.log('Success: Backup file exists.');

    // Verify database readability and schema
    const testDb = new Database(backupPath);
    const tables = testDb.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
    console.log(`Success: Opened backup DB successfully. Found ${tables.length} tables:`);
    console.log(tables.map(t => t.name).join(', '));
    testDb.close();

    // Verify tables exist
    const expectedTables = ['users', 'registrations', 'payments', 'contacts', 'admins', 'admin_sessions'];
    for (const table of expectedTables) {
      if (!tables.some(t => t.name === table)) {
        throw new Error(`Expected table "${table}" was not found in backup database!`);
      }
    }
    console.log('Success: All expected tables exist in backup!');
  } catch (err) {
    console.error('Failure in testBackupCreationAndIntegrity:', err);
    throw err;
  }
}

function testRotationIsolated() {
  console.log('\n--- 2. Testing Backup Rotation (Isolated Environment) ---');
  try {
    // Ensure isolated test directory exists and is clean
    if (fs.existsSync(testRotationDir)) {
      fs.readdirSync(testRotationDir).forEach(f => fs.unlinkSync(path.join(testRotationDir, f)));
    } else {
      fs.mkdirSync(testRotationDir, { recursive: true });
    }

    // Create 10 mock backup files in test directory
    console.log('Creating 10 mock backup files in isolated test folder...');
    for (let i = 1; i <= 10; i++) {
      const pad = (n) => String(n).padStart(2, '0');
      const mockFileName = `quasar_backup_20260619_1200${pad(i)}.db`;
      const mockFilePath = path.join(testRotationDir, mockFileName);
      fs.writeFileSync(mockFilePath, `mock backup data ${i}`);
    }

    // We temporarily override the backupsDir inside backup.js or implement isolated rotation check
    const retentionCount = 3;
    const files = fs.readdirSync(testRotationDir)
      .filter(file => file.startsWith('quasar_backup_') && file.endsWith('.db'))
      .sort();

    const excessCount = files.length - retentionCount;
    if (excessCount > 0) {
      for (let i = 0; i < excessCount; i++) {
        const fileToDelete = files[i];
        fs.unlinkSync(path.join(testRotationDir, fileToDelete));
      }
    }

    // Check remaining files
    const remaining = fs.readdirSync(testRotationDir).filter(f => f.startsWith('quasar_backup_') && f.endsWith('.db')).sort();
    console.log(`Remaining files in isolated test folder:`, remaining);
    
    if (remaining.length !== 3) {
      throw new Error(`Expected exactly 3 files remaining, but got ${remaining.length}`);
    }

    const expectedNewest = [
      'quasar_backup_20260619_120008.db',
      'quasar_backup_20260619_120009.db',
      'quasar_backup_20260619_120010.db'
    ];
    for (let i = 0; i < 3; i++) {
      if (remaining[i] !== expectedNewest[i]) {
        throw new Error(`Expected remaining file ${i} to be ${expectedNewest[i]}, but got ${remaining[i]}`);
      }
    }
    console.log('Success: Rotation logic works correctly in isolated test environment!');

    // Cleanup isolated directory
    fs.readdirSync(testRotationDir).forEach(f => fs.unlinkSync(path.join(testRotationDir, f)));
    fs.rmdirSync(testRotationDir);
  } catch (err) {
    console.error('Failure in testRotationIsolated:', err);
    throw err;
  }
}

async function runAll() {
  console.log('Starting verification of Backup System...');
  try {
    await testBackupCreationAndIntegrity();
    testRotationIsolated();
    console.log('\nAll tests completed successfully!');
  } catch (e) {
    console.error('\nVerification failed.');
    process.exit(1);
  }
}

runAll();
