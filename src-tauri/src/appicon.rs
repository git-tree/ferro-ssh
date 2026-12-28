//! Runtime window / taskbar icon switching for the TTY Faces default icon picker.

use std::sync::Mutex;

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
const ICO_SIZES: [u32; 7] = [16, 24, 32, 48, 64, 128, 256];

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
fn encode_ico_bmp(rgba: &[u8], size: u32) -> Vec<u8> {
    let xor_size = (size * size * 4) as usize;
    let mask_stride = ((size + 31) / 32) * 4;
    let mask_size = (mask_stride * size) as usize;
    let mut out = Vec::with_capacity(40 + xor_size + mask_size);

    out.extend_from_slice(&40u32.to_le_bytes());
    out.extend_from_slice(&(size as i32).to_le_bytes());
    out.extend_from_slice(&((size * 2) as i32).to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes());
    out.extend_from_slice(&32u16.to_le_bytes());
    out.extend_from_slice(&0u32.to_le_bytes());
    out.extend_from_slice(&(xor_size as u32).to_le_bytes());
    out.extend_from_slice(&0i32.to_le_bytes());
    out.extend_from_slice(&0i32.to_le_bytes());
    out.extend_from_slice(&0u32.to_le_bytes());
    out.extend_from_slice(&0u32.to_le_bytes());

    for y in (0..size).rev() {
        for x in 0..size {
            let i = ((y * size + x) * 4) as usize;
            out.extend_from_slice(&[rgba[i + 2], rgba[i + 1], rgba[i], rgba[i + 3]]);
        }
    }
    out.resize(40 + xor_size + mask_size, 0);
    out
}

#[cfg(windows)]
fn encode_ico(rgba: &[u8]) -> Vec<u8> {
    let images: Vec<(u32, Vec<u8>)> = ICO_SIZES
        .iter()
        .map(|&size| {
            let scaled = if size == ICON_SIZE {
                rgba.to_vec()
            } else {
                scale_rgba(rgba, ICON_SIZE, size)
            };
            (size, encode_ico_bmp(&scaled, size))
        })
        .collect();

    let mut offset = 6 + 16 * images.len() as u32;
    let mut out = Vec::new();
    out.extend_from_slice(&0u16.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes());
    out.extend_from_slice(&(images.len() as u16).to_le_bytes());
    for (size, data) in &images {
        let dim = if *size >= 256 { 0 } else { *size as u8 };
        out.push(dim);
        out.push(dim);
        out.push(0);
        out.push(0);
        out.extend_from_slice(&1u16.to_le_bytes());
        out.extend_from_slice(&32u16.to_le_bytes());
        out.extend_from_slice(&(data.len() as u32).to_le_bytes());
        out.extend_from_slice(&offset.to_le_bytes());
        offset += data.len() as u32;
    }
    for (_, data) in images {
        out.extend_from_slice(&data);
    }
    out
}

#[cfg(windows)]
fn write_mood_ico(window: &tauri::WebviewWindow, mood: &str, rgba: &[u8]) -> Result<std::path::PathBuf, String> {
    use tauri::Manager;

    let dir = window
        .app_handle()
        .path()
        .app_local_data_dir()
        .map_err(|error| format!("无法获取应用数据目录：{error}"))?
        .join("icons");
    std::fs::create_dir_all(&dir).map_err(|error| format!("无法创建图标目录：{error}"))?;
    let path = dir.join(format!("{mood}.ico"));
    std::fs::write(&path, encode_ico(rgba)).map_err(|error| format!("无法写入任务栏图标：{error}"))?;
    Ok(path)
}

#[cfg(windows)]
struct AppliedIcons {
    small: isize,
    big: isize,
    small2: isize,
}

#[cfg(windows)]
static APPLIED_ICONS: Mutex<AppliedIcons> = Mutex::new(AppliedIcons {
    small: 0,
    big: 0,
    small2: 0,
});

#[cfg(windows)]
fn apply_windows_window_icons(window: &tauri::WebviewWindow, rgba: &[u8]) -> Result<(), String> {
    use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
    use windows::Win32::Graphics::Gdi::{CreateBitmap, DeleteObject};
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateIconIndirect, DestroyIcon, SendMessageW, HICON, ICONINFO, ICON_BIG, ICON_SMALL,
        ICON_SMALL2, WM_SETICON,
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
    let small2 = create_hicon(&scale_rgba(rgba, ICON_SIZE, 16), 16)?;
    unsafe {
        SendMessageW(
            hwnd,
            WM_SETICON,
            Some(WPARAM(ICON_SMALL as usize)),
            Some(LPARAM(small.0 as isize)),
        );
        SendMessageW(
            hwnd,
            WM_SETICON,
            Some(WPARAM(ICON_BIG as usize)),
            Some(LPARAM(big.0 as isize)),
        );
        SendMessageW(
            hwnd,
            WM_SETICON,
            Some(WPARAM(ICON_SMALL2 as usize)),
            Some(LPARAM(small2.0 as isize)),
        );
    }

    if let Ok(mut applied) = APPLIED_ICONS.lock() {
        unsafe {
            if applied.small != 0 {
                let _ = DestroyIcon(HICON(applied.small as _));
            }
            if applied.big != 0 {
                let _ = DestroyIcon(HICON(applied.big as _));
            }
            if applied.small2 != 0 {
                let _ = DestroyIcon(HICON(applied.small2 as _));
            }
        }
        applied.small = small.0 as isize;
        applied.big = big.0 as isize;
        applied.small2 = small2.0 as isize;
    }
    Ok(())
}

