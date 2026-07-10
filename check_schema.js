const Database = require('better-sqlite3');
const path = require('path');
const os = require('os');

const dbPath = path.join(os.homedir(), '.quasar', 'quasar.db');
console.log('DB Path:', dbPath);

const db = new Database(dbPath);
const info = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get();
console.log('Users table schema:');
console.log(info.sql);

// Also check columns
const cols = db.pragma('table_info(users)');
console.log('\nColumns:');
cols.forEach(c => console.log(`  ${c.name} | ${c.type} | notnull=${c.notnull} | default=${c.dflt_value}`));

db.close();
