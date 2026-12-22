//! Local SSH test server for Ferro SSH development.
//!
//! Run from the repository root:
//!   cargo run --manifest-path src-tauri/Cargo.toml --example mock_ssh_server -- .tools/mock_host_key
//!
//! Test account: tester / ferro123
//! Public-key authentication accepts any valid key (for testing only).

use std::sync::Arc;
use std::time::Duration;

use russh::keys::load_secret_key;
use russh::server::{Auth, Msg, Server as _, Session, VerifiedPublicKey};
use russh::*;
use tokio::net::TcpListener;

const USERNAME: &str = "tester";
const PASSWORD: &str = "ferro123";
const PROMPT: &str = "\x1b[38;5;79mtester@ferro-mock\x1b[0m:\x1b[38;5;114m~\x1b[0m$ ";

struct MockServer;

impl server::Server for MockServer {
    type Handler = MockSession;

    fn new_client(&mut self, _peer_addr: Option<std::net::SocketAddr>) -> Self::Handler {
        MockSession {
            columns: 80,
            rows: 24,
            line: Vec::new(),
            in_escape: false,
            shell_open: false,
        }
    }
}

struct MockSession {
    columns: u32,
    rows: u32,
    line: Vec<u8>,
    in_escape: bool,
    shell_open: bool,
}

impl MockSession {
    fn send(&self, session: &mut Session, channel: ChannelId, text: &str) -> Result<(), russh::Error> {
        session.data(channel, text.as_bytes().to_vec())
    }

    fn send_prompt(&self, session: &mut Session, channel: ChannelId) -> Result<(), russh::Error> {
        self.send(session, channel, PROMPT)
    }

    fn send_welcome(&self, session: &mut Session, channel: ChannelId) -> Result<(), russh::Error> {
        self.send(
            session,
            channel,
            "\r\n\x1b[1m\x1b[38;5;79mFerro SSH mock server\x1b[0m  \x1b[38;5;244m·  local test lab\x1b[0m\r\nType 'help' to see the available commands.\r\n\r\n",
        )?;
        self.send_prompt(session, channel)
    }

    fn finish(&mut self, session: &mut Session, channel: ChannelId) -> Result<(), russh::Error> {
        self.send(session, channel, "logout\r\n")?;
        session.exit_status_request(channel, 0)?;
        session.eof(channel)?;
        session.close(channel)?;
        self.shell_open = false;
        Ok(())
    }

