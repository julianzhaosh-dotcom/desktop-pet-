import os, zipfile
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
skip = {'node_modules', 'dist', 'dist-out', '.git', 'v3-wip', 'v4-wip'}
out = os.path.join(root, 'dist-out', 'AI-Desktop-Pet-source.zip')
os.makedirs(os.path.dirname(out), exist_ok=True)
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    for d, dirs, files in os.walk(root):
        dirs[:] = [x for x in dirs if x not in skip and not x.startswith('.')]
        for f in files:
            p = os.path.join(d, f)
            z.write(p, os.path.join('ai-desktop-pet', os.path.relpath(p, root)))
print('wrote', out)
