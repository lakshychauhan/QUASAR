import shutil
import os

node_path = shutil.which('node')
print("NODE PATH:", node_path)

# If not found, look in common installation paths
if not node_path:
    common_paths = [
        r"C:\Program Files\nodejs\node.exe",
        r"C:\Program Files (x86)\nodejs\node.exe",
        os.path.expandvars(r"%APPDATA%\npm\node.exe"),
        os.path.expandvars(r"%USERPROFILE%\AppData\Local\nvs\default\node.exe"),
    ]
    for path in common_paths:
        if os.path.exists(path):
            print("FOUND IN COMMON PATH:", path)
            break
