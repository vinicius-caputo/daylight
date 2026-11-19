// Only Windows is supported for account credentials. Never silently fall back
// to a mock keyring or plaintext file on another platform.
#[cfg(windows)]
pub fn get(account: &str) -> Result<Option<String>, String> {
    let entry = keyring::Entry::new("com.daylight.minimonitor", account).map_err(|_| "Could not open Windows Credential Manager.")?;
    match entry.get_password() {
        Ok(value) => Ok(Some(value)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(_) => Err("Could not read Windows Credential Manager.".into()),
    }
}

#[cfg(windows)]
pub fn set(account: &str, value: &str) -> Result<(), String> {
    keyring::Entry::new("com.daylight.minimonitor", account)
        .map_err(|_| "Could not open Windows Credential Manager.")?
        .set_password(value).map_err(|_| "Could not save the account securely in Windows Credential Manager.".into())
}

#[cfg(windows)]
pub fn delete(account: &str) -> Result<(), String> {
    let entry = keyring::Entry::new("com.daylight.minimonitor", account).map_err(|_| "Could not open Windows Credential Manager.")?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(_) => Err("Could not remove the saved account from Windows Credential Manager.".into()),
    }
}

#[cfg(not(windows))]
pub fn get(_: &str) -> Result<Option<String>, String> { Err("Account connections are supported in the Windows build.".into()) }
#[cfg(not(windows))]
pub fn set(_: &str, _: &str) -> Result<(), String> { Err("Account connections are supported in the Windows build.".into()) }
#[cfg(not(windows))]
pub fn delete(_: &str) -> Result<(), String> { Err("Account connections are supported in the Windows build.".into()) }
