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

#[tauri::command]
pub fn set_app_icon(window: tauri::WebviewWindow, mood: String) -> Result<(), String> {
    let rgba = match mood.as_str() {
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
    window
        .set_icon(tauri::image::Image::new(rgba, ICON_SIZE, ICON_SIZE))
        .map_err(|error| error.to_string())
}
