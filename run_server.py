import subprocess
import os
import time

print("Starting npm start process...")
p = subprocess.Popen(
    ["npm", "start"],
    cwd=r"c:\Users\laksh\.gemini\antigravity\quasar2026",
    stdout=subprocess.PIPE,
    stderr=subprocess.PIPE,
    shell=True,
    text=True
)

# Wait a few seconds to see if it starts or exits early
time.sleep(3)

# Check if process is still running
poll = p.poll()
if poll is not None:
    stdout, stderr = p.communicate()
    print("Process exited with code:", poll)
    print("STDOUT:", stdout)
    print("STDERR:", stderr)
else:
    print("Process is running in the background with PID:", p.pid)
    # Read whatever stdout is available so far non-blocking
    # To read from pipes without blocking we can do:
    import select
    # On Windows select only works on sockets. Let's do a non-blocking check on stdout:
    # Actually, we can just print that it is running.
