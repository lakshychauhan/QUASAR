import sqlite3
import os
import json
import urllib.request

db_path = os.path.join(os.path.dirname(__file__), 'backend/quasar.db')
print("Connecting to:", os.path.abspath(db_path))
conn = sqlite3.connect(db_path)
c = conn.cursor()

test_user_id = 'test-reset-user-123'
test_user_email = 'googlereset@example.com'

# Clean up
c.execute("DELETE FROM users WHERE id = ?", (test_user_id,))
conn.commit()

# Insert test user
c.execute("""
  INSERT INTO users (id, name, email, phone, password, googleId, token, provider, createdAt)
  VALUES (?, ?, ?, ?, NULL, 'google-oauth-id-123', 'test-google-user-token', 'google', ?)
""", (test_user_id, "Google User Reset Test", test_user_email, "+919999999999", "2026-06-16T12:00:00Z"))
conn.commit()

print("Test user inserted.")

baseUrl = 'http://localhost:3000'

try:
    # 1. Forgot password request
    print("\n--- Test 1: POST /api/auth/forgot-password ---")
    data = json.dumps({'email': test_user_email}).encode('utf-8')
    req = urllib.request.Request(f"{baseUrl}/api/auth/forgot-password", data=data, headers={'Content-Type': 'application/json', 'Origin': 'http://localhost:3000', 'Referer': 'http://localhost:3000/'}, method='POST')
    with urllib.request.urlopen(req) as response:
        res_body = json.loads(response.read().decode())
        print("Status Code:", response.status)
        print("Response:", res_body)

    # Get OTP from DB
    c.execute("SELECT resetToken, resetTokenExpires FROM users WHERE id = ?", (test_user_id,))
    row = c.fetchone()
    otp = row[0]
    expires = row[1]
    print("OTP Code in DB:", otp)

    if not otp:
        raise Exception("OTP not generated in DB!")

    # 2. Reset password request
    print("\n--- Test 2: POST /api/auth/reset-password ---")
    new_pass = 'newsuperpassword123'
    data = json.dumps({'email': test_user_email, 'otp': otp, 'password': new_pass}).encode('utf-8')
    req = urllib.request.Request(f"{baseUrl}/api/auth/reset-password", data=data, headers={'Content-Type': 'application/json', 'Origin': 'http://localhost:3000', 'Referer': 'http://localhost:3000/'}, method='POST')
    with urllib.request.urlopen(req) as response:
        res_body = json.loads(response.read().decode())
        print("Status Code:", response.status)
        print("Response:", res_body)

    # Verify password hash exists
    c.execute("SELECT password, resetToken FROM users WHERE id = ?", (test_user_id,))
    row = c.fetchone()
    pass_hash = row[0]
    token = row[1]
    print("Password Hash in DB:", pass_hash)
    if not pass_hash or token is not None:
         raise Exception("Password hash empty or OTP not cleared!")

    # 3. Login verification
    print("\n--- Test 3: POST /api/auth/login ---")
    data = json.dumps({'email': test_user_email, 'password': new_pass}).encode('utf-8')
    req = urllib.request.Request(f"{baseUrl}/api/auth/login", data=data, headers={'Content-Type': 'application/json', 'Origin': 'http://localhost:3000', 'Referer': 'http://localhost:3000/'}, method='POST')
    with urllib.request.urlopen(req) as response:
        res_body = json.loads(response.read().decode())
        print("Status Code:", response.status)
        print("Response:", res_body)

    print("\nALL PASS! Verification flow completed successfully.")
except Exception as e:
    print("FAIL:", e)
finally:
    c.execute("DELETE FROM users WHERE id = ?", (test_user_id,))
    conn.commit()
    conn.close()