#[cfg(windows)]
fn ensure_com() {
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_APARTMENTTHREADED};
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
    }
}

#[cfg(windows)]
fn propvariant_lpwstr(value: &str) -> Result<windows::Win32::System::Com::StructuredStorage::PROPVARIANT, String> {
    use windows::core::PWSTR;
    use windows::Win32::System::Com::CoTaskMemAlloc;
    use windows::Win32::System::Com::StructuredStorage::PROPVARIANT;
    use windows::Win32::System::Variant::VT_LPWSTR;

    let mut wide: Vec<u16> = value.encode_utf16().collect();
    wide.push(0);
    unsafe {
        let ptr = CoTaskMemAlloc(wide.len() * 2) as *mut u16;
        if ptr.is_null() {
            return Err("无法分配任务栏图标路径".to_string());
        }
        std::ptr::copy_nonoverlapping(wide.as_ptr(), ptr, wide.len());
        let mut pv = PROPVARIANT::default();
        let inner = &mut *pv.Anonymous.Anonymous;
        inner.vt = VT_LPWSTR;
        inner.Anonymous.pwszVal = PWSTR(ptr);
        Ok(pv)
    }
}

#[cfg(windows)]
fn apply_windows_relaunch_icon(window: &tauri::WebviewWindow, ico_path: &std::path::Path) -> Result<(), String> {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Storage::EnhancedStorage::PKEY_AppUserModel_RelaunchIconResource;
    use windows::Win32::UI::Shell::PropertiesSystem::{IPropertyStore, SHGetPropertyStoreForWindow};

    ensure_com();
    let hwnd = window.hwnd().map_err(|error| error.to_string())?;
    let hwnd = HWND(hwnd.0);
    let resource = format!("{},0", ico_path.display());
    unsafe {
        let store: IPropertyStore =
            SHGetPropertyStoreForWindow(hwnd).map_err(|error| format!("无法读取窗口属性：{error}"))?;
        let value = propvariant_lpwstr(&resource)?;
        store
            .SetValue(&PKEY_AppUserModel_RelaunchIconResource, &value)
            .map_err(|error| format!("无法设置任务栏图标：{error}"))?;
        store
            .Commit()
            .map_err(|error| format!("无法提交任务栏图标：{error}"))?;
    }
    Ok(())
}

#[cfg(windows)]
fn wide_path(path: &std::path::Path) -> Vec<u16> {
    use std::os::windows::ffi::OsStrExt;
    path.as_os_str().encode_wide().chain(std::iter::once(0)).collect()
}

