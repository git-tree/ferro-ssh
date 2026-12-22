//! Local background-image import for the global application background setting.

use std::{
    fs,
    path::{Path, PathBuf},
};

use base64::{engine::general_purpose::STANDARD, Engine as _};

const MAX_BACKGROUND_SOURCE_BYTES: u64 = 32 * 1024 * 1024;

fn image_mime(path: &Path) -> Result<&'static str, String> {
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    match extension.as_str() {
        "png" => Ok("image/png"),
        "jpg" | "jpeg" => Ok("image/jpeg"),
        "webp" => Ok("image/webp"),
        "gif" => Ok("image/gif"),
        "bmp" => Ok("image/bmp"),
        "avif" => Ok("image/avif"),
        _ => Err("请选择 PNG / JPG / WebP / GIF / BMP / AVIF 格式的图片".to_string()),
    }
}

/// Reads a local image chosen by the user and returns it as a data URL.
/// The webview later resizes / re-encodes it before storing the background
/// preference locally, so the source file is never modified.
#[tauri::command]
pub async fn read_background_image(path: String) -> Result<String, String> {
    let path = PathBuf::from(path);
    let metadata = fs::metadata(&path)
        .map_err(|error| format!("无法读取图片文件 {}：{error}", path.display()))?;
    if !metadata.is_file() {
        return Err("所选路径不是图片文件".to_string());
    }
    if metadata.len() == 0 {
        return Err("所选图片文件为空".to_string());
    }
    if metadata.len() > MAX_BACKGROUND_SOURCE_BYTES {
        return Err("图片文件超过 32 MB，请先压缩或换一张较小的图片".to_string());
    }
    let mime = image_mime(&path)?;
    let bytes = fs::read(&path)
        .map_err(|error| format!("读取图片文件失败 {}：{error}", path.display()))?;
    let encoded = STANDARD.encode(bytes);
    Ok(format!("data:{mime};base64,{encoded}"))
}

#[cfg(test)]
mod tests {
    use super::image_mime;
    use std::path::Path;

    #[test]
    fn recognizes_supported_image_extensions_case_insensitively() {
        assert_eq!(image_mime(Path::new("wallpaper.PNG")).unwrap(), "image/png");
        assert_eq!(image_mime(Path::new("a.jpeg")).unwrap(), "image/jpeg");
        assert_eq!(image_mime(Path::new("b.webp")).unwrap(), "image/webp");
        assert_eq!(image_mime(Path::new("c.gif")).unwrap(), "image/gif");
        assert!(image_mime(Path::new("notes.txt")).is_err());
    }
}
