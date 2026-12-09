use serde::Serialize;
use std::fs;
use std::io::Write;
use std::sync::Mutex;

static VAULT_IO_LOCK: Mutex<()> = Mutex::new(());
use std::path::{Component, Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri_plugin_opener::OpenerExt;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct VaultWriteResult {
    pub status: String,
    pub relative_path: String,
    pub content_hash: String,
}

/// Pure FIPS 180-4 SHA-256 implementation (zero extra crate dependencies).
pub fn sha256_hex(data: &[u8]) -> String {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4,
        0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
        0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f,
        0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
        0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
        0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
        0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116,
        0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
        0xc67178f2,
    ];

    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
        0x5be0cd19,
    ];

    let bit_len = (data.len() as u64).wrapping_mul(8);
    let mut padded = Vec::with_capacity(data.len() + 72);
    padded.extend_from_slice(data);
    padded.push(0x80);
    while (padded.len() % 64) != 56 {
        padded.push(0);
    }
    padded.extend_from_slice(&bit_len.to_be_bytes());

    for chunk in padded.chunks_exact(64) {
        let mut w = [0u32; 64];
        for (i, word) in chunk.chunks_exact(4).enumerate() {
            w[i] = u32::from_be_bytes([word[0], word[1], word[2], word[3]]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }

        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let temp1 = hh
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(maj);

            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(temp1);
            d = c;
            c = b;
            b = a;
            a = temp1.wrapping_add(temp2);
        }

        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }

    let mut hex = String::with_capacity(64);
    for word in h {
        hex.push_str(&format!("{word:08x}"));
    }
    hex
}

fn validate_and_resolve_inside_vault(
    vault_path: &str,
    relative_path: &str,
    create_parents: bool,
) -> Result<(PathBuf, PathBuf, String), String> {
    let trimmed_vault = vault_path.trim();
    if trimmed_vault.is_empty() {
        return Err("Obsidian 볼트 경로가 설정되지 않았습니다.".to_string());
    }
    let canonical_vault = fs::canonicalize(trimmed_vault)
        .map_err(|_| "Obsidian 볼트 폴더를 찾을 수 없습니다. 경로를 확인해 주세요.".to_string())?;
    if !canonical_vault.is_dir() {
        return Err("설정한 Obsidian 볼트 경로가 폴더가 아닙니다.".to_string());
    }

    let normalized_rel = relative_path.trim().replace('\\', "/");
    if normalized_rel.is_empty() || normalized_rel.starts_with('/') {
        return Err("올바르지 않은 상대 파일 경로입니다.".to_string());
    }

    let rel_path = Path::new(&normalized_rel);
    let mut clean_segments: Vec<String> = Vec::new();
    for comp in rel_path.components() {
        match comp {
            Component::Normal(part) => {
                let text = part.to_string_lossy();
                if text.is_empty() || text == "." || text == ".." {
                    return Err("허용되지 않은 경로 구성 요소입니다.".to_string());
                }
                clean_segments.push(text.into_owned());
            }
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err("볼트 바깥으로 벗어나는 경로는 허용되지 않습니다.".to_string());
            }
        }
    }

    if clean_segments.is_empty() {
        return Err("대상 파일명이 비어 있습니다.".to_string());
    }

    let mut target = canonical_vault.clone();
    for seg in &clean_segments {
        target.push(seg);
    }

    if let Some(parent) = target.parent() {
        if create_parents {
            fs::create_dir_all(parent)
                .map_err(|err| format!("하위 폴더 생성에 실패했습니다: {err}"))?;
        }
        if parent.exists() {
            let canonical_parent =
                fs::canonicalize(parent).map_err(|err| format!("대상 폴더 검증 실패: {err}"))?;
            if !canonical_parent.starts_with(&canonical_vault) {
                return Err("심볼릭 링크 등으로 볼트 범위를 벗어난 경로는 차단됩니다.".to_string());
            }
        }
    }

    if target.exists() {
        let canonical_target =
            fs::canonicalize(&target).map_err(|err| format!("대상 파일 검증 실패: {err}"))?;
        if !canonical_target.starts_with(&canonical_vault) {
            return Err("볼트 바깥 파일을 가리키는 링크는 수정할 수 없습니다.".to_string());
        }
    }

    Ok((canonical_vault, target, clean_segments.join("/")))
}

