use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "kebab-case")]
pub enum Encoding {
    Utf8,
    Utf16Le,
    Utf16Be,
    ShiftJis,
    EucJp,
}

impl Encoding {
    fn codec(self) -> &'static encoding_rs::Encoding {
        match self {
            Self::Utf8 => encoding_rs::UTF_8,
            Self::Utf16Le => encoding_rs::UTF_16LE,
            Self::Utf16Be => encoding_rs::UTF_16BE,
            Self::ShiftJis => encoding_rs::SHIFT_JIS,
            Self::EucJp => encoding_rs::EUC_JP,
        }
    }

    fn from_codec(codec: &'static encoding_rs::Encoding) -> Self {
        match codec.name() {
            "UTF-16LE" => Self::Utf16Le,
            "UTF-16BE" => Self::Utf16Be,
            "Shift_JIS" | "windows-31j" => Self::ShiftJis,
            "EUC-JP" => Self::EucJp,
            _ => Self::Utf8,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Detected {
    pub encoding: Encoding,
    pub bom: bool,
}

const BOM_UTF8: &[u8] = &[0xEF, 0xBB, 0xBF];
const BOM_UTF16LE: &[u8] = &[0xFF, 0xFE];
const BOM_UTF16BE: &[u8] = &[0xFE, 0xFF];

/// UTF-8 として妥当なら、それ以上推定しない。
pub fn detect(bytes: &[u8]) -> Detected {
    if bytes.starts_with(BOM_UTF8) {
        return Detected {
            encoding: Encoding::Utf8,
            bom: true,
        };
    }
    if bytes.starts_with(BOM_UTF16LE) {
        return Detected {
            encoding: Encoding::Utf16Le,
            bom: true,
        };
    }
    if bytes.starts_with(BOM_UTF16BE) {
        return Detected {
            encoding: Encoding::Utf16Be,
            bom: true,
        };
    }

    if std::str::from_utf8(bytes).is_ok() {
        return Detected {
            encoding: Encoding::Utf8,
            bom: false,
        };
    }

    // NOTE: chardetng 1.0 では、ISO-2022-JP を候補に含めるのに `Allow` の指定が要る。
    let mut detector = chardetng::EncodingDetector::new(chardetng::Iso2022JpDetection::Allow);
    detector.feed(bytes, true);
    let codec = detector.guess(None, chardetng::Utf8Detection::Allow);
    Detected {
        encoding: Encoding::from_codec(codec),
        bom: false,
    }
}

pub const SNIFF_BYTES: u64 = 8 * 1024;

/// NOTE: UTF-16 は本文に NUL を含むため、BOM があれば対象から外す。
pub fn looks_binary(head: &[u8]) -> bool {
    if head.starts_with(BOM_UTF16LE) || head.starts_with(BOM_UTF16BE) {
        return false;
    }
    head.contains(&0)
}

/// 推定が外れたファイルを人が指定し直す操作のため、`detect` を経由しない。
pub fn force(bytes: &[u8], encoding: Encoding) -> Detected {
    let bom = match encoding {
        Encoding::Utf8 => bytes.starts_with(BOM_UTF8),
        Encoding::Utf16Le => bytes.starts_with(BOM_UTF16LE),
        Encoding::Utf16Be => bytes.starts_with(BOM_UTF16BE),
        Encoding::ShiftJis | Encoding::EucJp => false,
    };
    Detected { encoding, bom }
}

pub fn decode(bytes: &[u8], detected: Detected) -> String {
    let body = if detected.bom {
        match detected.encoding {
            Encoding::Utf8 => &bytes[BOM_UTF8.len()..],
            Encoding::Utf16Le | Encoding::Utf16Be => &bytes[BOM_UTF16LE.len()..],
            _ => bytes,
        }
    } else {
        bytes
    };
    let (cow, _, _) = detected.encoding.codec().decode(body);
    cow.into_owned()
}

pub fn encode(text: &str, detected: Detected) -> Vec<u8> {
    let (cow, _, _) = detected.encoding.codec().encode(text);
    let mut out = Vec::with_capacity(cow.len() + 3);
    if detected.bom {
        match detected.encoding {
            Encoding::Utf8 => out.extend_from_slice(BOM_UTF8),
            Encoding::Utf16Le => out.extend_from_slice(BOM_UTF16LE),
            Encoding::Utf16Be => out.extend_from_slice(BOM_UTF16BE),
            _ => {}
        }
    }
    out.extend_from_slice(&cow);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plain_utf8_without_bom() {
        let d = detect("こんにちは".as_bytes());
        assert_eq!(
            d,
            Detected {
                encoding: Encoding::Utf8,
                bom: false
            }
        );
    }

    #[test]
    fn utf8_with_bom_is_detected_and_stripped() {
        let mut bytes = BOM_UTF8.to_vec();
        bytes.extend_from_slice("# 見出し".as_bytes());
        let d = detect(&bytes);
        assert!(d.bom);
        assert_eq!(d.encoding, Encoding::Utf8);
        assert_eq!(decode(&bytes, d), "# 見出し");
    }

    #[test]
    fn utf16le_with_bom() {
        let mut bytes = BOM_UTF16LE.to_vec();
        for u in "abc".encode_utf16() {
            bytes.extend_from_slice(&u.to_le_bytes());
        }
        let d = detect(&bytes);
        assert_eq!(d.encoding, Encoding::Utf16Le);
        assert_eq!(decode(&bytes, d), "abc");
    }

    #[test]
    fn shift_jis_is_guessed_when_not_valid_utf8() {
        let (bytes, _, _) = encoding_rs::SHIFT_JIS.encode("日本語のテキストです");
        let d = detect(&bytes);
        assert_eq!(d.encoding, Encoding::ShiftJis);
        assert_eq!(decode(&bytes, d), "日本語のテキストです");
    }

    #[test]
    fn round_trip_preserves_bytes() {
        let cases: Vec<Vec<u8>> = vec![
            "plain ascii".as_bytes().to_vec(),
            "日本語 UTF-8".as_bytes().to_vec(),
            {
                let mut v = BOM_UTF8.to_vec();
                v.extend_from_slice("BOM 付き".as_bytes());
                v
            },
        ];
        for original in cases {
            let d = detect(&original);
            let text = decode(&original, d);
            assert_eq!(encode(&text, d), original);
        }
    }

    #[test]
    fn forcing_an_encoding_skips_detection() {
        let bytes = "abc".as_bytes();
        assert_eq!(detect(bytes).encoding, Encoding::Utf8);

        let d = force(bytes, Encoding::ShiftJis);
        assert_eq!(
            d,
            Detected {
                encoding: Encoding::ShiftJis,
                bom: false
            }
        );
    }

    #[test]
    fn forcing_still_strips_a_matching_bom() {
        let mut bytes = BOM_UTF8.to_vec();
        bytes.extend_from_slice("# 見出し".as_bytes());

        let d = force(&bytes, Encoding::Utf8);

        assert!(d.bom);
        assert_eq!(decode(&bytes, d), "# 見出し");
        assert_eq!(encode(&decode(&bytes, d), d), bytes);
    }

    #[test]
    fn forcing_shift_jis_never_reports_a_bom() {
        let mut bytes = BOM_UTF8.to_vec();
        bytes.extend_from_slice("abc".as_bytes());

        let d = force(&bytes, Encoding::ShiftJis);

        assert!(!d.bom);
    }

    #[test]
    fn nul_bytes_mark_a_buffer_as_binary() {
        assert!(looks_binary(&[0x89, 0x50, 0x4E, 0x47, 0x00]));
        assert!(!looks_binary(
            "# 見出し
本文
"
            .as_bytes()
        ));
        assert!(!looks_binary(
            b"a	b
c"
        ));
    }

    #[test]
    fn utf16_with_a_bom_is_not_binary() {
        let mut le = BOM_UTF16LE.to_vec();
        let mut be = BOM_UTF16BE.to_vec();
        for u in "abc".encode_utf16() {
            le.extend_from_slice(&u.to_le_bytes());
            be.extend_from_slice(&u.to_be_bytes());
        }
        assert!(!looks_binary(&le));
        assert!(!looks_binary(&be));
    }

    #[test]
    fn invalid_bytes_do_not_panic() {
        let bytes = [0xFFu8, 0x00, 0x80, 0x41];
        let d = detect(&bytes);
        let _ = decode(&bytes, d);
    }
}
