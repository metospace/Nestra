// Foreground and frame-bounds checks adapted from Atrium Desktop's shell/displays
// (MIT, see public/assets/Atrium-LICENSE.txt).
use std::mem::size_of;
use windows::Win32::{
    Foundation::{POINT, RECT},
    Graphics::{
        Dwm::{DwmGetWindowAttribute, DWMWA_EXTENDED_FRAME_BOUNDS},
        Gdi::{GetMonitorInfoW, MonitorFromPoint, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONULL},
    },
    UI::{
        Shell::{SHQueryUserNotificationState, QUNS_RUNNING_D3D_FULL_SCREEN},
        WindowsAndMessaging::{
            GetAncestor, GetClassNameW, GetForegroundWindow, GetWindowLongW, GetWindowRect,
            GetWindowThreadProcessId, IsIconic, IsWindowVisible, IsZoomed, GA_ROOT, GWL_STYLE, WS_CAPTION,
        },
    },
};

fn covers(bounds: RECT, screen: RECT) -> bool {
    bounds.left <= screen.left && bounds.top <= screen.top &&
        bounds.right >= screen.right && bounds.bottom >= screen.bottom
}

fn fills_screen(window: RECT, extended: Option<RECT>, screen: RECT, work: RECT, maximized_with_caption: bool) -> bool {
    covers(window, screen) && (!maximized_with_caption ||
        (work != screen && extended.is_some_and(|frame| covers(frame, screen))))
}

pub(super) fn at_point(x: i32, y: i32) -> bool {
    unsafe {
        let window = GetAncestor(GetForegroundWindow(), GA_ROOT);
        if window.0.is_null() {
            // Foreground is changing hands. Recheck on the next edge tick.
            return true;
        }
        let mut pid = 0;
        GetWindowThreadProcessId(window, Some(&mut pid));
        if pid == std::process::id() || !IsWindowVisible(window).as_bool() || IsIconic(window).as_bool() {
            return false;
        }
        let monitor = MonitorFromPoint(POINT { x, y }, MONITOR_DEFAULTTONULL);
        if monitor.0.is_null() || MonitorFromWindow(window, MONITOR_DEFAULTTONULL) != monitor {
            return false;
        }
        let mut class = [0u16; 64];
        let len = GetClassNameW(window, &mut class) as usize;
        let class = String::from_utf16_lossy(&class[..len]);
        if matches!(class.as_str(), "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd") {
            return false;
        }
        if SHQueryUserNotificationState().is_ok_and(|state| state == QUNS_RUNNING_D3D_FULL_SCREEN) {
            return true;
        }
        let mut info = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() };
        let mut rect = RECT::default();
        if !GetMonitorInfoW(monitor, &mut info).as_bool() || GetWindowRect(window, &mut rect).is_err() {
            return false;
        }
        let caption = GetWindowLongW(window, GWL_STYLE) as u32 & WS_CAPTION.0 == WS_CAPTION.0;
        let mut frame = RECT::default();
        let extended = DwmGetWindowAttribute(window, DWMWA_EXTENDED_FRAME_BOUNDS,
            (&raw mut frame).cast(), size_of::<RECT>() as u32).ok().map(|()| frame);
        fills_screen(rect, extended, info.rcMonitor, info.rcWork, caption && IsZoomed(window).as_bool())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fullscreen_and_maximized_windows_on_a_negative_origin_monitor() {
        let screen = RECT { left: -1920, top: 0, right: 0, bottom: 1080 };
        let work = RECT { bottom: 1040, ..screen };
        let inflated = RECT { left: -1928, top: -8, right: 8, bottom: 1088 };
        assert!(fills_screen(screen, None, screen, work, false));
        assert!(!fills_screen(work, Some(work), screen, work, false));
        assert!(!fills_screen(inflated, Some(work), screen, work, true));
        assert!(!fills_screen(inflated, Some(screen), screen, screen, true));
        assert!(fills_screen(inflated, Some(screen), screen, work, true));
        assert!(!fills_screen(inflated, None, screen, work, true));
        let other = RECT { left: 0, top: 0, right: 1920, bottom: 1080 };
        assert!(!fills_screen(other, None, screen, work, false));
    }
}
