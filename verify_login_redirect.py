import sqlite3
import os
import json
import urllib.request
import urllib.error

db_path = os.path.join(os.path.dirname(__file__), 'backend/quasar.db')
print("Connecting to database at:", os.path.abspath(db_path))
conn = sqlite3.connect(db_path)
c = conn.cursor()

test_user_id = 'test-redirect-user-999'
test_user_email = 'googleredirect@example.com'

# Clean up any existing test user
c.execute("DELETE FROM users WHERE id = ?", (test_user_id,))
conn.commit()

# Insert test user registered via Google with NULL password
c.execute("""
  INSERT INTO users (id, name, email, phone, password, googleId, token, provider, createdAt)
  VALUES (?, ?, ?, ?, NULL, 'google-oauth-id-999', 'test-google-redirect-token', 'google', ?)
""", (test_user_id, "Google Redirect User", test_user_email, "+918888888888", "2026-06-16T12:00:00Z"))
conn.commit()

print("Google sign-in user inserted (password = NULL).")

baseUrl = 'http://localhost:3000'

try:
    # 1. Attempt standard login with dummy password
    print("\n--- Test 1: POST /api/auth/login (Interception) ---")
    data = json.dumps({'email': test_user_email, 'password': 'some-random-password'}).encode('utf-8')
    req = urllib.request.Request(
        f"{baseUrl}/api/auth/login",
        data=data,
        headers={
            'Content-Type': 'application/json',
            'Origin': 'http://localhost:3000',
            'Referer': 'http://localhost:3000/'
        },
        method='POST'
    )
    
    try:
        with urllib.request.urlopen(req) as response:
            res_body = json.loads(response.read().decode())
            print("Unexpected success response:", res_body)
            raise Exception("Login succeeded, but should have been intercepted!")
    except urllib.error.HTTPError as e:
        status = e.code
        res_body = json.loads(e.read().decode())
        print("Status Code:", status)
        print("Response:", res_body)
        
        # Verify response matches the interception design
        if status != 401:
            raise Exception(f"Expected status 401, got {status}")
        if res_body.get('code') != 'PASSWORD_NOT_SET':
            raise Exception(f"Expected code 'PASSWORD_NOT_SET', got {res_body.get('code')}")
        if not res_body.get('message'):
            raise Exception("Expected a message guiding user to set password")
        print("Success: Login attempt was successfully intercepted!")

    # Check OTP generated in DB
    c.execute("SELECT resetToken, resetTokenExpires FROM users WHERE id = ?", (test_user_id,))
    row = c.fetchone()
    otp = row[0]
    expires = row[1]
    print("OTP Code in DB:", otp)
    
    if not otp or len(otp) != 6:
        raise Exception(f"OTP not generated correctly: {otp}")

    # 2. Reset password using the generated OTP
    print("\n--- Test 2: POST /api/auth/reset-password ---")
    new_pass = 'newsecurepassword123'
    data = json.dumps({'email': test_user_email, 'otp': otp, 'password': new_pass}).encode('utf-8')
    req = urllib.request.Request(
        f"{baseUrl}/api/auth/reset-password",
        data=data,
        headers={
            'Content-Type': 'application/json',
            'Origin': 'http://localhost:3000',
            'Referer': 'http://localhost:3000/'
        },
        method='POST'
    )
    with urllib.request.urlopen(req) as response:
        res_body = json.loads(response.read().decode())
        print("Status Code:", response.status)
        print("Response:", res_body)

    # 3. Standard login again with the newly set password
    print("\n--- Test 3: POST /api/auth/login (Success after password set) ---")
    data = json.dumps({'email': test_user_email, 'password': new_pass}).encode('utf-8')
    req = urllib.request.Request(
        f"{baseUrl}/api/auth/login",
        data=data,
        headers={
            'Content-Type': 'application/json',
            'Origin': 'http://localhost:3000',
            'Referer': 'http://localhost:3000/'
        },
        method='POST'
    )
    with urllib.request.urlopen(req) as response:
        res_body = json.loads(response.read().decode())
        print("Status Code:", response.status)
        print("Response:", res_body)
        if not res_body.get('success') or not res_body.get('token'):
            raise Exception("Login failed after password setup!")
        print("Success: User successfully logged in with the new password!")

    print("\nALL TESTS PASSED! Google user password interception works perfectly on the backend.")

except urllib.error.URLError as e:
    print("\nConnection error:", e)
    print("Please make sure the backend server is running on http://localhost:3000")
except Exception as e:
    print("\nTEST FAILED:", e)
finally:
    c.execute("DELETE FROM users WHERE id = ?", (test_user_id,))
    conn.commit()
    conn.close()
