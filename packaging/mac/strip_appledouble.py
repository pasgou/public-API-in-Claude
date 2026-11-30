"""Retire d'un paquet ``pkgbuild`` non signé les entrées AppleDouble (``._*``).

Quoi
----
Réécrit l'archive ``Payload``, la nomenclature ``Bom`` et le décompte de
``PackageInfo``, sans extraire les fichiers : propriétaires et droits restent ceux
fixés par ``pkgbuild``.

Pourquoi
--------
macOS pose ``com.apple.provenance`` sur les fichiers créés localement, un attribut
que ``xattr -c`` n'efface pas. ``pkgbuild`` le transforme en un fichier ``._*`` pour
chaque fichier installé. Cette réécriture doit précéder la signature du paquet.

Usage attendu
-------------
``python strip_appledouble.py <entrée.pkg> <sortie.pkg>``
"""

from __future__ import annotations

import gzip
import re
import subprocess
import sys
import tempfile
from pathlib import Path

CPIO_MAGIC = b"070707"
CPIO_HEADER_SIZE = 76
CPIO_TRAILER = b"TRAILER!!!"


def _is_appledouble(path: str) -> bool:
    """Indique si un chemin d'archive désigne un fichier AppleDouble."""
    return path.rsplit("/", 1)[-1].startswith("._")


def filter_cpio(archive: bytes) -> tuple[bytes, int]:
    """Retire les entrées AppleDouble d'une archive cpio au format ``odc``.

    Args:
        archive: Archive décompressée.

    Returns:
        L'archive filtrée et le nombre d'entrées retirées.

    Raises:
        ValueError: Si l'archive n'est pas au format attendu.
    """
    kept: list[bytes] = []
    removed = 0
    pos = 0
    while True:
        header = archive[pos:pos + CPIO_HEADER_SIZE]
        if header[:6] != CPIO_MAGIC:
            raise ValueError(f"Archive cpio inattendue à l'octet {pos}.")
        name_size = int(header[59:65], 8)
        file_size = int(header[65:76], 8)
        name_start = pos + CPIO_HEADER_SIZE
        name = archive[name_start:name_start + name_size - 1]
        end = name_start + name_size + file_size

        if name == CPIO_TRAILER:
            kept.append(archive[pos:end])
            return b"".join(kept), removed
        if _is_appledouble(name.decode("utf-8", errors="surrogateescape")):
            removed += 1
        else:
            kept.append(archive[pos:end])
        pos = end


def strip_package(source: Path, target: Path) -> int:
    """Produit une copie du paquet sans entrées AppleDouble.

    Args:
        source: Paquet ``pkgbuild`` non signé.
        target: Paquet à écrire.

    Returns:
        Le nombre d'entrées retirées.
    """
    with tempfile.TemporaryDirectory() as tmp:
        expanded = Path(tmp) / "expanded"
        subprocess.run(["pkgutil", "--expand", str(source), str(expanded)], check=True)

        payload = expanded / "Payload"
        archive, removed = filter_cpio(gzip.decompress(payload.read_bytes()))
        payload.write_bytes(gzip.compress(archive))

        bom = expanded / "Bom"
        listing = subprocess.run(["lsbom", str(bom)], check=True, capture_output=True, text=True).stdout
        lines = [l for l in listing.splitlines(keepends=True) if not _is_appledouble(l.split("\t")[0])]
        bom_list = Path(tmp) / "bom.txt"
        bom_list.write_text("".join(lines))
        bom.unlink()
        subprocess.run(["mkbom", "-i", str(bom_list), str(bom)], check=True)

        info = expanded / "PackageInfo"
        info.write_text(
            re.sub(r'numberOfFiles="\d+"', f'numberOfFiles="{len(lines)}"', info.read_text(), count=1)
        )
        target.unlink(missing_ok=True)
        subprocess.run(["pkgutil", "--flatten", str(expanded), str(target)], check=True)
    return removed


if __name__ == "__main__":
    count = strip_package(Path(sys.argv[1]), Path(sys.argv[2]))
    print(f"{count} entrées AppleDouble retirées du paquet.")