#[cfg(windows)]
fn same_exe_path(left: &std::path::Path, right: &std::path::Path) -> bool {
    let normalize = |path: &std::path::Path| {
        std::fs::canonicalize(path)
            .unwrap_or_else(|_| path.to_path_buf())
            .to_string_lossy()
            .trim_start_matches(r"\\?\")
            .to_ascii_lowercase()
    };
    normalize(left) == normalize(right)
}

#[cfg(windows)]
fn shortcut_targets_current_exe(link_path: &std::path::Path, exe_path: &std::path::Path) -> bool {
    use windows::core::{Interface, PCWSTR};
    use windows::Win32::System::Com::{CoCreateInstance, IPersistFile, CLSCTX_INPROC_SERVER, STGM_READ};
    use windows::Win32::UI::Shell::{IShellLinkW, ShellLink, SLGP_RAWPATH};

    unsafe {
        let Ok(link) = CoCreateInstance::<_, IShellLinkW>(&ShellLink, None, CLSCTX_INPROC_SERVER) else {
            return false;
        };
        let Ok(persist) = link.cast::<IPersistFile>() else {
            return false;
        };
        let wide = wide_path(link_path);
        if persist.Load(PCWSTR(wide.as_ptr()), STGM_READ).is_err() {
            return false;
        }
        let mut buf = [0u16; 1024];
        if link
            .GetPath(&mut buf, std::ptr::null_mut(), SLGP_RAWPATH.0 as u32)
            .is_err()
        {
            return false;
        }
        let len = buf.iter().position(|ch| *ch == 0).unwrap_or(buf.len());
        let target = String::from_utf16_lossy(&buf[..len]);
        if target.is_empty() {
            return false;
        }
        same_exe_path(std::path::Path::new(&target), exe_path)
    }
}

#[cfg(windows)]
fn update_shortcut_icon(link_path: &std::path::Path, ico_path: &std::path::Path) -> Result<(), String> {
    use windows::core::{Interface, PCWSTR};
    use windows::Win32::System::Com::{CoCreateInstance, IPersistFile, CLSCTX_INPROC_SERVER, STGM_READWRITE};
    use windows::Win32::UI::Shell::{IShellLinkW, ShellLink};

    unsafe {
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)
            .map_err(|error| error.to_string())?;
        let persist: IPersistFile = link.cast().map_err(|error| error.to_string())?;
        let wide_link = wide_path(link_path);
        persist
            .Load(PCWSTR(wide_link.as_ptr()), STGM_READWRITE)
            .map_err(|error| error.to_string())?;
        let wide_icon = wide_path(ico_path);
        link.SetIconLocation(PCWSTR(wide_icon.as_ptr()), 0)
            .map_err(|error| error.to_string())?;
        persist
            .Save(PCWSTR(wide_link.as_ptr()), true)
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[cfg(windows)]
fn collect_shortcut_candidates() -> Vec<std::path::PathBuf> {
    let mut roots = Vec::new();
    if let Some(appdata) = std::env::var_os("APPDATA") {
        let appdata = std::path::PathBuf::from(appdata);
        roots.push(appdata.join(r"Microsoft\Windows\Start Menu\Programs"));
        roots.push(appdata.join(r"Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar"));
    }
    if let Some(program_data) = std::env::var_os("ProgramData") {
        roots.push(std::path::PathBuf::from(program_data).join(r"Microsoft\Windows\Start Menu\Programs"));
    }
    if let Some(profile) = std::env::var_os("USERPROFILE") {
        roots.push(std::path::PathBuf::from(profile).join("Desktop"));
    }
    if let Some(public) = std::env::var_os("PUBLIC") {
        roots.push(std::path::PathBuf::from(public).join("Desktop"));
    }

    let mut links = Vec::new();
    for root in roots {
        collect_lnk_files(&root, &mut links);
    }
    links
}

#[cfg(windows)]
fn collect_lnk_files(root: &std::path::Path, out: &mut Vec<std::path::PathBuf>) {
    let Ok(entries) = std::fs::read_dir(root) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_lnk_files(&path, out);
        } else if path
            .extension()
            .and_then(|ext| ext.to_str())
            .is_some_and(|ext| ext.eq_ignore_ascii_case("lnk"))
        {
            out.push(path);
        }
    }
}

#[cfg(windows)]
fn notify_shell_icon_changed(path: &std::path::Path) {
    use windows::Win32::UI::Shell::{SHChangeNotify, SHCNE_ASSOCCHANGED, SHCNE_UPDATEITEM, SHCNF_PATHW};

    let wide = wide_path(path);
    unsafe {
        SHChangeNotify(
            SHCNE_UPDATEITEM,
            SHCNF_PATHW,
            Some(wide.as_ptr().cast()),
            None,
        );
        SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_PATHW, None, None);
    }
}

#[cfg(windows)]
fn apply_windows_shortcut_icons(ico_path: &std::path::Path) {
    let Ok(exe_path) = std::env::current_exe() else {
        return;
    };
    for link in collect_shortcut_candidates() {
        if shortcut_targets_current_exe(&link, &exe_path) {
            if update_shortcut_icon(&link, ico_path).is_ok() {
                notify_shell_icon_changed(&link);
            }
        }
    }
    notify_shell_icon_changed(ico_path);
}

#[cfg(windows)]
fn apply_windows_taskbar_icon(
    window: &tauri::WebviewWindow,
    mood: &str,
    rgba: &[u8],
) -> Result<(), String> {
    apply_windows_window_icons(window, rgba)?;
    let ico_path = write_mood_ico(window, mood, rgba)?;
    apply_windows_relaunch_icon(window, &ico_path)?;
    apply_windows_shortcut_icons(&ico_path);
    Ok(())
}

#[tauri::command]
pub fn set_app_icon(window: tauri::WebviewWindow, mood: String) -> Result<(), String> {
    let rgba = icon_rgba(&mood)?;
    window
        .set_icon(tauri::image::Image::new(rgba, ICON_SIZE, ICON_SIZE))
        .map_err(|error| error.to_string())?;
    #[cfg(windows)]
    apply_windows_taskbar_icon(&window, &mood, rgba)?;
    #[cfg(not(windows))]
    let _ = mood;
    Ok(())
}
