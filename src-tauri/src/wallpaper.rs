// Wallpaper is sampled by the glass material only. The shell supplies both
// the image and its monitor rectangle; no application windows are captured.
use serde::Serialize;
use tauri::{AppHandle, Manager};
use windows::core::{PCWSTR, PWSTR};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL, COINIT_APARTMENTTHREADED};
use windows::Win32::UI::Shell::{DesktopWallpaper, IDesktopWallpaper};

#[derive(Serialize)]
pub struct MonitorImage {
    x: f64, y: f64, width: f64, height: f64, path: String, revision: u64, current: bool,
}

#[derive(Serialize)]
pub struct Backdrop {
    monitors: Vec<MonitorImage>, position: i32, color: String,
}

struct ShellString(PWSTR);
impl Drop for ShellString {
    fn drop(&mut self) { unsafe { CoTaskMemFree(Some(self.0.0.cast())) } }
}
struct Apartment;
impl Drop for Apartment {
    fn drop(&mut self) { unsafe { CoUninitialize() } }
}

#[tauri::command]
pub async fn desktop_backdrop(app: AppHandle, window: tauri::WebviewWindow) -> Result<Backdrop, String> {
    let layer = app.get_webview_window("desktop").ok_or("missing desktop")?;
    let scale = layer.scale_factor().map_err(|e| e.to_string())?;
    let monitor = if window.label() == "launchpad" {
        window.current_monitor().ok().flatten().map(|m| (m.position().x, m.position().y))
    } else { None };
    tauri::async_runtime::spawn_blocking(move || read(&app, scale, monitor).map_err(|e| e.to_string()))
        .await.map_err(|e| e.to_string())?
}

fn read(app: &AppHandle, scale: f64, monitor: Option<(i32, i32)>) -> windows::core::Result<Backdrop> {
    let (left, top, _, _) = crate::win32::virtual_desktop_bounds();
    unsafe {
        CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
        let _apartment = Apartment;
        let shell: IDesktopWallpaper = CoCreateInstance(&DesktopWallpaper, None, CLSCTX_ALL)?;
        let color = shell.GetBackgroundColor()?.0;
        let mut result = Backdrop {
            position: shell.GetPosition()?.0,
            color: format!("#{:02x}{:02x}{:02x}", color & 255, (color >> 8) & 255, (color >> 16) & 255),
            monitors: Vec::new(),
        };
        for index in 0..shell.GetMonitorDevicePathCount()? {
            let id = ShellString(shell.GetMonitorDevicePathAt(index)?);
            let device = PCWSTR(id.0.0);
            let Ok(rect) = shell.GetMonitorRECT(device) else { continue };
            let mut path = String::new();
            let mut revision = 0;
            if let Ok(value) = shell.GetWallpaper(device) {
                let owned = ShellString(value);
                if !owned.0.is_null() {
                    let candidate = owned.0.to_string()?;
                    if let Ok(meta) = std::fs::metadata(&candidate) {
                        if meta.is_file() && app.asset_protocol_scope().allow_file(&candidate).is_ok() {
                            revision = meta.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_secs());
                            path = candidate;
                        }
                    }
                }
            }
            result.monitors.push(MonitorImage {
                x: f64::from(rect.left-left)/scale, y: f64::from(rect.top-top)/scale,
                width: f64::from(rect.right-rect.left)/scale, height: f64::from(rect.bottom-rect.top)/scale,
                path, revision, current: monitor == Some((rect.left, rect.top)),
            });
        }
        Ok(result)
    }
}
