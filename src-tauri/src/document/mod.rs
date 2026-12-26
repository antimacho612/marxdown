//! EOL / BOM / mtime / 原子性を制御するため、`tauri-plugin-fs` を使わない。

pub mod atomic;
pub mod encoding;
pub mod eol;

use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use serde::{Deserialize, Serialize};

use crate::error::{CoreError, CoreResult};
use encoding::{Detected, Encoding};
use eol::Eol;

pub const MAX_READ_BYTES: u64 = 64 * 1024 * 1024;

pub const INLINE_CONTENT_LIMIT: u64 = 256 * 1024;

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DocumentMeta {
    pub path: String,
    pub eol: Eol,
    pub bom: bool,
    pub encoding: Encoding,
    pub mtime_ms: i64,
    pub size: u64,
    pub readonly: bool,
}

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct DocumentPayload {
    #[serde(flatten)]
    pub meta: DocumentMeta,
    pub content: String,
}

#[derive(Debug, Clone, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct WriteRequest {
    pub path: String,
    pub content: String,
    pub eol: Eol,
    /// 変わっていない行の改行を引き継ぐ元のファイル。無ければ全体を `eol` に揃える。
    pub eol_source: Option<String>,
    pub bom: bool,
    pub encoding: Encoding,
    /// 新規ファイルには無い。
    pub expected_mtime_ms: Option<i64>,
}

