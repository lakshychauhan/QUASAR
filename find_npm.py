import os
import shutil

print("PATH:")
for p in os.environ.get('PATH', '').split(os.pathpath if hasattr(os, 'pathpath') else ';'):
    print("  ", p)

print("npm:", shutil.which('npm'))
print("node:", shutil.which('node'))
