"""Verify an archived release against GitHub before cleaning local Rust builds."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
REPO = "Alexandros509/MemoDesk"
TARGET = ROOT / "src-tauri" / "target"


def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def output(*args):
    return subprocess.check_output(args, cwd=ROOT, encoding="utf8").strip()


def verify(archive, version, commit, draft):
    tag = "v" + version
    if draft:
        releases = json.loads(output("gh", "api", f"repos/{REPO}/releases?per_page=30"))
        release, = [item for item in releases if item["tag_name"] == tag]
    else:
        release = json.loads(output("gh", "api", f"repos/{REPO}/releases/latest"))
    require(release["tag_name"] == tag and release["target_commitish"] == commit
            and release["draft"] is draft and release["prerelease"] is False, "Wrong release")
    exe = f"MemoDesk_{version}_x64-setup.exe"
    msi = f"MemoDesk_{version}_x64_en-US.msi"
    mac = f"MemoDesk_{version}_universal.app.tar.gz"
    platforms = {"windows-x86_64": exe, "windows-x86_64-nsis": exe,
                 "windows-x86_64-msi": msi, "darwin-aarch64": mac, "darwin-x86_64": mac}
    names = {exe, msi, mac, exe+".sig", msi+".sig", mac+".sig", "SHA256SUMS.txt",
             "latest.json", f"MemoDesk_{version}_universal.dmg", f"MemoDesk-{tag}-android.apk"}
    assets = {a["name"]: a for a in release["assets"]}
    require(set(assets) == names and len(release["assets"]) == len(names), "Asset set mismatch")
    base = f"https://github.com/{REPO}/releases/download/{tag}"
    download = release["html_url"].replace("/releases/tag/", "/releases/download/") if draft else base
    report = dict(version=version, tag=tag, releaseId=release["id"], releaseUrl=release["html_url"],
                  commit=commit, draft=draft, assets=[])
    for name in sorted(names):
        file = archive / name
        require(file.resolve(strict=True).parent == archive, "Asset outside archive")
        data = file.read_bytes()
        digest = hashlib.sha256(data).hexdigest()
        asset = assets[name]
        require(data and asset["state"] == "uploaded" and asset["size"] == len(data)
                and asset["digest"] == "sha256:" + digest
                and asset["browser_download_url"] == download + "/" + name, name)
        report["assets"].append(dict(name=name, bytes=len(data), sha256=digest, serverDigestMatches=True))
    if not draft:
        with urllib.request.urlopen(f"https://github.com/{REPO}/releases/latest/download/latest.json",
                                    timeout=60) as response:
            raw = response.read()
        require(raw == (archive / "latest.json").read_bytes(), "Live manifest mismatch")
        manifest = json.loads(raw)
        proof = json.loads((archive / "verification.json").read_bytes())
        require(proof["commit"] == commit and proof["version"] == manifest["version"] == version
                and set(manifest["platforms"]) == set(platforms), "Build provenance mismatch")
        for platform, name in platforms.items():
            item = manifest["platforms"][platform]
            sig = proof["updaterSignatures"][name]
            require(item["url"] == base + "/" + name and sig["payloadVerified"] is True
                    and sig["commentVerified"] is True and item["signature"] == sig["signature"]
                    == (archive / (name + ".sig")).read_text().strip(), platform)
        refs = output("git", "ls-remote", "origin", "refs/heads/main", f"refs/tags/{tag}^{{}}").splitlines()
        require(len(refs) == 2 and all(line.split()[0] == commit for line in refs), "Git ref mismatch")
        report.update(canonicalUpdaterManifestMatches=True, remoteMainAndTagMatch=True, platformCount=5)
    return report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", type=Path, help="External directory containing verified release files")
    parser.add_argument("--draft", action="store_true", help="Verify draft only, never clean")
    args = parser.parse_args()
    archive = args.archive.resolve(strict=True)
    require(ROOT != archive and ROOT not in archive.parents, "Archive must be outside the repository")
    version = json.loads((ROOT / "package.json").read_bytes())["version"]
    commit = output("git", "rev-parse", "HEAD")
    report = verify(archive, version, commit, args.draft)
    filename = "github-draft-verification.json" if args.draft else "github-published-verification.json"
    destination = archive / filename
    require(not destination.is_symlink(), "Report must not be a link")
    destination.write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
    print("Verified", version, commit, flush=True)
    if not args.draft and TARGET.exists():
        require(TARGET.resolve(strict=True) == TARGET and not TARGET.is_symlink(), "Redirected target")
        require(output("git", "rev-parse", "HEAD") == commit
                and not output("git", "ls-files", "src-tauri/target"), "Changed HEAD or tracked builds")
        subprocess.run(["cargo", "clean", "--manifest-path", str(ROOT / "src-tauri/Cargo.toml"),
                        "--target-dir", str(TARGET)], cwd=ROOT, check=True)


if __name__ == "__main__":
    main()
