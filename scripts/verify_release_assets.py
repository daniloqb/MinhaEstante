#!/usr/bin/env python3
"""Audit functional Release outputs; optionally inspect the actual AAB, not its filename."""
import argparse
import subprocess
import hashlib
import io
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile

ANDROID = "{http://schemas.android.com/apk/res/android}"
PACKAGE = "com.booknookapp"
SIGNER_SHA256 = "62FBC4A3F404CD84E85C3706F5574CB1EF4879020092F08AE2116847B261E3EF"


def require(value, message):
    if not value:
        raise SystemExit("ERRO de auditoria: " + message)


def fields(data):
    """Read protobuf wire fields used by AAPT2 Resources.proto XmlNode/Element/Attribute."""
    offset = 0
    def varint():
        nonlocal offset
        value = shift = 0
        while True:
            require(offset < len(data) and shift < 70, "protobuf inválido")
            byte = data[offset]; offset += 1
            value |= (byte & 127) << shift
            if byte < 128:
                return value
            shift += 7
    while offset < len(data):
        tag = varint(); kind = tag & 7
        if kind == 0:
            value = varint()
        elif kind == 2:
            length = varint(); end = offset + length
            require(end <= len(data), "protobuf truncado")
            value = data[offset:end]; offset = end
        elif kind in (1, 5):
            end = offset + (8 if kind == 1 else 4)
            require(end <= len(data), "protobuf truncado")
            value = data[offset:end]; offset = end
        else:
            raise SystemExit("ERRO: tipo protobuf não suportado")
        yield tag >> 3, value


def proto_xml(node):
    element = next(value for key, value in fields(node) if key == 1)
    values = list(fields(element))
    name = next(value.decode() for key, value in values if key == 3)
    result = ET.Element(name)
    for key, value in values:
        if key == 4:
            attr = dict(fields(value))
            namespace = attr.get(1, b"").decode()
            result.set(("{" + namespace + "}" if namespace else "") + attr[2].decode(), attr.get(3, b"").decode())
        elif key == 5 and any(k == 1 for k, _ in fields(value)):
            result.append(proto_xml(value))
    return result


def manifest_checks(root, code, name):
    require(root.tag == "manifest" and root.get("package") == PACKAGE, "applicationId incorreto")
    require(root.get(ANDROID + "versionCode") == code, "versionCode incorreto")
    require(root.get(ANDROID + "versionName") == name, "versionName incorreto")
    app = root.find("application")
    require(app is not None, "application ausente")
    require(app.get(ANDROID + "debuggable", "false") == "false", "release depurável")
    require(app.get(ANDROID + "usesCleartextTraffic") == "false", "cleartext habilitado")
    require(app.get(ANDROID + "allowBackup") == "false", "backup automático inesperado")
    require(app.get(ANDROID + "icon") is not None and app.get(ANDROID + "roundIcon") is not None, "ícones ausentes")
    services = [v for v in app.findall("service") if v.get(ANDROID + "name", "").endswith("AudiobookService")]
    require(len(services) == 1 and services[0].get(ANDROID + "foregroundServiceType") == "mediaPlayback", "serviço Media3 ausente")
    permissions = {v.get(ANDROID + "name") for v in root.findall("uses-permission")}
    require({"android.permission.FOREGROUND_SERVICE", "android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK", "android.permission.WAKE_LOCK"} <= permissions, "permissões de áudio ausentes")
    require(not permissions.intersection({"android.permission.MANAGE_EXTERNAL_STORAGE", "android.permission.READ_EXTERNAL_STORAGE", "android.permission.WRITE_EXTERNAL_STORAGE"}), "permissão ampla de armazenamento")
    require(not any("BackupZipProof" in v.get(ANDROID + "name", "") for v in app), "Activity diagnóstica no release")


