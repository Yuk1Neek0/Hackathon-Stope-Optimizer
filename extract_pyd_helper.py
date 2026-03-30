import sys, glob, zipfile, shutil, os

wheels_dir = sys.argv[1]
dest = sys.argv[2]

# Find cp311 wheel
matches = glob.glob(os.path.join(wheels_dir, 'rust_core-*-cp311-*.whl'))
if not matches:
    print('ERROR: No cp311 wheel found in', wheels_dir)
    sys.exit(1)

whl = matches[0]
print('Found wheel:', whl)

# Extract .pyd from wheel (it's a zip)
extract_dir = os.path.join(os.path.dirname(dest), 'whl_extract')
os.makedirs(extract_dir, exist_ok=True)
with zipfile.ZipFile(whl) as zf:
    for name in zf.namelist():
        if name.endswith('.pyd'):
            zf.extract(name, extract_dir)
            print('Extracted:', name)

# Find and copy .pyd to dest
pyds = glob.glob(os.path.join(extract_dir, '**', '*.pyd'), recursive=True)
if not pyds:
    print('ERROR: No .pyd found in wheel')
    shutil.rmtree(extract_dir, ignore_errors=True)
    sys.exit(1)

shutil.copy(pyds[0], dest)
shutil.rmtree(extract_dir, ignore_errors=True)
print('rust_core.pyd bundled to', dest)