// NOTE: `rename_all` は enum ではフィールド名を変換しないため、`rename_all_fields` も要る。
// 欠けると、2 回目の保存が常に衝突になる。
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(
    tag = "status",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum SaveResult {
    Saved { mtime_ms: i64, size: u64 },
    Conflict { disk_mtime_ms: i64 },
}

/// NOTE: Windows の `std::fs::canonicalize` は `\\?\C:\...` を返すため、`dunce` を使う。
/// 存在しないパスは、親ディレクトリだけ解決して結合する。
pub fn canonicalize(path: &Path) -> CoreResult<PathBuf> {
    if let Ok(p) = dunce::canonicalize(path) {
        return Ok(p);
    }
    let parent = path
        .parent()
        .ok_or_else(|| CoreError::NotFound(path.display().to_string()))?;
    let name = path
        .file_name()
        .ok_or_else(|| CoreError::NotFound(path.display().to_string()))?;
    let parent =
        dunce::canonicalize(parent).map_err(|_| CoreError::NotFound(path.display().to_string()))?;
    Ok(parent.join(name))
}

pub fn mtime_ms(meta: &std::fs::Metadata) -> i64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub fn read(path: &Path, forced: Option<Encoding>) -> CoreResult<DocumentPayload> {
    let path = canonicalize(path)?;
    let fs_meta = std::fs::metadata(&path)?;

    if fs_meta.is_dir() {
        return Err(CoreError::InvalidArgument(format!(
            "ディレクトリは read できない: {}",
            path.display()
        )));
    }

    let size = fs_meta.len();
    if size > MAX_READ_BYTES {
        return Err(CoreError::TooLarge {
            path: path.display().to_string(),
            size,
        });
    }

    // 推定とデコードが全バイトを走査するより前に、先頭だけで判定する。
    let mut file = std::fs::File::open(&path)?;
    let mut bytes = Vec::with_capacity(size.min(encoding::SNIFF_BYTES) as usize);
    (&mut file)
        .take(encoding::SNIFF_BYTES)
        .read_to_end(&mut bytes)?;
    if encoding::looks_binary(&bytes) {
        return Err(CoreError::Binary(path.display().to_string()));
    }
    bytes.reserve(size.saturating_sub(bytes.len() as u64) as usize);
    file.read_to_end(&mut bytes)?;

    let detected = match forced {
        Some(encoding) => encoding::force(&bytes, encoding),
        None => encoding::detect(&bytes),
    };
    let raw = encoding::decode(&bytes, detected);
    let detected_eol = eol::detect(&raw);
    let content = eol::normalize(&raw);

    Ok(DocumentPayload {
        meta: DocumentMeta {
            path: path.display().to_string(),
            eol: detected_eol,
            bom: detected.bom,
            encoding: detected.encoding,
            mtime_ms: mtime_ms(&fs_meta),
            size,
            readonly: fs_meta.permissions().readonly(),
        },
        content,
    })
}

pub fn write(req: &WriteRequest) -> CoreResult<SaveResult> {
    let path = canonicalize(Path::new(&req.path))?;

    match (std::fs::metadata(&path), req.expected_mtime_ms) {
        (Ok(m), Some(expected)) => {
            let disk = mtime_ms(&m);
            if disk != expected {
                return Ok(SaveResult::Conflict {
                    disk_mtime_ms: disk,
                });
            }
        }
        (Ok(m), None) => {
            return Ok(SaveResult::Conflict {
                disk_mtime_ms: mtime_ms(&m),
            });
        }
        (Err(_), _) => {}
    }

    let restored = match read_eol_source(req) {
        Some(original) => eol::restore_from(&req.content, &original, req.eol),
        None => eol::restore(&req.content, req.eol),
    };
    let bytes = encoding::encode(
        &restored,
        Detected {
            encoding: req.encoding,
            bom: req.bom,
        },
    );

    atomic::write(&path, &bytes)?;

    let after = std::fs::metadata(&path)?;
    Ok(SaveResult::Saved {
        mtime_ms: mtime_ms(&after),
        size: after.len(),
    })
}

/// NOTE: 元のファイルが無くなっていても保存は続けるため、読めなければ `None` を返す。
fn read_eol_source(req: &WriteRequest) -> Option<String> {
    let path = Path::new(req.eol_source.as_deref()?);
    if std::fs::metadata(path).ok()?.len() > MAX_READ_BYTES {
        return None;
    }
    let bytes = std::fs::read(path).ok()?;
    let detected = encoding::force(&bytes, req.encoding);
    Some(encoding::decode(&bytes, detected))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::error::ErrorKind;

    #[test]
    fn serializes_fields_in_camel_case() {
        let saved = serde_json::to_value(SaveResult::Saved {
            mtime_ms: 12,
            size: 34,
        })
        .unwrap();
        assert_eq!(saved["status"], "saved");
        assert_eq!(saved["mtimeMs"], 12, "mtimeMs が snake_case で出ている");
        assert_eq!(saved["size"], 34);

        let conflict = serde_json::to_value(SaveResult::Conflict { disk_mtime_ms: 56 }).unwrap();
        assert_eq!(conflict["status"], "conflict");
        assert_eq!(
            conflict["diskMtimeMs"], 56,
            "diskMtimeMs が snake_case で出ている"
        );
    }

    #[test]
    fn deserializes_write_request_from_camel_case() {
        let req: WriteRequest = serde_json::from_str(
            r#"{"path":"a.md","content":"x","eol":"lf","eolSource":"b.md","bom":false,"encoding":"utf8","expectedMtimeMs":7}"#,
        )
        .unwrap();
        assert_eq!(req.expected_mtime_ms, Some(7));
        assert_eq!(req.eol_source.as_deref(), Some("b.md"));
    }

    fn temp_dir(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("marxdown-doc-{}-{}", tag, std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn reads_lf_utf8() {
        let dir = temp_dir("lf");
        let p = dir.join("a.md");
        std::fs::write(&p, "# 見出し\n本文\n").unwrap();
        let doc = read(&p, None).unwrap();
        assert_eq!(doc.content, "# 見出し\n本文\n");
        assert_eq!(doc.meta.eol, Eol::Lf);
        assert!(!doc.meta.bom);
        assert_eq!(doc.meta.encoding, Encoding::Utf8);
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn reading_with_a_forced_encoding_reports_that_encoding() {
        let dir = temp_dir("forced");
        let p = dir.join("c.md");
        std::fs::write(&p, "日本語\n").unwrap();

        let guessed = read(&p, None).unwrap();
        assert_eq!(guessed.meta.encoding, Encoding::Utf8);
        assert_eq!(guessed.content, "日本語\n");

        let forced = read(&p, Some(Encoding::ShiftJis)).unwrap();
        assert_eq!(forced.meta.encoding, Encoding::ShiftJis);
        assert_ne!(forced.content, "日本語\n", "指定したほうで読み直している");

        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn normalizes_crlf_in_memory_but_records_it() {
        let dir = temp_dir("crlf");
        let p = dir.join("b.md");
        std::fs::write(&p, "a\r\nb\r\n").unwrap();
        let doc = read(&p, None).unwrap();
        assert_eq!(doc.content, "a\nb\n", "メモリ上は LF");
        assert_eq!(doc.meta.eol, Eol::Crlf, "ディスク上の EOL を覚えている");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn read_then_save_untouched_keeps_bytes_identical() {
        let dir = temp_dir("roundtrip");
        let cases: Vec<(&str, Vec<u8>)> = vec![
            ("lf.md", b"# a\nb\n".to_vec()),
            ("crlf.md", b"# a\r\nb\r\n".to_vec()),
            ("mixed.md", b"# a\r\nb\nc\r\n".to_vec()),
            ("no-trailing.md", b"# a\nb".to_vec()),
            ("bom-crlf.md", {
                let mut v = vec![0xEF, 0xBB, 0xBF];
                v.extend_from_slice("# 見出し\r\n本文\r\n".as_bytes());
                v
            }),
        ];
        for (name, original) in cases {
            let p = dir.join(name);
            std::fs::write(&p, &original).unwrap();
            let doc = read(&p, None).unwrap();
            let result = write(&WriteRequest {
                path: doc.meta.path.clone(),
                content: doc.content.clone(),
                eol: doc.meta.eol,
                eol_source: Some(doc.meta.path.clone()),
                bom: doc.meta.bom,
                encoding: doc.meta.encoding,
                expected_mtime_ms: Some(doc.meta.mtime_ms),
            })
            .unwrap();
            assert!(
                matches!(result, SaveResult::Saved { .. }),
                "{name}: {result:?}"
            );
            assert_eq!(
                std::fs::read(&p).unwrap(),
                original,
                "{name} のバイト列が変わった"
            );
        }
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn saving_a_mixed_file_changes_only_the_edited_line() {
        let dir = temp_dir("mixed");
        let p = dir.join("m.md");
        let request = |path: &Path, source: Option<&Path>, expected| WriteRequest {
            path: path.display().to_string(),
            content: "一\n二を編集\n三\n".to_string(),
            eol: Eol::Crlf,
            eol_source: source.map(|s| s.display().to_string()),
            bom: false,
            encoding: Encoding::ShiftJis,
            expected_mtime_ms: expected,
        };
        let sjis = |text: &str| encoding_rs::SHIFT_JIS.encode(text).0.into_owned();
        std::fs::write(&p, sjis("一\r\n二\n三\r\n")).unwrap();
        let mtime = mtime_ms(&std::fs::metadata(&p).unwrap());

        let copy = dir.join("copy.md");
        write(&request(&copy, Some(&p), None)).unwrap();
        assert_eq!(
            std::fs::read(&copy).unwrap(),
            sjis("一\r\n二を編集\n三\r\n")
        );

        write(&request(&p, None, Some(mtime))).unwrap();
        assert_eq!(
            std::fs::read(&p).unwrap(),
            sjis("一\r\n二を編集\r\n三\r\n"),
            "改行コードを指定したら全体を揃える"
        );
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn detects_a_save_conflict() {
        let dir = temp_dir("conflict");
        let p = dir.join("c.md");
        std::fs::write(&p, "original\n").unwrap();
        let doc = read(&p, None).unwrap();

        std::thread::sleep(std::time::Duration::from_millis(20));
        std::fs::write(&p, "changed by someone else\n").unwrap();

        let result = write(&WriteRequest {
            path: doc.meta.path.clone(),
            content: "my edit\n".to_string(),
            eol: doc.meta.eol,
            eol_source: Some(doc.meta.path.clone()),
            bom: doc.meta.bom,
            encoding: doc.meta.encoding,
            expected_mtime_ms: Some(doc.meta.mtime_ms),
        })
        .unwrap();

        assert!(matches!(result, SaveResult::Conflict { .. }));
        assert_eq!(
            std::fs::read_to_string(&p).unwrap(),
            "changed by someone else\n",
            "衝突時にディスクの内容を壊してはいけない"
        );
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn reading_a_binary_file_is_rejected() {
        let dir = temp_dir("binary");
        let p = dir.join("a.png");
        std::fs::write(
            &p,
            [
                0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D,
            ],
        )
        .unwrap();

        let err = read(&p, None).unwrap_err();

        assert_eq!(err.kind(), ErrorKind::Binary);
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn utf16_with_a_bom_is_still_readable() {
        let dir = temp_dir("utf16");
        let p = dir.join("a.md");
        let mut bytes = vec![0xFF, 0xFE];
        for u in "# 見出し".encode_utf16() {
            bytes.extend_from_slice(&u.to_le_bytes());
        }
        std::fs::write(&p, &bytes).unwrap();

        let doc = read(&p, None).unwrap();

        assert_eq!(doc.content, "# 見出し");
        assert_eq!(doc.meta.encoding, Encoding::Utf16Le);
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn reading_a_missing_file_is_not_found() {
        let dir = temp_dir("missing");
        let err = read(&dir.join("nope.md"), None).unwrap_err();
        assert_eq!(err.kind(), ErrorKind::NotFound);
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn reading_a_directory_is_rejected() {
        let dir = temp_dir("isdir");
        let err = read(&dir, None).unwrap_err();
        assert_eq!(err.kind(), ErrorKind::InvalidArgument);
        std::fs::remove_dir_all(&dir).ok();
    }
}