    fn handle_line(
        &mut self,
        line: &str,
        session: &mut Session,
        channel: ChannelId,
    ) -> Result<(), russh::Error> {
        let trimmed = line.trim();
        if trimmed == "exit" || trimmed == "logout" {
            return self.finish(session, channel);
        }

        let output = match trimmed {
            "" => String::new(),
            "help" => [
                "\x1b[1mFerro SSH · mock server commands\x1b[0m\r\n",
                "  help                 show this help\r\n",
                "  uname [-a]           print mock kernel information\r\n",
                "  whoami | hostname | pwd | ls | date\r\n",
  "  echo <text>          print text\r\n",
  "  ip a | ip addr       sample network interfaces\r\n",
                "  utf8                 print Chinese UTF-8 text\r\n",
                "  color                256-color test pattern\r\n",
                "  seq <n>              print numbers 1..n (max 500)\r\n",
                "  size                 print the current terminal size\r\n",
                "  clear                clear the screen\r\n",
                "  exit                 close this shell session\r\n",
            ]
            .concat(),
            "uname" | "uname -a" => {
                "Linux ferro-mock 6.8.0-ferro #1 SMP PREEMPT_DYNAMIC x86_64 GNU/Linux\r\n".into()
            }
            "whoami" => "tester\r\n".into(),
            "hostname" => "ferro-mock\r\n".into(),
            "pwd" => "/home/tester\r\n".into(),
            "ip" | "ip a" | "ip addr" | "ip address" => concat!(
                "1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 qdisc noqueue state UNKNOWN group default qlen 1000\r\n",
                "    link/loopback 00:00:00:00:00:00 brd 00:00:00:00:00:00\r\n",
                "    inet 127.0.0.1/8 scope host lo\r\n",
                "       valid_lft forever preferred_lft forever\r\n",
                "    inet6 ::1/128 scope host noprefixroute\r\n",
                "       valid_lft forever preferred_lft forever\r\n",
                "2: eth0: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 qdisc fq_codel state UP group default qlen 1000\r\n",
                "    link/ether 52:54:00:12:34:56 brd ff:ff:ff:ff:ff:ff\r\n",
                "    inet 192.168.31.128/24 brd 192.168.31.255 scope global dynamic eth0\r\n",
                "       valid_lft 84632sec preferred_lft 84632sec\r\n",
                "    inet6 fe80::5054:ff:fe12:3456/64 scope link\r\n",
                "       valid_lft forever preferred_lft forever\r\n",
                "3: tailscale0: <POINTOPOINT,MULTICAST,NOARP,UP,LOWER_UP> mtu 1280 qdisc fq_codel state UNKNOWN group default qlen 500\r\n",
                "    link/none\r\n",
                "    inet 100.101.102.103/32 scope global tailscale0\r\n",
                "       valid_lft forever preferred_lft forever\r\n",
            )
            .into(),
            "ls" => "\x1b[1;34mdocs\x1b[0m  \x1b[1;34mprojects\x1b[0m  \x1b[32mdeploy.sh\x1b[0m  note.txt  README.md\r\n".into(),
            "date" => "Sat Dec 19 18:00:00 CST 2026\r\n".into(),
            "utf8" => "你好，世界！Ferro SSH 终端支持 UTF-8 中文输出与输入。\r\n".into(),
            "size" => format!("terminal size: {} columns × {} rows\r\n", self.columns, self.rows),
            "color" => {
                let mut out = String::from("\r\n");
                for group in 0..4 {
                    for offset in 0..8 {
                        let color = group * 8 + offset + 30;
                        out.push_str(&format!("\x1b[38;5;{color}m■ {color:>3} "));
                    }
                    out.push_str("\x1b[0m\r\n");
                }
                out.push_str("bright: \x1b[1m\x1b[32mgreen\x1b[0m \x1b[1m\x1b[34mblue\x1b[0m \x1b[1m\x1b[35mmagenta\x1b[0m \x1b[4munderline\x1b[0m \x1b[7mreverse\x1b[0m\r\n");
                out
            }
            "clear" => "\x1b[2J\x1b[H".into(),
            "/etc/os-release" | "cat /etc/os-release" => {
                "PRETTY_NAME=\"Ferro Mock Linux 24.04 LTS\"\r\nNAME=\"Ferro Mock Linux\"\r\nVERSION_ID=\"24.04\"\r\n".into()
            }
            other => {
                if let Some(text) = other.strip_prefix("echo ") {
                    format!("{text}\r\n")
                } else if let Some(value) = other.strip_prefix("seq ") {
                    match value.trim().parse::<u32>() {
                        Ok(count) if (1..=500).contains(&count) => {
                            let mut out = String::new();
                            for number in 1..=count {
                                out.push_str(&format!("{number}\r\n"));
                            }
                            out
                        }
                        _ => "seq: expected a number between 1 and 500\r\n".into(),
                    }
                } else if other == "seq" {
                    "1\r\n2\r\n3\r\n4\r\n5\r\n".into()
                } else {
                    format!("\x1b[38;5;203mbash: {other}: command not found\x1b[0m\r\n")
                }
            }
        };

        if !output.is_empty() {
            self.send(session, channel, &output)?;
        }
        self.send_prompt(session, channel)
    }
}

impl server::Handler for MockSession {
    type Error = russh::Error;

    async fn auth_password(&mut self, user: &str, password: &str) -> Result<Auth, Self::Error> {
        if user == USERNAME && password == PASSWORD {
            Ok(Auth::Accept)
        } else {
            Ok(Auth::reject())
        }
    }

    async fn auth_publickey(
        &mut self,
        _user: &str,
        _key: VerifiedPublicKey<'_>,
    ) -> Result<Auth, Self::Error> {
        // The mock accepts every valid public key, so key authentication can be
        // exercised without maintaining an authorized_keys file.
        Ok(Auth::Accept)
    }

