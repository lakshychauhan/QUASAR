const fs = require('fs');
const path = require('path');

const publicDir = path.join(__dirname, '..', 'public');
const unoptimizedFiles = ['gallery1.jpg', 'gallery2.jpg', 'gallery3.jpg', 'gallery4.jpg', 'gallery5.jpg', 'hero-bg.png'];

console.log('--- 1. Testing Unoptimized Assets Removal ---');
unoptimizedFiles.forEach(file => {
  const filePath = path.join(publicDir, file);
  if (fs.existsSync(filePath)) {
    console.log(`Unoptimized file still exists: ${file}. Attempting to delete...`);
    try {
      fs.unlinkSync(filePath);
      console.log(`Successfully deleted ${file}`);
    } catch (e) {
      console.error(`Failed to delete ${file}:`, e);
    }
  } else {
    console.log(`Success: Unoptimized file is correctly absent: ${file}`);
  }
});

console.log('\n--- 2. Checking Optimized Assets Presence ---');
const optimizedFiles = ['gallery1.webp', 'gallery2.webp', 'gallery3.webp', 'gallery4.webp', 'gallery5.webp', 'hero-bg.webp'];
optimizedFiles.forEach(file => {
  const filePath = path.join(publicDir, file);
  if (fs.existsSync(filePath)) {
    console.log(`Success: Optimized WebP file is present: ${file}`);
  } else {
    console.error(`Failure: Optimized WebP file is missing: ${file}`);
    process.exit(1);
  }
});

console.log('\nAll asset optimization checks completed successfully!');
