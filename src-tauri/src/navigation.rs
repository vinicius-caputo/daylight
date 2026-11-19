use url::Url;
#[derive(Debug, PartialEq)]
pub enum Destination { Embedded, Browser, Blocked }
pub fn destination(service: &str, url: &Url) -> Destination {
    if !["spotify", "discord"].contains(&service) || !["http", "https"].contains(&url.scheme()) || !url.username().is_empty() || url.password().is_some() { return Destination::Blocked; }
    let Some(host) = url.host_str() else { return Destination::Blocked; };
    let domain = if service == "spotify" { "spotify.com" } else { "discord.com" };
    let embedded_host = host == domain || host.ends_with(&format!(".{domain}")) || ["accounts.google.com", "appleid.apple.com", "login.live.com", "login.microsoftonline.com"].contains(&host);
    if url.scheme() == "https" && embedded_host { Destination::Embedded }
    else if service == "discord" { Destination::Browser }
    else { Destination::Blocked }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn route(service: &str, value: &str) -> Destination { destination(service, &Url::parse(value).unwrap()) }
    #[test]
    fn discord_channels_and_login_stay_embedded() {
        for url in ["https://discord.com/app", "https://discord.com/channels/@me/123", "https://canary.discord.com/app", "https://accounts.google.com/login", "https://login.live.com/oauth"] {
            assert_eq!(route("discord", url), Destination::Embedded);
        }
    }
    #[test]
    fn ordinary_external_links_use_the_system_browser() {
        for url in ["https://example.com/path?foo=bar#one", "http://example.com/", "https://discord.gg/invite", "https://discord.com.evil.test/", "https://cdn.discordapp.com/attachments/123/picture.png"] {
            assert_eq!(route("discord", url), Destination::Browser);
        }
    }
    #[test]
    fn privileged_protocols_credentials_and_unknown_services_are_blocked() {
        for url in ["file:///secret", "javascript:alert(1)", "data:text/html,hello", "discord://invite/test", "ms-settings:bluetooth", "https://user:password@example.com/", "https://user@discord.com/"] {
            assert_eq!(route("discord", url), Destination::Blocked);
        }
        assert_eq!(route("unknown", "https://example.com/"), Destination::Blocked);
    }
    #[test]
    fn spotify_navigation_policy_is_preserved() {
        assert_eq!(route("spotify", "https://open.spotify.com/"), Destination::Embedded);
        assert_eq!(route("spotify", "https://accounts.google.com/"), Destination::Embedded);
        assert_eq!(route("spotify", "https://example.com/"), Destination::Blocked);
        assert_eq!(route("spotify", "http://open.spotify.com/"), Destination::Blocked);
    }
}
