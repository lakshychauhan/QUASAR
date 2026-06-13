import subprocess
import os

try:
    # Check the git log of public/cinematic.js to see where scrollIntoView was modified
    cmd = ["git", "log", "-S", "scrollIntoView", "-p", "public/cinematic.js"]
    output = subprocess.check_output(cmd, stderr=subprocess.STDOUT)
    with open("git_output.txt", "w", encoding="utf-8") as f:
        f.write(output.decode("utf-8", errors="ignore"))
    print("Success: git_output.txt written")
except Exception as e:
    with open("git_output.txt", "w", encoding="utf-8") as f:
        f.write(f"Error running git log: {e}")
    print("Failed")
