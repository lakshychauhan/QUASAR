import os

paths = [
    r"C:\Program Files\nodejs",
    r"C:\Program Files (x86)\nodejs",
    os.path.expandvars(r"%APPDATA%\npm"),
]

for p in paths:
    exists = os.path.exists(p)
    print(f"Path: {p}, Exists: {exists}")
    if exists:
        try:
            print("Contents:", os.listdir(p))
        except Exception as e:
            print("Error listing:", e)