    async fn channel_open_session(
        &mut self,
        _channel: Channel<Msg>,
        reply: server::ChannelOpenHandle,
        _session: &mut Session,
    ) -> Result<(), Self::Error> {
        reply.accept().await;
        Ok(())
    }

    async fn pty_request(
        &mut self,
        _channel: ChannelId,
        _term: &str,
        col_width: u32,
        row_height: u32,
        _pix_width: u32,
        _pix_height: u32,
        _modes: &[(Pty, u32)],
        _session: &mut Session,
    ) -> Result<(), Self::Error> {
        self.columns = col_width;
        self.rows = row_height;
        Ok(())
    }

    async fn shell_request(
        &mut self,
        channel: ChannelId,
        session: &mut Session,
    ) -> Result<(), Self::Error> {
        self.shell_open = true;
        self.line.clear();
        session.channel_success(channel)?;
        self.send_welcome(session, channel)?;
        Ok(())
    }

    async fn window_change_request(
        &mut self,
        _channel: ChannelId,
        col_width: u32,
        row_height: u32,
        _pix_width: u32,
        _pix_height: u32,
        _session: &mut Session,
    ) -> Result<(), Self::Error> {
        self.columns = col_width;
        self.rows = row_height;
        Ok(())
    }

    async fn data(
        &mut self,
        channel: ChannelId,
        data: &[u8],
        session: &mut Session,
    ) -> Result<(), Self::Error> {
        if !self.shell_open {
            return Ok(());
        }

        for &byte in data {
            if self.in_escape {
                if (0x40..=0x7e).contains(&byte) {
                    self.in_escape = false;
                }
                continue;
            }
            match byte {
                0x1b => self.in_escape = true,
                b'\r' => {
                    self.send(session, channel, "\r\n")?;
                    let line = String::from_utf8_lossy(&self.line).into_owned();
                    self.line.clear();
                    let trimmed = line.trim().to_string();
                    self.handle_line(&trimmed, session, channel)?;
                    if trimmed == "exit" || trimmed == "logout" {
                        return Ok(());
                    }
                }
                b'\n' => {}
                0x7f | 0x08 => {
                    if !self.line.is_empty() {
                        while let Some(last) = self.line.last().copied() {
                            self.line.pop();
                            if last & 0b1100_0000 != 0b1000_0000 {
                                break;
                            }
                        }
                        self.send(session, channel, "\x08 \x08")?;
                    }
                }
                0x03 => {
                    self.line.clear();
                    self.send(session, channel, "^C\r\n")?;
                    self.send_prompt(session, channel)?;
                }
                0x04 => {
                    if self.line.is_empty() {
                        self.finish(session, channel)?;
                        return Ok(());
                    }
                }
                0x0c => {
                    self.send(session, channel, "\x1b[2J\x1b[H")?;
                    self.send_prompt(session, channel)?;
                    for byte in &self.line {
                        session.data(channel, vec![*byte])?;
                    }
                }
                b'\t' => {
                    self.send(session, channel, "    ")?;
                    self.line.extend_from_slice(b"    ");
                }
                0x20..=0x7e | 0x80..=0xff => {
                    self.line.push(byte);
                    session.data(channel, vec![byte])?;
                }
                _ => {}
            }
        }
        Ok(())
    }
}

#[tokio::main]
async fn main() {
    let key_path = std::env::args()
        .nth(1)
        .unwrap_or_else(|| ".tools/mock_host_key".to_string());
    let host_key = load_secret_key(&key_path, None).expect("load mock host key");
    let config = Arc::new(server::Config {
        inactivity_timeout: Some(Duration::from_secs(3600)),
        auth_rejection_time: Duration::from_millis(250),
        auth_rejection_time_initial: Some(Duration::from_millis(0)),
        keys: vec![host_key.clone()],
        ..Default::default()
    });

    let mut server = MockServer;
    let listener = TcpListener::bind(("127.0.0.1", 2222))
        .await
        .expect("bind 127.0.0.1:2222");
    println!("MOCK_SSH_READY 127.0.0.1:2222 user={USERNAME} password={PASSWORD}");
    server.run_on_socket(config, &listener).await.unwrap();
}
