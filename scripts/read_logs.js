const fs = require('fs');
const path = require('path');

const transcriptPath = 'C:\\Users\\laksh\\.gemini\\antigravity-ide\\brain\\88be4bdd-f3ee-4244-abda-28063b065d1d\\.system_generated\\logs\\transcript.jsonl';

try {
  const content = fs.readFileSync(transcriptPath, 'utf8');
  const lines = content.split('\n');
  for (const line of lines) {
    if (!line.trim()) continue;
    const obj = JSON.parse(line);
    // Look for browser subagent step output or logs
    if (obj.content && obj.content.includes('clerk_flow_debug')) {
      console.log('--- FOUND CLERK FLOW DEBUG SUBAGENT STEP ---');
      console.log(obj.content);
    }
    if (obj.content && obj.content.includes('auth_load_path_test')) {
      console.log('--- FOUND PATH TEST SUBAGENT STEP ---');
      console.log(obj.content);
    }
  }
} catch (err) {
  console.error('Error reading transcript:', err);
}
