use std::{
    sync::{mpsc, Mutex},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

#[cfg(windows)]
mod fullscreen;

const LABEL: &str = "top-shelf";
const TICK: Duration = Duration::from_millis(80);

#[derive(Clone, Copy)]
struct Frame {
    x: i32,
    y: i32,
    width: i32,
    height: i32,
    scale: f64,
}
impl Frame {
    fn primary(app: &AppHandle) -> Result<Self, String> {
        let monitor = app
            .primary_monitor()
            .map_err(|e| e.to_string())?
            .ok_or("主显示器暂不可用")?;
        let area = monitor.work_area();
        let scale = monitor.scale_factor();
        let width = ((216. * scale).round() as i32).min(area.size.width as i32);
        let height = ((38. * scale).round() as i32).min(area.size.height as i32);
        Ok(Self {
            x: area.position.x + (area.size.width as i32 - width) / 2,
            y: area.position.y,
            width,
            height,
            scale,
        })
    }
    fn near_edge(self, x: f64, y: f64) -> bool {
        (x - f64::from(self.x + self.width / 2)).abs() <= 52. * self.scale
            && y >= f64::from(self.y)
            && y < f64::from(self.y) + 4. * self.scale
    }
    fn contains(self, x: f64, y: f64) -> bool {
        x >= f64::from(self.x)
            && x < f64::from(self.x + self.width)
            && y >= f64::from(self.y)
            && y < f64::from(self.y + self.height)
    }
    fn place(self, window: &WebviewWindow) -> Result<(), String> {
        window
            .set_size(tauri::PhysicalSize::new(
                self.width as u32,
                self.height as u32,
            ))
            .map_err(|e| e.to_string())?;
        window
            .set_position(tauri::PhysicalPosition::new(self.x, self.y))
            .map_err(|e| e.to_string())
    }
}

struct Control {
    enabled: bool,
    reply: mpsc::Sender<Result<(), String>>,
}
static WORKER: Mutex<Option<mpsc::Sender<Control>>> = Mutex::new(None);

fn show(app: &AppHandle, frame: Frame) -> Result<(), String> {
    let window = match app.get_webview_window(LABEL) {
        Some(window) => window,
        // WebView2 registers its Explorer drop target only if created visible.
        None => {
            WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("index.html#top-shelf".into()))
                .title("Nestra 顶部收纳栏")
                .decorations(false)
                .transparent(true)
                .shadow(false)
                .skip_taskbar(true)
                .always_on_top(true)
                .resizable(false)
                .focusable(false)
                .focused(false)
                .position(
                    f64::from(frame.x) / frame.scale,
                    f64::from(frame.y) / frame.scale,
                )
                .inner_size(
                    f64::from(frame.width) / frame.scale,
                    f64::from(frame.height) / frame.scale,
                )
                .visible(true)
                .build()
                .map_err(|e| e.to_string())?
        }
    };
    frame.place(&window)?;
    window.show().map_err(|e| e.to_string())?;
    let _ = app.emit_to(LABEL, "nestra://shelf-open", ());
    Ok(())
}

fn hide(app: &AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(LABEL) {
        window.hide().map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn track(app: AppHandle, commands: mpsc::Receiver<Control>) {
    let mut frame: Option<Frame> = None;
    let mut visible = false;
    let mut since = None;
    loop {
        let command = if frame.is_none() {
            match commands.recv() {
                Ok(value) => Some(value),
                Err(_) => return,
            }
        } else {
            match commands.recv_timeout(TICK) {
                Ok(value) => Some(value),
                Err(mpsc::RecvTimeoutError::Timeout) => None,
                Err(mpsc::RecvTimeoutError::Disconnected) => return,
            }
        };
        if let Some(control) = command {
            frame = None;
            visible = false;
            since = None;
            let result = hide(&app).and_then(|()| {
                if control.enabled && !crate::session::is_paused() {
                    frame = Some(Frame::primary(&app)?);
                }
                Ok(())
            });
            let _ = control.reply.send(result);
            continue;
        }
        let Some(f) = frame else { continue };
        if crate::shutdown::in_progress() || crate::session::is_paused() {
            if visible {
                let _ = hide(&app);
                visible = false;
            }
            since = None;
            continue;
        }
        let Ok(cursor) = app.cursor_position() else {
            continue;
        };
        // The closed state has no window hit region. The top edge remains
        // clickable in the foreground app while we observe the cursor.
        let want_open = if visible {
            f.contains(cursor.x, cursor.y)
        } else {
            f.near_edge(cursor.x, cursor.y)
        };
        #[cfg(windows)]
        if (want_open || visible) && fullscreen::at_point(f.x + f.width / 2, f.y) {
            if visible && hide(&app).is_ok() {
                visible = false;
            }
            since = None;
            continue;
        }
        if want_open == visible {
            since = None;
            continue;
        }
        let delay = Duration::from_millis(if visible { 360 } else { 110 });
        if since.get_or_insert_with(Instant::now).elapsed() < delay {
            continue;
        }
        let result = if want_open { show(&app, f) } else { hide(&app) };
        if result.is_ok() {
            visible = want_open;
        } else if let Err(error) = result {
            eprintln!("顶部收纳栏：{error}");
        }
        since = None;
    }
}

#[tauri::command]
pub async fn sync_top_shelf(
    app: AppHandle,
    window: WebviewWindow,
    enabled: bool,
) -> Result<(), String> {
    if window.label() != "desktop" {
        return Err("仅桌面层管理顶部收纳栏".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let mut worker = WORKER.lock().map_err(|e| e.to_string())?;
        if worker.is_none() {
            if !enabled {
                return Ok(());
            }
            let (tx, rx) = mpsc::channel();
            std::thread::Builder::new()
                .name("nestra-top-edge".into())
                .spawn(move || track(app, rx))
                .map_err(|e| e.to_string())?;
            *worker = Some(tx);
        }
        let (reply, answer) = mpsc::channel();
        worker
            .as_ref()
            .unwrap()
            .send(Control { enabled, reply })
            .map_err(|e| e.to_string())?;
        drop(worker);
        answer.recv().map_err(|e| e.to_string())?
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_the_top_centre_triggers_and_the_entire_open_strip_keeps_it_visible() {
        let f = Frame {
            x: -1200,
            y: 48,
            width: 324,
            height: 57,
            scale: 1.5,
        };
        assert!(f.near_edge(-1038., 48.));
        assert!(!f.near_edge(-1038., 54.));
        assert!(!f.near_edge(-1200., 48.));
        assert!(f.contains(-1199., 104.));
        assert!(!f.contains(-1038., 105.));
    }
}
