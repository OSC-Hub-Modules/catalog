import hashlib
import io
import json
import os
import re
import struct
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen


def read_package(data):
    stream = io.BytesIO(data)
    magic, version, _, count = struct.unpack('<4sHHI', stream.read(12))
    if magic != b'HUBM' or version != 1 or count > 10000:
        raise ValueError('Unsupported module package')
    index = []
    for _ in range(count):
        (size,) = struct.unpack('<H', stream.read(2))
        name = stream.read(size).decode('utf-8')
        offset, length = struct.unpack('<QQ', stream.read(16))
        index.append((name, offset, length))
    end = stream.tell()
    entries = {}
    for name, offset, length in index:
        if offset < end or offset + length > len(data) or name in entries:
            raise ValueError('Invalid module index')
        entries[name] = data[offset:offset + length]
    return entries


def read_url(url, headers=None, limit=100 * 1024 * 1024):
    with urlopen(Request(url, headers=headers or {}), timeout=30) as response:
        data = response.read(limit + 1)
    if len(data) > limit:
        raise ValueError('Download too large')
    return data


def refresh_module(module_id, entry, headers):
    repo = 'OSC-Hub-Modules/' + module_id
    if entry['repo'] != repo or not re.fullmatch(r'[a-z0-9-]+', module_id):
        raise ValueError('Unexpected module repository')
    release = json.loads(read_url(f'https://api.github.com/repos/{repo}/releases/latest', headers, 1024 * 1024))
    tag = release['tag_name']
    tag_version = tag.removeprefix('v')
    if not re.fullmatch(r'\d+\.\d+\.\d+', tag_version):
        raise ValueError(f'Unsupported release tag {tag}')
    name = f'{module_id}.hubmodule'
    url = f'https://github.com/{repo}/releases/download/{quote(tag, safe="")}/{name}'
    asset = next(asset for asset in release['assets'] if asset['name'] == name)
    if asset['browser_download_url'] != url or asset['state'] != 'uploaded':
        raise ValueError('Unexpected download URL')
    remote_digest = asset.get('digest')
    if (url == entry['url'] and tag_version == entry['version'] and remote_digest
            and remote_digest == 'sha256:' + entry.get('assetSha256', '')):
        return False
    package = read_url(url)
    digest = hashlib.sha256(package).hexdigest()
    if remote_digest and remote_digest != f'sha256:{digest}':
        raise ValueError('Package hash does not match the release')
    files = read_package(package)
    manifest = json.loads(files['__manifest.json'])
    if manifest['moduleId'] != module_id or manifest['version'] != tag_version:
        raise ValueError('Module manifest does not match the release')
    dll_hash = hashlib.sha256(files[manifest['assemblyFile']]).hexdigest()
    if dll_hash != manifest['sha256'].lower():
        raise ValueError('Assembly hash does not match the manifest')
    updated = dict(version=tag_version, url=url, sha256=dll_hash, assetSha256=digest, publishedAt=release['published_at'][:10])
    changed = any(entry.get(key) != value for key, value in updated.items())
    entry.update(updated)
    return changed


def main():
    path = Path(__file__).resolve().parents[1] / 'docs' / 'modules.json'
    catalog = json.loads(path.read_text(encoding='utf-8-sig'))
    headers = {'Accept': 'application/vnd.github+json'}
    if token := os.environ.get('GITHUB_TOKEN'):
        headers['Authorization'] = f'Bearer {token}'
    changed = False
    for module_id, entry in catalog.items():
        if entry.get('kind') == 'module':
            try:
                if refresh_module(module_id, entry, headers):
                    print(f'{module_id} -> {entry["version"]}')
                    changed = True
            except Exception as error:
                print(f'::warning::{module_id}: {error}')
    if changed:
        path.write_text(json.dumps(catalog, ensure_ascii=False, indent=4) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