def icon_checks(archive, prefix):
    # AAPT2 may rewrite/compress PNGs. Compare RGBA pixels, not encoded bytes.
    from PIL import Image
    resources = Path(__file__).resolve().parent.parent / "android/app/src/main/res"
    def pixels(image):
        return [pixel if pixel[3] else (0, 0, 0, 0) for pixel in image.convert("RGBA").getdata()]
    count = 0
    for entry in archive.namelist():
        match = re.fullmatch(re.escape(prefix) + r"(mipmap-(?:mdpi|hdpi|xhdpi|xxhdpi|xxxhdpi))(?:-v[0-9]+)?/(ic_launcher(?:_round|_foreground)?\.png)", entry)
        if match:
            with Image.open(io.BytesIO(archive.read(entry))) as compiled, Image.open(resources / match[1] / match[2]) as source:
                require(compiled.size == source.size and pixels(compiled) == pixels(source), "pixels do ícone oficial divergentes")
            count += 1
    require(count == 15, "ícones oficiais incompletos")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("assets", type=Path)
    parser.add_argument("build", type=Path)
    parser.add_argument("--version-code", required=True)
    parser.add_argument("--version-name", required=True)
    parser.add_argument("--aab", type=Path)
    args = parser.parse_args()
    assets, build = args.assets, args.build
    code, name = args.version_code, args.version_name
    manifest = build / "intermediates/merged_manifest/release/processReleaseMainManifest/AndroidManifest.xml"
    manifest_checks(ET.parse(manifest).getroot(), code, name)
    config = (build / "generated/source/buildConfig/release/com/booknookapp/BuildConfig.java").read_text()
    for flag in ("BACKUP_ENABLED", "AUDIOBOOK_ENABLED"):
        require(re.search(r"boolean " + flag + r" = true;", config), flag + " desabilitado")
    require("Boolean.parseBoolean" not in config and "DEBUG = false" in config, "DEBUG inesperado")
    runtime = json.loads((assets / "backup-runtime-build.json").read_text())
    require(runtime == {"applicationId": PACKAGE, "isolated": True}, "marker de produção incorreto")
    cap = json.loads((assets / "capacitor.config.json").read_text())
    require(cap["appId"] == PACKAGE and cap["android"]["webContentsDebuggingEnabled"] is False and cap["android"]["loggingBehavior"] == "none", "config Capacitor incorreta")
    plugins = json.loads((assets / "capacitor.plugins.json").read_text())
    require(any(p["pkg"] == "@capacitor-community/sqlite" for p in plugins), "plugin SQLite ausente")
    require((assets / "epub-reader/index.html").is_file() and (assets / "epub-reader/THIRD_PARTY_NOTICES.txt").is_file(), "shell/licenças EPUB ausentes")
    for feature in ("AudioPlayerAction", "DigitalAttachmentsSection", "ReadingArea", "HybridBackupSection"):
        require(list((assets / "public/assets").glob(feature + "-*.js")), "chunk de produto ausente: " + feature)
    for cls in ("AudiobookService", "AudiobookPlugin", "PdfReaderPlugin", "EpubReaderPlugin", "LibraryActivationPlugin", "BackupRestoreExecutionPlugin"):
        require((build / ("tmp/kotlin-classes/release/com/booknookapp/" + cls + ".class")).is_file(), "classe de produto ausente: " + cls)
    files = {p.relative_to(assets).as_posix(): p.read_bytes() for p in assets.rglob("*") if p.is_file()}
    require(not any(re.search(r"(?:^|/)(?:aistudio|diagnostics)(?:/|$)|\.(?:zip|jks|keystore|key|base64)$", p, re.I) for p in files), "asset privado/diagnóstico")
    merged = build / "intermediates/assets/release/mergeReleaseAssets"
    for relative, data in files.items():
        require((merged / relative).read_bytes() == data, "asset mesclado divergente: " + relative)
    linked_resources = build / "intermediates/linked_resources_binary_format/release/processReleaseResources/linked-resources-binary-format-release.ap_"
    with ZipFile(linked_resources) as archive:
        icon_checks(archive, "res/")
    if args.aab:
        certificate = subprocess.run(["keytool", "-J-Duser.language=en", "-J-Duser.country=US", "-printcert", "-jarfile", str(args.aab)], check=True, text=True, capture_output=True).stdout
        fingerprints = re.findall(r"SHA256: ([0-9A-F:]+)", certificate)
        require(len(fingerprints) == 1 and fingerprints[0].replace(":", "") == SIGNER_SHA256, "assinatura diferente do AAB anterior 2.0-31")
        with ZipFile(args.aab) as archive:
            manifest_checks(proto_xml(archive.read("base/manifest/AndroidManifest.xml")), code, name)
            for relative, data in files.items():
                require(archive.read("base/assets/" + relative) == data, "asset AAB divergente: " + relative)
            icon_checks(archive, "base/res/")
            dex = b"".join(archive.read(p) for p in archive.namelist() if re.fullmatch(r"base/dex/classes[0-9]*\.dex", p))
            for cls in (b"AudiobookService", b"AudiobookPlugin", b"PdfReaderPlugin", b"EpubReaderPlugin", b"LibraryActivationPlugin", b"ExoPlayer"):
                require(cls in dex, "classe ausente no DEX")
            require(b"BackupZipProofActivity" not in dex, "Activity diagnóstica no DEX")
            # Inspect every archive member for signing material or imported private fixtures.
            require(not any(re.search(r"(?:^|/)aistudio/|\.(?:zip|jks|keystore|p12|key|base64)$|(?:^|/)\.env(?:\.|$)", p, re.I) for p in archive.namelist()), "entrada privada no AAB")
        print("AAB: " + PACKAGE + " / " + code + " / " + name)
        print("SHA-256: " + hashlib.sha256(args.aab.read_bytes()).hexdigest())
    print("Auditoria aprovada: manifesto, capabilities, plugins, classes, assets, shell EPUB e pixels dos 15 ícones de produção.")


if __name__ == "__main__":
    main()
