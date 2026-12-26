//! Runtime window / taskbar icon switching for the TTY Faces default icon picker.

static LOVE_ICON: &[u8] = include_bytes!("../resources/face-icons/love.rgba");
static HAPPY_ICON: &[u8] = include_bytes!("../resources/face-icons/happy.rgba");
static CAT_ICON: &[u8] = include_bytes!("../resources/face-icons/cat.rgba");
static WINK_ICON: &[u8] = include_bytes!("../resources/face-icons/wink.rgba");
static WOW_ICON: &[u8] = include_bytes!("../resources/face-icons/wow.rgba");
static IDLE_ICON: &[u8] = include_bytes!("../resources/face-icons/idle.rgba");
static CONFUSED_ICON: &[u8] = include_bytes!("../resources/face-icons/confused.rgba");
static SLEEPY_ICON: &[u8] = include_bytes!("../resources/face-icons/sleepy.rgba");
static ERROR_ICON: &[u8] = include_bytes!("../resources/face-icons/error.rgba");

const ICON_SIZE: u32 = 128;

fn icon_rgba(mood: &str) -> Result<&'static [u8], String> {
    let rgba = match mood {
        "love" => LOVE_ICON,
        "happy" => HAPPY_ICON,
        "cat" => CAT_ICON,
        "wink" => WINK_ICON,
        "wow" => WOW_ICON,
        "idle" => IDLE_ICON,
        "confused" => CONFUSED_ICON,
        "sleepy" => SLEEPY_ICON,
        "error" => ERROR_ICON,
        _ => return Err(format!("unknown TTY Faces icon: {mood}")),
    };
    let expected_len = (ICON_SIZE as usize) * (ICON_SIZE as usize) * 4;
    if rgba.len() != expected_len {
        return Err("embedded TTY Faces icon has an unexpected size".to_string());
    }
    Ok(rgba)
}

#[cfg(windows)]
fn scale_rgba(src: &[u8], src_size: u32, dst_size: u32) -> Vec<u8> {
    let mut out = vec![0u8; (dst_size * dst_size * 4) as usize];
    for y in 0..dst_size {
        for x in 0..dst_size {
            let src_x = x * src_size / dst_size;
            let src_y = y * src_size / dst_size;
            let src_i = ((src_y * src_size + src_x) * 4) as usize;
            let dst_i = ((y * dst_size + x) * 4) as usize;
            out[dst_i..dst_i + 4].copy_from_slice(&src[src_i..src_i + 4]);
        }
    }
    out
}

#[cfg(windows)]
fn apply_windows_taskbar_icon(window: &tauri::WebviewWindow, rgba: &[u8]) -> Result<(), String> {
    use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
    use windows::Win32::Graphics::Gdi::{CreateBitmap, DeleteObject};
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateIconIndirect, DestroyIcon, SendMessageW, HICON, ICONINFO, ICON_BIG, ICON_SMALL,
        WM_SETICON,
    };

    fn create_hicon(rgba: &[u8], size: u32) -> Result<HICON, String> {
        let mut bgra = Vec::with_capacity(rgba.len());
        for pixel in rgba.chunks_exact(4) {
            bgra.extend_from_slice(&[pixel[2], pixel[1], pixel[0], pixel[3]]);
        }
        unsafe {
            let color = CreateBitmap(size as i32, size as i32, 1, 32, Some(bgra.as_ptr().cast()));
            let mask = CreateBitmap(size as i32, size as i32, 1, 1, None);
            if color.is_invalid() || mask.is_invalid() {
                if !color.is_invalid() {
                    let _ = DeleteObject(color.into());
                }
                if !mask.is_invalid() {
                    let _ = DeleteObject(mask.into());
                }
                return Err("无法创建任务栏图标位图".to_string());
            }
            let info = ICONINFO {
                fIcon: true.into(),
                xHotspot: 0,
                yHotspot: 0,
                hbmMask: mask,
                hbmColor: color,
            };
            let icon = CreateIconIndirect(&info).map_err(|error| error.to_string())?;
            let _ = DeleteObject(color.into());
            let _ = DeleteObject(mask.into());
            Ok(icon)
        }
    }

    let hwnd = window.hwnd().map_err(|error| error.to_string())?;
    let hwnd = HWND(hwnd.0);
    let small = create_hicon(&scale_rgba(rgba, ICON_SIZE, 16), 16)?;
    let big = create_hicon(&scale_rgba(rgba, ICON_SIZE, 32), 32)?;
    unsafe {
        let previous_small = SendMessageW(
            hwnd,
            WM_SETICON,
            Some(WPARAM(ICON_SMALL as usize)),
            Some(LPARAM(small.0 as isize)),
        );
        let previous_big = SendMessageW(
            hwnd,
            WM_SETICON,
            Some(WPARAM(ICON_BIG as usize)),
            Some(LPARAM(big.0 as isize)),
        );
        if previous_small.0 != 0 {
            let _ = DestroyIcon(HICON(previous_small.0 as _));
        }
        if previous_big.0 != 0 {
            let _ = DestroyIcon(HICON(previous_big.0 as _));
        }
    }
    Ok(())
}

#[tauri::command]
pub fn set_app_icon(window: tauri::WebviewWindow, mood: String) -> Result<(), String> {
    let rgba = icon_rgba(&mood)?;
    window
        .set_icon(tauri::image::Image::new(rgba, ICON_SIZE, ICON_SIZE))
        .map_err(|error| error.to_string())?;
    #[cfg(windows)]
    apply_windows_taskbar_icon(&window, rgba)?;
    Ok(())
}