fn write_atomic_utf8(target: &Path, content: &str) -> Result<(), String> {
    let parent = target
        .parent()
        .ok_or_else(|| "대상 파일의 상위 폴더를 확인할 수 없습니다.".to_string())?;
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let tmp_name = format!(".memodesk-tmp-{}-{nanos}", std::process::id());
    let tmp_path = parent.join(tmp_name);

    let write_result = (|| -> std::io::Result<()> {
        let mut file = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp_path)?;
        file.write_all(content.as_bytes())?;
        file.sync_all()?;
        // Rust rename replaces an existing file on Windows and Unix without a
        // truncate/copy window that could leave an incomplete original.
        fs::rename(&tmp_path, target)?;
        Ok(())
    })();
    if let Err(err) = write_result {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("파일 저장에 실패했습니다: {err}"));
    }

    Ok(())
}

pub fn write_vault_note_impl(
    vault_path: &str,
    relative_path: &str,
    content: &str,
    expected_hash: Option<&str>,
    force_overwrite: bool,
) -> Result<VaultWriteResult, String> {
    let _guard = VAULT_IO_LOCK
        .lock()
        .map_err(|_| "파일 작업 잠금을 얻지 못했습니다.".to_string())?;
    let (_vault, target, clean_rel) =
        validate_and_resolve_inside_vault(vault_path, relative_path, true)?;
    let normalized_content = content.replace("\r\n", "\n");
    let new_hash = sha256_hex(normalized_content.as_bytes());

    if target.exists() {
        let existing_raw = fs::read_to_string(&target)
            .map_err(|err| format!("기존 Obsidian 노트 읽기에 실패했습니다: {err}"))?;
        let existing_normalized = existing_raw.replace("\r\n", "\n");
        let existing_hash = sha256_hex(existing_normalized.as_bytes());

        if !force_overwrite {
            let matches_expected = expected_hash
                .map(|exp| exp.eq_ignore_ascii_case(&existing_hash))
                .unwrap_or(false);
            if !matches_expected {
                return Ok(VaultWriteResult {
                    status: "modified_in_obsidian".to_string(),
                    relative_path: clean_rel,
                    content_hash: existing_hash,
                });
            }
        }

        if existing_hash == new_hash {
            return Ok(VaultWriteResult {
                status: "unchanged".to_string(),
                relative_path: clean_rel,
                content_hash: new_hash,
            });
        }

        write_atomic_utf8(&target, &normalized_content)?;
        return Ok(VaultWriteResult {
            status: "updated".to_string(),
            relative_path: clean_rel,
            content_hash: new_hash,
        });
    }

    if expected_hash.is_some() {
        return Ok(VaultWriteResult {
            status: "missing_in_obsidian".to_string(),
            relative_path: clean_rel,
            content_hash: String::new(),
        });
    }
    write_atomic_utf8(&target, &normalized_content)?;
    Ok(VaultWriteResult {
        status: "created".to_string(),
        relative_path: clean_rel,
        content_hash: new_hash,
    })
}

fn contains_wikilink(content: &str, target: &str) -> bool {
    let needle_direct = format!("[[{target}]]");
    let needle_alias = format!("[[{target}|");
    let needle_subpath = format!("/{target}]]");
    let needle_subpath_alias = format!("/{target}|");
    content.contains(&needle_direct)
        || content.contains(&needle_alias)
        || content.contains(&needle_subpath)
        || content.contains(&needle_subpath_alias)
}

fn is_empty_wikilink_placeholder(line: &str) -> bool {
    let trimmed = line.trim();
    if !(trimmed.starts_with("- ") || trimmed.starts_with("* ") || trimmed.starts_with("+ ")) {
        return false;
    }
    let rest = trimmed[2..].trim();
    rest.starts_with("[[") && rest.ends_with("]]") && rest[2..rest.len() - 2].trim().is_empty()
}

fn is_markdown_heading(line: &str) -> bool {
    let hashes = line.bytes().take_while(|b| *b == b'#').count();
    (1..=6).contains(&hashes) && line.as_bytes().get(hashes) == Some(&b' ')
}

