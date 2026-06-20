const db = require('../database');

function userAuth(req, res, next) {
  const token = req.headers['x-user-token'];
  if (!token) return res.status(401).json({ success: false, message: 'Please login to continue' });
  
  const user = db.prepare('SELECT * FROM users WHERE token = ?').get(token);
  if (!user) return res.status(401).json({ success: false, message: 'Session expired. Please login again.' });
  
  // Check if the session token has expired
  if (user.tokenExpiresAt && Date.now() > user.tokenExpiresAt) {
    // Clear the expired token from the database
    db.prepare('UPDATE users SET token = NULL, tokenExpiresAt = NULL WHERE id = ?').run(user.id);
    return res.status(401).json({ success: false, message: 'Session expired. Please login again.' });
  }
  
  req.user = user;
  next();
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
