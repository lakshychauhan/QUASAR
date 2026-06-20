const fs = require('fs');
const path = require('path');

const projectRoot = path.join(__dirname, '..');
const scriptsDir = path.join(projectRoot, 'scripts');

const relocatedFiles = [
  'check_dir.py',
  'find_npm.py',
  'git_search.py',
  'run_server.py',
  'server.py',
  'test_forgot.py',
  'verify_lockout.py',
  'verify_login_redirect.py',
  'verify_reset.py'
];

console.log('--- 1. Checking Root Directory for Relocated Files ---');
relocatedFiles.forEach(file => {
  const rootPath = path.join(projectRoot, file);
  if (fs.existsSync(rootPath)) {
    console.log(`Warning: ${file} still exists in root. Attempting cleanup...`);
    try {
      fs.unlinkSync(rootPath);
      console.log(`Successfully deleted ${file} from root.`);
    } catch (e) {
      console.error(`Failed to delete ${file} from root:`, e);
    }
  } else {
    console.log(`Success: ${file} is absent from root.`);
  }
});

console.log('\n--- 2. Checking Scripts Directory for Relocated Files ---');
relocatedFiles.forEach(file => {
  const scriptPath = path.join(scriptsDir, file);
  if (fs.existsSync(scriptPath)) {
    console.log(`Success: ${file} is present in scripts/.`);
  } else {
    console.error(`Failure: ${file} is missing from scripts/.`);
    process.exit(1);
  }
});

console.log('\nAll scripts relocation checks completed successfully!');