pub fn append_daily_seed_link_impl(
    vault_path: &str,
    daily_relative_path: &str,
    section_heading: &str,
    wikilink_target: &str,
) -> Result<String, String> {
    let _guard = VAULT_IO_LOCK
        .lock()
        .map_err(|_| "파일 작업 잠금을 얻지 못했습니다.".to_string())?;
    let (_vault, target, _clean_rel) =
        validate_and_resolve_inside_vault(vault_path, daily_relative_path, false)?;
    if !target.exists() {
        return Ok("missing_daily".to_string());
    }

    let raw = fs::read_to_string(&target)
        .map_err(|err| format!("데일리 노트 읽기에 실패했습니다: {err}"))?;
    let normalized = raw.replace("\r\n", "\n");
    let clean_target = wikilink_target.trim();
    if clean_target.is_empty() || contains_wikilink(&normalized, clean_target) {
        return Ok("already_linked".to_string());
    }

    let bullet_line = format!("- [[{clean_target}]]");
    let heading = {
        let h = section_heading.trim();
        if h.is_empty() {
            "## 오늘의 씨앗"
        } else {
            h
        }
    };

    let mut lines: Vec<String> = normalized.split('\n').map(|s| s.to_string()).collect();
    if let Some(heading_idx) = lines.iter().position(|line| line.trim() == heading) {
        let mut section_end = lines.len();
        for (idx, line) in lines.iter().enumerate().skip(heading_idx + 1) {
            if is_markdown_heading(line) {
                section_end = idx;
                break;
            }
        }

        let mut replaced_placeholder = false;
        for line in &mut lines[(heading_idx + 1)..section_end] {
            if is_empty_wikilink_placeholder(line) {
                *line = bullet_line.clone();
                replaced_placeholder = true;
                break;
            }
        }

        if !replaced_placeholder {
            let mut insert_at = heading_idx + 1;
            for idx in ((heading_idx + 1)..section_end).rev() {
                if !lines[idx].trim().is_empty() {
                    insert_at = idx + 1;
                    break;
                }
            }
            lines.insert(insert_at, bullet_line);
        }

        let mut next = lines.join("\n");
        while next.ends_with("\n\n") {
            next.pop();
        }
        if !next.ends_with('\n') {
            next.push('\n');
        }
        write_atomic_utf8(&target, &next)?;
        return Ok("linked".to_string());
    }

    let trimmed = normalized.trim_end_matches('\n');
    let next = if trimmed.is_empty() {
        format!("{heading}\n{bullet_line}\n")
    } else {
        format!("{trimmed}\n\n{heading}\n{bullet_line}\n")
    };
    write_atomic_utf8(&target, &next)?;
    Ok("linked".to_string())
}

fn percent_encode_uri_component(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for byte in input.as_bytes() {
        match *byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(*byte as char);
            }
            b => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

#[tauri::command]
pub fn pick_obsidian_vault_folder() -> Result<Option<String>, String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        use std::process::Command;

        const CREATE_NO_WINDOW: u32 = 0x08000000;
        let ps_script = concat!(
            "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; ",
            "Add-Type -AssemblyName System.Windows.Forms; ",
            "$dlg = New-Object System.Windows.Forms.FolderBrowserDialog; ",
            "$dlg.Description = 'Obsidian 볼트 폴더를 선택하세요'; ",
            "$dlg.UseDescriptionForTitle = $true; ",
            "$dlg.ShowNewFolderButton = $false; ",
            "if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $dlg.SelectedPath }"
        );

        let output = Command::new("powershell.exe")
            .args([
                "-NoProfile",
                "-STA",
                "-WindowStyle",
                "Hidden",
                "-Command",
                ps_script,
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|err| format!("폴더 선택 창을 열지 못했습니다: {err}"))?;

        if !output.status.success() {
            return Err("폴더 선택 창 실행 중 오류가 발생했습니다.".to_string());
        }

        let selected = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if selected.is_empty() {
            Ok(None)
        } else {
            Ok(Some(selected))
        }
    }

    #[cfg(target_os = "macos")]
    {
        // Fixed AppleScript: no user-controlled path or text is interpolated into code.
        // Catch only the native Cancel error; execution/permission failures stay errors.
        let script = r#"try
POSIX path of (choose folder with prompt "Obsidian 볼트 폴더를 선택하세요")
on error number -128
return ""
end try"#;
        let output = std::process::Command::new("/usr/bin/osascript")
            .args(["-e", script])
            .output()
            .map_err(|err| format!("폴더 선택 창을 열지 못했습니다: {err}"))?;
        if !output.status.success() {
            return Err("폴더 선택 창 실행 중 오류가 발생했습니다.".to_string());
        }
        let selected = String::from_utf8(output.stdout)
            .map_err(|_| "폴더 경로를 UTF-8로 읽지 못했습니다.".to_string())?
            .trim_end_matches(['\r', '\n'])
            .to_string();
        Ok((!selected.is_empty()).then_some(selected))
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        Ok(None)
    }
}

