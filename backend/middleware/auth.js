const db = require('../database');
const logger = require('../logger');

const { getAuth } = require('@clerk/express');
const { v4: uuidv4 } = require('uuid');

async function userAuth(req, res, next) {
  // Test mode mock bypass
  if (process.env.NODE_ENV === 'test') {
    const testToken = req.headers['x-user-token'] || req.headers['authorization']?.replace('Bearer ', '');
    if (!testToken) {
      return res.status(401).json({ success: false, message: 'Please login to continue' });
    }
    
    let user = db.prepare('SELECT * FROM users WHERE clerkId = ? OR id = ?').get(testToken, testToken);
    if (!user) {
      const id = testToken.startsWith('user_') ? testToken : `user_${testToken}`;
      const email = `${testToken}@example.com`;
      const name = `Test User ${testToken}`;
      const createdAt = new Date().toISOString();
      db.prepare(`
        INSERT INTO users (id, clerkId, name, email, phone, provider, createdAt)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(id, testToken, name, email, '+919876543210', 'test', createdAt);
      user = db.prepare('SELECT * FROM users WHERE clerkId = ?').get(testToken);
    }
    req.user = user;
    return next();
  }

  try {
    const auth = getAuth(req);
    if (!auth.userId) {
      return res.status(401).json({ success: false, message: 'Please login to continue' });
    }
    
    let user = db.prepare('SELECT * FROM users WHERE clerkId = ?').get(auth.userId);
    
    if (!user) {
      const { clerkClient } = require('@clerk/express');
      const clerkUser = await clerkClient.users.getUser(auth.userId);
      const email = clerkUser.emailAddresses[0]?.emailAddress;
      const name = [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(' ') || 'User';
      const phone = clerkUser.phoneNumbers[0]?.phoneNumber || null;
      
      const newUserId = uuidv4();
      const createdAt = new Date().toISOString();
      
      // Check if user already exists with the same email
      const existingUser = db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(email);
      if (existingUser) {
        db.prepare('UPDATE users SET clerkId = ? WHERE id = ?').run(auth.userId, existingUser.id);
        user = db.prepare('SELECT * FROM users WHERE id = ?').get(existingUser.id);
      } else {
        db.prepare(`
          INSERT INTO users (id, clerkId, name, email, phone, provider, createdAt)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(newUserId, auth.userId, name, email, phone, 'clerk', createdAt);
        user = db.prepare('SELECT * FROM users WHERE id = ?').get(newUserId);
      }
    }
    
    req.user = user;
    next();
  } catch (error) {
    logger.error('[Auth Middleware] Clerk auth error:', error);
    return res.status(401).json({ success: false, message: 'Invalid or expired session. Please login again.' });
  }
}

function adminAuth(req, res, next) {
  const token = req.headers['x-admin-token'];
  if (!token) return res.status(401).json({ success: false, message: 'Unauthorized — no token provided' });

  const session = db.prepare('SELECT * FROM admin_sessions WHERE token = ?').get(token);
  if (!session) return res.status(401).json({ success: false, message: 'Invalid token — please login again' });

  // Check expiry
  if (Date.now() > session.expiresAt) {
    // Remove expired session
    db.prepare('DELETE FROM admin_sessions WHERE token = ?').run(token);
    return res.status(401).json({ success: false, message: 'Session expired — please login again' });
  }

  req.admin = { username: session.username, role: session.role };
  next();
}

module.exports = {
  userAuth,
  adminAuth
};
