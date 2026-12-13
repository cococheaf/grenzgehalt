"""Generate local wage tariffs from pinned official ESTV datasets.
The input is a public dataset, not executable code. No filesystem extraction.
"""
from pathlib import Path
import argparse
import base64
import collections
import gzip
import hashlib
import json
import re
import zipfile
from urllib.request import Request, urlopen

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--year', type=int, choices=[2026, 2027])
args = parser.parse_args()


def checked_archive(path, metadata):
    if not path.exists():
        request = Request(metadata['source'], headers={
            'User-Agent': 'Grenzgehalt/4.26 (https://github.com/cococheaf/grenzgehalt)',
            'Referer': 'https://www.estv.admin.ch/de/quellensteuertarife-import-in-lohnbuchhaltungssysteme',
        })
        with urlopen(request, timeout=60) as response:
            data = response.read(25_000_001)
        if hashlib.sha256(data).hexdigest() != metadata['sha256']:
            raise ValueError('ESTV-Download weicht von der geprüften SHA256-Prüfsumme ab.')
        path.write_bytes(data)
    if hashlib.sha256(path.read_bytes()).hexdigest() != metadata['sha256']:
        raise ValueError('Lokale ESTV-Datei weicht von der geprüften SHA256-Prüfsumme ab.')
    return zipfile.ZipFile(path)


def compact_tariff(lines, year, expected_canton=None):
    canton = lines[0][2:4]
    assert expected_canton is None or canton == expected_canton, canton
    assert lines[0][:2] == '00' and re.fullmatch(r'\d{8}', lines[0][19:27])
    tables = collections.defaultdict(list)
    previous = {}
    raw_count = 0
    for line in lines[1:]:
        if line[:2] != '06':
            continue
        code = line[6:16].strip()
        if not re.fullmatch('[ABCH][0-9][NY]', code):
            continue
        assert line[2:4] == '01' and line[4:6] == canton and line[16:24] == f'{year}0101', line
        start = int(line[24:33])
        step = int(line[33:42])
        minimum = int(line[45:54])
        rate = int(line[54:59])
        raw_count += 1
        assert rate <= 10000 and step > 0
        if code in previous:
            assert start > previous[code][0], (canton, code, start)
        else:
            assert start in [0, 100], (canton, code, start)
        previous[code] = (start, start + step)
        row = [start, rate, minimum]
        if not tables[code] or tables[code][-1][1:] != row[1:]:
            tables[code].append(row)
    assert 'A0N' in tables or 'A0Y' in tables, canton
    maximum = {code: end for code, (start, end) in previous.items()}
    assert all(end >= 10000000 for end in maximum.values()), canton
    data = {'canton': canton, 'created': lines[0][19:27], 'year': year, 'max': maximum, 'tables': tables}
    packed = base64.b64encode(gzip.compress(json.dumps(data, separators=(',', ':')).encode(), mtime=0)).decode()
    manifest_name = 'source.json' if year == 2026 else f'source-{year}.json'
    text = f'// Gzip + base64; generated from official ESTV wage tariffs. See docs/swiss/{manifest_name}.\nexport default ' + json.dumps(packed) + ';\n'
    details = {'source_records': raw_count, 'tariffs': len(tables), 'compressed_rows': sum(len(t) for t in tables.values()), 'created': data['created'], 'bytes': len(text.encode())}
    return canton, text, details


# Validate all input archives before replacing any module or manifest.
outputs = {}
manifests = {}
for year in ([args.year] if args.year else [2026, 2027]):
    manifest = root / 'docs/swiss' / ('source.json' if year == 2026 else f'source-{year}.json')
    metadata = json.loads(manifest.read_text())
    assert metadata['year'] == year
    sources = [(None, metadata)] if year == 2026 else list(metadata['cantons'].items())
    for expected_canton, source in sources:
        name = f'tariffs-{year}-source.zip' if year == 2026 else f'tar{str(year)[-2:]}{expected_canton.lower()}.zip'
        with checked_archive(root / 'docs/swiss' / name, source) as archive:
            assert expected_canton is None or len(archive.namelist()) == 1
            for entry in sorted(archive.namelist()):
                assert re.fullmatch(f'tar{str(year)[-2:]}[a-z]{{2}}\\.txt', entry), entry
                lines = archive.read(entry).decode('ascii').splitlines()
                canton, text, details = compact_tariff(lines, year, expected_canton)
                prefix = '' if year == 2026 else f'{year}-'
                outputs[root / 'dist/assets' / f'ch-tariffs-{prefix}{canton.lower()}.mjs'] = text
                metadata['cantons'][canton] = details if year == 2026 else {**source, **details}
    manifests[manifest] = json.dumps(metadata, indent=2) + '\n'
for path, text in {**outputs, **manifests}.items():
    temporary = path.with_name(path.name + '.tmp')
    temporary.write_text(text)
    temporary.replace(path)
print(json.dumps({'tariff_modules': len(outputs), 'bytes_total': sum(len(text.encode()) for text in outputs.values())}))