#[tauri::command]
pub fn write_obsidian_vault_note(
    vault_path: String,
    relative_path: String,
    content: String,
    expected_hash: Option<String>,
    force_overwrite: Option<bool>,
) -> Result<VaultWriteResult, String> {
    write_vault_note_impl(
        &vault_path,
        &relative_path,
        &content,
        expected_hash.as_deref(),
        force_overwrite.unwrap_or(false),
    )
}

#[tauri::command]
pub fn append_obsidian_daily_link(
    vault_path: String,
    daily_relative_path: String,
    section_heading: String,
    wikilink_target: String,
) -> Result<String, String> {
    append_daily_seed_link_impl(
        &vault_path,
        &daily_relative_path,
        &section_heading,
        &wikilink_target,
    )
}

#[tauri::command]
pub fn open_obsidian_vault_note(
    app: tauri::AppHandle,
    vault_path: String,
    relative_path: String,
) -> Result<(), String> {
    let (canonical_vault, _target, clean_rel) =
        validate_and_resolve_inside_vault(&vault_path, &relative_path, false)?;
    let vault_name = canonical_vault
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| "볼트 폴더 이름을 확인할 수 없습니다.".to_string())?;
    let uri = format!(
        "obsidian://open?vault={}&file={}",
        percent_encode_uri_component(vault_name),
        percent_encode_uri_component(&clean_rel),
    );
    app.opener()
        .open_url(&uri, None::<&str>)
        .map_err(|err| format!("Obsidian 열기에 실패했습니다: {err}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_temp_vault(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("memodesk-vault-test-{label}-{nanos}"));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn sha256_matches_nist_test_vectors() {
        assert_eq!(
            sha256_hex(b""),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        assert_eq!(
            sha256_hex(b"abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }

    #[test]
    fn blocks_path_traversal_outside_vault() {
        let vault = make_temp_vault("traversal");
        let vault_str = vault.to_string_lossy().to_string();

        assert!(write_vault_note_impl(&vault_str, "../escape.md", "hi", None, false).is_err());
        assert!(write_vault_note_impl(&vault_str, "/etc/passwd", "hi", None, false).is_err());
        assert!(append_daily_seed_link_impl(
            &vault_str,
            "..\\outside.md",
            "## 오늘의 씨앗",
            "seed"
        )
        .is_err());

        let _ = fs::remove_dir_all(&vault);
    }

    #[test]
    fn protects_obsidian_modified_notes_unless_forced() {
        let vault = make_temp_vault("hash");
        let vault_str = vault.to_string_lossy().to_string();

        // 1. Initial creation
        let created = write_vault_note_impl(
            &vault_str,
            "01.Fleeting/2026-12-01 아이디어.md",
            "---\ntype: seed\n---\n# 아이디어\n\n초안\n",
            None,
            false,
        )
        .unwrap();
        assert_eq!(created.status, "created");

        // 2. Identical rewrite is unchanged
        let same = write_vault_note_impl(
            &vault_str,
            "01.Fleeting/2026-12-01 아이디어.md",
            "---\ntype: seed\n---\n# 아이디어\n\n초안\n",
            Some(&created.content_hash),
            false,
        )
        .unwrap();
        assert_eq!(same.status, "unchanged");

        // 3. Expected hash matches -> safe in-place update
        let updated = write_vault_note_impl(
            &vault_str,
            "01.Fleeting/2026-12-01 아이디어.md",
            "---\ntype: seed\n---\n# 아이디어\n\n수정본\n",
            Some(&created.content_hash),
            false,
        )
        .unwrap();
        assert_eq!(updated.status, "updated");

        // 4. Simulate user editing note inside Obsidian -> auto overwrite is blocked
        let target = vault.join("01.Fleeting").join("2026-12-01 아이디어.md");
        fs::write(
            &target,
            "---\ntype: note\n---\n# 아이디어\n\n옵시디언에서 발전시킨 글\n",
        )
        .unwrap();

        let blocked = write_vault_note_impl(
            &vault_str,
            "01.Fleeting/2026-12-01 아이디어.md",
            "---\ntype: seed\n---\n# 아이디어\n\n메모데스크 새 편집\n",
            Some(&updated.content_hash),
            false,
        )
        .unwrap();
        assert_eq!(blocked.status, "modified_in_obsidian");
        assert!(fs::read_to_string(&target)
            .unwrap()
            .contains("옵시디언에서 발전시킨 글"));

        // 5. Explicit force overwrite succeeds
        let forced = write_vault_note_impl(
            &vault_str,
            "01.Fleeting/2026-12-01 아이디어.md",
            "---\ntype: seed\n---\n# 아이디어\n\n메모데스크 강제 덮어쓰기\n",
            Some(&updated.content_hash),
            true,
        )
        .unwrap();
        assert_eq!(forced.status, "updated");
        assert!(fs::read_to_string(&target)
            .unwrap()
            .contains("메모데스크 강제 덮어쓰기"));

        let _ = fs::remove_dir_all(&vault);
    }

    #[test]
    fn unknown_identical_files_do_not_grant_ownership_and_missing_exports_stay_missing() {
        let vault = make_temp_vault("ownership");
        let path = vault.to_string_lossy();
        fs::write(vault.join("foreign.md"), "same text").unwrap();
        for _ in 0..3 {
            let result =
                write_vault_note_impl(&path, "foreign.md", "same text", None, false).unwrap();
            assert_eq!(result.status, "modified_in_obsidian");
        }
        assert_eq!(
            fs::read_to_string(vault.join("foreign.md")).unwrap(),
            "same text"
        );
        let owned = write_vault_note_impl(&path, "owned.md", "draft", None, false).unwrap();
        fs::remove_file(vault.join("owned.md")).unwrap();
        let missing = write_vault_note_impl(
            &path,
            "owned.md",
            "new draft",
            Some(&owned.content_hash),
            false,
        )
        .unwrap();
        assert_eq!(missing.status, "missing_in_obsidian");
        assert!(!vault.join("owned.md").exists());
        fs::remove_dir_all(vault).unwrap();
    }

    #[test]
    fn daily_seed_link_skips_missing_and_replaces_placeholder_once() {
        let vault = make_temp_vault("daily");
        let vault_str = vault.to_string_lossy().to_string();

        // Missing daily note must NOT be created
        let missing = append_daily_seed_link_impl(
            &vault_str,
            "02.Daily/2026-12-01.md",
            "## 오늘의 씨앗",
            "2026-12-01 아이디어",
        )
        .unwrap();
        assert_eq!(missing, "missing_daily");
        assert!(!vault.join("02.Daily").join("2026-12-01.md").exists());

        // Existing daily note with placeholder `- [[]]` and protected human section
        fs::create_dir_all(vault.join("02.Daily")).unwrap();
        let daily_file = vault.join("02.Daily").join("2026-12-01.md");
        fs::write(
            &daily_file,
            "---\ntype: daily\n---\n## 몸으로 쓴 글\n사람이 쓴 원문 유지\n\n## 오늘의 씨앗\n- [[]]\n\n## 읽은 것\n",
        )
        .unwrap();

        let linked = append_daily_seed_link_impl(
            &vault_str,
            "02.Daily/2026-12-01.md",
            "## 오늘의 씨앗",
            "2026-12-01 아이디어",
        )
        .unwrap();
        assert_eq!(linked, "linked");

        let body1 = fs::read_to_string(&daily_file).unwrap();
        assert!(body1.contains("사람이 쓴 원문 유지"));
        assert!(body1.contains("## 오늘의 씨앗\n- [[2026-12-01 아이디어]]\n"));
        assert!(!body1.contains("- [[]]"));

        // Second call is idempotent
        let dup = append_daily_seed_link_impl(
            &vault_str,
            "02.Daily/2026-12-01.md",
            "## 오늘의 씨앗",
            "2026-12-01 아이디어",
        )
        .unwrap();
        assert_eq!(dup, "already_linked");

        // Adding a second seed appends cleanly under the first
        let linked2 = append_daily_seed_link_impl(
            &vault_str,
            "02.Daily/2026-12-01.md",
            "## 오늘의 씨앗",
            "2026-12-01 두번째",
        )
        .unwrap();
        assert_eq!(linked2, "linked");
        let body2 = fs::read_to_string(&daily_file).unwrap();
        assert!(body2.contains("- [[2026-12-01 아이디어]]\n- [[2026-12-01 두번째]]\n"));

        let _ = fs::remove_dir_all(&vault);
    }
}
