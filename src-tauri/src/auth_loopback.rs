use serde::{Deserialize, Serialize};
use std::collections::hash_map::RandomState;
use std::hash::{BuildHasher, Hasher};
use std::io::{ErrorKind, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    mpsc, Arc,
};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::Manager;
use tauri_plugin_opener::OpenerExt;

const AUTH_TIMEOUT_SECS: u64 = 180;
const MAX_REQUEST_BYTES: usize = 65_536;
const FIREBASE_CDN_VERSION: &str = "11.10.0";

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoopbackFirebaseConfig {
    pub api_key: String,
    pub auth_domain: String,
    pub project_id: String,
    pub app_id: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoopbackAuthResult {
    pub id_token: String,
    pub access_token: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CallbackPayload {
    state: String,
    id_token: String,
    access_token: Option<String>,
}

fn generate_state_nonce() -> String {
    let mut parts = [0u64; 2];
    for (idx, slot) in parts.iter_mut().enumerate() {
        let mut hasher = RandomState::new().build_hasher();
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        hasher.write_u128(nanos);
        hasher.write_u32(std::process::id());
        hasher.write_usize(idx);
        *slot = hasher.finish();
    }
    format!("{:016x}{:016x}", parts[0], parts[1])
}

fn build_auth_bridge_html(config: &LoopbackFirebaseConfig, state: &str) -> Result<String, String> {
    let config_json = serde_json::to_string(config)
        .map_err(|e| format!("Firebase 설정 직렬화 실패: {e}"))?
        .replace("</", "<\\/");
    let state_json = serde_json::to_string(state)
        .map_err(|e| format!("상태 토큰 직렬화 실패: {e}"))?;

    Ok(format!(
        r#"<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>MemoDesk — Google 로그인</title>
  <style>
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Malgun Gothic", sans-serif;
      background: #f4f4f5;
      color: #18181b;
      padding: 24px;
    }}
    .card {{
      width: 100%;
      max-width: 420px;
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 16px;
      padding: 28px;
      box-shadow: 0 12px 32px rgba(24, 24, 27, 0.08);
      text-align: center;
    }}
    .badge {{
      display: inline-block;
      font-size: 11px;
      font-weight: 600;
      color: #52525b;
      background: #f4f4f5;
      border: 1px solid #e4e4e7;
      border-radius: 999px;
      padding: 4px 10px;
      margin-bottom: 12px;
    }}
    h1 {{
      margin: 0 0 8px;
      font-size: 20px;
      font-weight: 700;
    }}
    p {{
      margin: 0 0 20px;
      font-size: 13.5px;
      line-height: 1.55;
      color: #52525b;
    }}
    button {{
      width: 100%;
      height: 44px;
      border: none;
      border-radius: 10px;
      background: #18181b;
      color: #fafafa;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      transition: opacity 0.15s ease;
    }}
    button:hover {{ opacity: 0.9; }}
    button:disabled {{ opacity: 0.55; cursor: not-allowed; }}
    .status {{
      margin-top: 14px;
      font-size: 12.5px;
      color: #52525b;
      min-height: 18px;
      word-break: keep-all;
    }}
    .status.ok {{ color: #15803d; font-weight: 600; }}
    .status.err {{ color: #dc2626; }}
  </style>
</head>
<body>
  <main class="card">
    <span class="badge">MemoDesk 데스크톱 안전 인증</span>
    <h1>Google 계정으로 로그인</h1>
    <p>아래 버튼을 눌러 Google 계정을 선택하면 MemoDesk 앱으로 자동 연결됩니다.</p>
    <button id="login-btn" type="button">Google 계정으로 계속하기</button>
    <div id="status" class="status">로그인 준비 완료</div>
  </main>

  <script type="module">
    import {{ initializeApp }} from "https://www.gstatic.com/firebasejs/{FIREBASE_CDN_VERSION}/firebase-app.js";
    import {{ getAuth, GoogleAuthProvider, signInWithPopup }} from "https://www.gstatic.com/firebasejs/{FIREBASE_CDN_VERSION}/firebase-auth.js";

    const firebaseConfig = {config_json};
    const expectedState = {state_json};

    const btn = document.getElementById("login-btn");
    const statusEl = document.getElementById("status");

    const app = initializeApp(firebaseConfig);
    const auth = getAuth(app);
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({{ prompt: "select_account" }});

    async function runLogin() {{
      btn.disabled = true;
      statusEl.className = "status";
      statusEl.textContent = "Google 로그인 팝업을 여는 중...";
      try {{
        const result = await signInWithPopup(auth, provider);
        const cred = GoogleAuthProvider.credentialFromResult(result);
        if (!cred || !cred.idToken) {{
          throw new Error("Google 인증 토큰(idToken)을 받지 못했습니다.");
        }}
        statusEl.textContent = "MemoDesk 앱으로 인증을 전달하는 중...";
        const res = await fetch("/callback", {{
          method: "POST",
          headers: {{ "Content-Type": "application/json" }},
          body: JSON.stringify({{
            state: expectedState,
            idToken: cred.idToken,
            accessToken: cred.accessToken || null
          }})
        }});
        if (!res.ok) {{
          throw new Error("MemoDesk 로컬 콜백 전달 실패 (" + res.status + ")");
        }}
        statusEl.className = "status ok";
        statusEl.textContent = "로그인 완료! 이 브라우저 탭을 닫고 MemoDesk로 돌아가세요.";
        btn.textContent = "연결 완료";
        setTimeout(() => window.close(), 1200);
      }} catch (err) {{
        btn.disabled = false;
        statusEl.className = "status err";
        statusEl.textContent = "오류: " + (err && err.message ? err.message : String(err));
      }}
    }}

    btn.addEventListener("click", runLogin);
  </script>
</body>
</html>"#
    ))
}

fn send_response(stream: &mut TcpStream, status_line: &str, content_type: &str, body: &str) {
    let response = format!(
        "HTTP/1.1 {status_line}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(response.as_bytes());
    let _ = stream.flush();
}

struct ParsedHttpRequest {
    method: String,
    path: String,
    query: String,
    host: Option<String>,
    body: Vec<u8>,
}

fn read_http_request(stream: &mut TcpStream) -> Option<ParsedHttpRequest> {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(5)));

    let mut buffer = Vec::with_capacity(4096);
    let mut chunk = [0u8; 2048];
    let mut header_end: Option<usize> = None;

    while buffer.len() < MAX_REQUEST_BYTES {
        match stream.read(&mut chunk) {
            Ok(0) => break,
            Ok(n) => {
                buffer.extend_from_slice(&chunk[..n]);
                if let Some(pos) = buffer.windows(4).position(|w| w == b"\r\n\r\n") {
                    header_end = Some(pos + 4);
                    break;
                }
            }
            Err(_) => return None,
        }
    }

    let header_end = header_end?;
    let header_str = String::from_utf8_lossy(&buffer[..header_end]);
    let mut lines = header_str.lines();
    let request_line = lines.next()?;
    let mut parts = request_line.split_whitespace();
    let method = parts.next()?.to_string();
    let raw_path = parts.next()?.to_string();
    let (path_part, query_part) = raw_path
        .split_once('?')
        .map(|(p, q)| (p.to_string(), q.to_string()))
        .unwrap_or_else(|| (raw_path.clone(), String::new()));

    let mut content_length: usize = 0;
    let mut host: Option<String> = None;
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            let key = k.trim();
            if key.eq_ignore_ascii_case("content-length") {
                content_length = v.trim().parse::<usize>().unwrap_or(0);
            } else if key.eq_ignore_ascii_case("host") {
                host = Some(v.trim().to_ascii_lowercase());
            }
        }
    }

    let mut body = buffer[header_end..].to_vec();
    let target_len = content_length.min(MAX_REQUEST_BYTES);
    while body.len() < target_len {
        match stream.read(&mut chunk) {
            Ok(0) => break,
            Ok(n) => body.extend_from_slice(&chunk[..n]),
            Err(_) => break,
        }
    }
    body.truncate(target_len);

    Some(ParsedHttpRequest {
        method,
        path: path_part,
        query: query_part,
        host,
        body,
    })
}

fn is_allowed_loopback_host(host: Option<&str>, port: u16) -> bool {
    let Some(h) = host else {
        return false;
    };
    h == format!("localhost:{port}")
        || h == format!("127.0.0.1:{port}")
        || h == format!("[::1]:{port}")
}

fn has_valid_state_query(query: &str, expected_state: &str) -> bool {
    query.split('&').any(|pair| {
        pair.split_once('=')
            .map(|(k, v)| k == "state" && v == expected_state)
            .unwrap_or(false)
    })
}

fn handle_client(
    mut stream: TcpStream,
    html_body: &str,
    expected_state: &str,
    port: u16,
) -> Option<Result<LoopbackAuthResult, String>> {
    let req = read_http_request(&mut stream)?;

    if !is_allowed_loopback_host(req.host.as_deref(), port) {
        send_response(&mut stream, "403 Forbidden", "text/plain; charset=utf-8", "Forbidden Host");
        return None;
    }

    if req.method == "GET" && (req.path == "/" || req.path == "/auth") {
        if !has_valid_state_query(&req.query, expected_state) {
            send_response(&mut stream, "403 Forbidden", "text/plain; charset=utf-8", "Invalid state");
            return None;
        }
        send_response(&mut stream, "200 OK", "text/html; charset=utf-8", html_body);
        return None;
    }

    if req.method == "OPTIONS" && req.path == "/callback" {
        send_response(&mut stream, "204 No Content", "text/plain; charset=utf-8", "");
        return None;
    }

    if req.method == "POST" && req.path == "/callback" {
        match serde_json::from_slice::<CallbackPayload>(&req.body) {
            Ok(payload) => {
                if payload.state != expected_state {
                    send_response(
                        &mut stream,
                        "403 Forbidden",
                        "application/json",
                        r#"{"error":"invalid_state"}"#,
                    );
                    return None;
                }
                if payload.id_token.trim().is_empty() {
                    send_response(
                        &mut stream,
                        "400 Bad Request",
                        "application/json",
                        r#"{"error":"missing_id_token"}"#,
                    );
                    return None;
                }
                send_response(&mut stream, "200 OK", "application/json", r#"{"ok":true}"#);
                return Some(Ok(LoopbackAuthResult {
                    id_token: payload.id_token,
                    access_token: payload.access_token,
                }));
            }
            Err(err) => {
                send_response(
                    &mut stream,
                    "400 Bad Request",
                    "application/json",
                    r#"{"error":"invalid_payload"}"#,
                );
                return Some(Err(format!("인증 콜백 파싱 실패: {err}")));
            }
        }
    }

    send_response(&mut stream, "404 Not Found", "text/plain; charset=utf-8", "Not Found");
    None
}

fn spawn_listener_worker(
    listener: TcpListener,
    html_body: Arc<String>,
    expected_state: Arc<String>,
    port: u16,
    done: Arc<AtomicBool>,
    tx: mpsc::Sender<Result<LoopbackAuthResult, String>>,
    deadline: Instant,
) {
    let _ = listener.set_nonblocking(true);
    thread::spawn(move || {
        while !done.load(Ordering::Relaxed) && Instant::now() < deadline {
            match listener.accept() {
                Ok((stream, _)) => {
                    if let Some(outcome) = handle_client(stream, &html_body, &expected_state, port) {
                        done.store(true, Ordering::Relaxed);
                        let _ = tx.send(outcome);
                        return;
                    }
                }
                Err(e) if e.kind() == ErrorKind::WouldBlock => {
                    thread::sleep(Duration::from_millis(25));
                }
                Err(_) => {
                    thread::sleep(Duration::from_millis(50));
                }
            }
        }
    });
}

#[tauri::command]
pub async fn start_firebase_loopback_auth(
    app: tauri::AppHandle,
    config: LoopbackFirebaseConfig,
) -> Result<LoopbackAuthResult, String> {
    let state_nonce = generate_state_nonce();
    let html_body = build_auth_bridge_html(&config, &state_nonce)?;

    let listener_v4 = TcpListener::bind(("127.0.0.1", 0))
        .map_err(|e| format!("로컬 인증 포트 열기 실패: {e}"))?;
    let port = listener_v4
        .local_addr()
        .map_err(|e| format!("포트 확인 실패: {e}"))?
        .port();

    // Also bind IPv6 loopback on the same port when available so `http://localhost:<port>` responds instantly
    let listener_v6 = TcpListener::bind(("::1", port)).ok();

    let auth_url = format!("http://localhost:{port}/auth?state={state_nonce}");
    let done = Arc::new(AtomicBool::new(false));
    let html_arc = Arc::new(html_body);
    let state_arc = Arc::new(state_nonce);
    let deadline = Instant::now() + Duration::from_secs(AUTH_TIMEOUT_SECS);
    let (tx, rx) = mpsc::channel();

    spawn_listener_worker(
        listener_v4,
        Arc::clone(&html_arc),
        Arc::clone(&state_arc),
        port,
        Arc::clone(&done),
        tx.clone(),
        deadline,
    );
    if let Some(v6) = listener_v6 {
        spawn_listener_worker(
            v6,
            Arc::clone(&html_arc),
            Arc::clone(&state_arc),
            port,
            Arc::clone(&done),
            tx,
            deadline,
        );
    }

    app.opener()
        .open_url(&auth_url, None::<&str>)
        .map_err(|e| format!("시스템 브라우저를 열지 못했습니다: {e}"))?;

    let done_wait = Arc::clone(&done);
    let auth_result = tauri::async_runtime::spawn_blocking(move || {
        match rx.recv_timeout(Duration::from_secs(AUTH_TIMEOUT_SECS)) {
            Ok(result) => result,
            Err(_) => {
                done_wait.store(true, Ordering::Relaxed);
                Err("Google 로그인 시간이 초과되었습니다(3분). 다시 시도해 주세요.".to_string())
            }
        }
    })
    .await
    .map_err(|e| format!("인증 대기 작업 오류: {e}"))?;

    if auth_result.is_ok() {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.show();
            let _ = window.set_focus();
        }
    }

    auth_result
}
