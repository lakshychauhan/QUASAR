const cache = require('./cache');
const db = require('./database');

async function testCaching() {
  console.log('--- 1. Testing Cache Operations ---');
  
  // Set value in cache
  const key = 'test_key';
  const val = { stats: 'some stats' };
  cache.set(key, val, 1000); // 1s TTL
  
  // Get from cache immediately
  const fetchedVal = cache.get(key);
  if (JSON.stringify(fetchedVal) !== JSON.stringify(val)) {
    console.error('Failure: Cache get did not match set!');
    process.exit(1);
  }
  console.log('Success: Cache set and get matched immediately.');

  // Wait 1.1s for expiration
  console.log('Waiting for TTL expiry (1.1 seconds)...');
  await new Promise(resolve => setTimeout(resolve, 1100));

  const expiredVal = cache.get(key);
  if (expiredVal !== null) {
    console.error('Failure: Cache did not expire after TTL!');
    process.exit(1);
  }
  console.log('Success: Cache correctly expired after TTL.');
}

function testInvalidation() {
  console.log('\n--- 2. Testing Invalidation ---');
  
  const key = 'stats';
  const val = { totalUsers: 42 };
  cache.set(key, val, 30000);

  if (cache.get(key) === null) {
    console.error('Failure: Cache key not set!');
    process.exit(1);
  }
  console.log('Success: Cache stats key is active.');

  // Simulate invalidation (similar to what our routes call)
  console.log('Invalidating cache...');
  cache.delete(key);

  if (cache.get(key) !== null) {
    console.error('Failure: Cache not deleted after invalidation!');
    process.exit(1);
  }
  console.log('Success: Cache correctly deleted (invalidated).');
}

async function runAll() {
  try {
    await testCaching();
    testInvalidation();
    console.log('\nAll caching tests completed successfully!');
  } catch (e) {
    console.error('Error during caching tests:', e);
    process.exit(1);
  }
}

runAll();
