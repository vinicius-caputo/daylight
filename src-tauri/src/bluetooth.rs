//! User-initiated Bluetooth discovery and Windows-managed pairing.
//! No Bluetooth work is performed until the modal opens. Discovery stops after
//! 30 seconds or when the modal closes. We never claim pairing means connected.
#[cfg(windows)]
mod platform {
    use serde_json::{json, Value};
    use std::{cell::Cell, collections::HashMap, sync::{Arc, Mutex}, time::Duration};
    use tauri::Manager;
    use windows::{
        core::{HSTRING, Interface},
        Devices::{
            Enumeration::{DeviceInformation, DeviceInformationKind, DeviceInformationUpdate, DevicePairingResultStatus, DeviceUnpairingResultStatus, DeviceWatcher},
            Radios::{Radio, RadioAccessStatus, RadioKind, RadioState},
        },
        Foundation::{IPropertyValue, TypedEventHandler},
        Win32::System::WinRT::{RoInitialize, RO_INIT_MULTITHREADED},
    };
    use windows_collections::IIterable;
    use crate::bluetooth_audio as audio;

    thread_local! { static INITIALIZED: Cell<bool> = const { Cell::new(false) }; }
    fn initialize() -> Result<(), String> {
        INITIALIZED.with(|ready| {
            if !ready.get() {
                unsafe { RoInitialize(RO_INIT_MULTITHREADED).map_err(|e| error("Could not access Bluetooth", e))?; }
                ready.set(true);
            }
            Ok(())
        })
    }
    fn error(context: &str, e: windows::core::Error) -> String {
        format!("{context} (Windows {:08X}).", e.code().0 as u32)
    }
    #[derive(Default)]
    struct Inner {
        session: Option<String>,
        generation: u64,
        watcher: Option<DeviceWatcher>,
        scanning: bool,
        radios: Vec<Radio>,
        devices: HashMap<String, DeviceInformation>,
        pairing: Option<Box<dyn Fn() + Send + Sync>>,
    }
    #[derive(Clone, Default)]
    pub struct State(Arc<Mutex<Inner>>);
    fn active(data: &Inner, session: &str) -> Result<(), String> {
        if data.session.as_deref() == Some(session) { Ok(()) }
        else { Err("Bluetooth panel is closed. Open it again to continue.".into()) }
    }
    fn properties() -> IIterable<HSTRING> {
        vec!["System.Devices.Aep.IsConnected", "System.Devices.Aep.IsPaired", "System.Devices.Aep.CanPair", "System.Devices.Aep.DeviceAddress", "System.Devices.Aep.ContainerId", "System.Devices.ContainerId"]
            .into_iter().map(HSTRING::from).collect::<Vec<_>>().into()
    }
    fn connected(info: &DeviceInformation) -> bool {
        info.Properties().ok().and_then(|p| p.Lookup(&HSTRING::from("System.Devices.Aep.IsConnected")).ok())
            .and_then(|p| p.cast::<IPropertyValue>().ok()).and_then(|p| p.GetBoolean().ok()).unwrap_or(false)
    }
    fn snapshot(state: &State, session: &str) -> Result<Value, String> {
        initialize()?;
        let (enabled,available,scanning,found) = {
            let data = state.0.lock().map_err(|_| "Bluetooth is unavailable.")?;
            active(&data, session)?;
            (data.radios.iter().any(|r|r.State().ok()==Some(RadioState::On)),!data.radios.is_empty(),data.scanning,
                data.devices.iter().map(|(id,info)|(id.clone(),info.clone())).collect::<Vec<_>>())
        };
        let audio = if enabled {audio::inventory().ok()} else {None};
        let mut devices: Vec<_> = if enabled { found.iter().filter_map(|(id,info)| {
            let name=info.Name().ok()?.to_string(); if name.trim().is_empty() {return None;}
            let endpoints=audio.as_ref().and_then(|a|audio::container(info,a).map(|container|a.endpoints.iter().filter(|e|e.container==container).collect::<Vec<_>>()));
            let can_connect=endpoints.as_ref().is_some_and(|e|!e.is_empty());
            let is_connected=if can_connect {endpoints.as_ref().is_some_and(|e|e.iter().any(|e|e.connected))} else {connected(info)};
            Some(json!({"id":id,"name":name,"paired":info.Pairing().and_then(|p|p.IsPaired()).unwrap_or(false),
                "canPair":info.Pairing().and_then(|p|p.CanPair()).unwrap_or(false),"connected":is_connected,"canConnect":can_connect}))
        }).collect() } else {Vec::new()};
        devices.sort_by(|a,b| b["connected"].as_bool().cmp(&a["connected"].as_bool())
            .then(b["paired"].as_bool().cmp(&a["paired"].as_bool()))
            .then(a["name"].as_str().cmp(&b["name"].as_str())));
        Ok(json!({"available":available,"enabled":enabled,"scanning":scanning,"devices":devices}))
    }
    fn stop(state: &State, session: &str) {
        let _ = initialize();
        let (watcher, cancel) = if let Ok(mut data) = state.0.lock() {
            if active(&data, session).is_err() { return; }
            data.session = None;
            data.scanning = false;
            data.devices.clear();
            (data.watcher.take(),data.pairing.take())
        } else { (None,None) };
        if let Some(cancel) = cancel { cancel(); }
        if let Some(watcher) = watcher { let _ = watcher.Stop(); }
    }
    fn start(state: &State, session: &str) -> Result<Value, String> {
        initialize()?;
        // A UI session has one active watcher. Retire the previous watcher before
        // replacing it; callbacks also check their session to ignore stale events.
        let old = state.0.lock().map_err(|_| "Bluetooth is unavailable.")?.session.clone();
        if let Some(old) = old { stop(state, &old); }
        let generation = {
            let mut data = state.0.lock().map_err(|_| "Bluetooth is unavailable.")?;
            data.session = Some(session.into());
            data.generation = data.generation.wrapping_add(1);
            data.generation
        };
        let radios = Radio::GetRadiosAsync().and_then(|op| op.join()).map_err(|e| error("Could not find Bluetooth adapters", e))?;
        let mut found = Vec::new();
        for index in 0..radios.Size().unwrap_or(0) {
            if let Ok(radio) = radios.GetAt(index) {
                if radio.Kind().ok() == Some(RadioKind::Bluetooth) { found.push(radio); }
            }
        }
        {
            let mut data = state.0.lock().map_err(|_| "Bluetooth is unavailable.")?;
            active(&data, session)?;
            data.radios = found;
        }
        if !state.0.lock().map_err(|_| "Bluetooth is unavailable.")?.radios.iter().any(|r| r.State().ok() == Some(RadioState::On)) {
            return snapshot(state, session);
        }
        // Microsoft's association endpoint selectors: Bluetooth Classic and LE.
        let query = HSTRING::from("(System.Devices.Aep.ProtocolId:=\"{e0cbf06c-cd8b-4647-bb8a-263b43f0f974}\" OR System.Devices.Aep.ProtocolId:=\"{bb7bb05e-5972-42b5-94fc-76eaa7084d49}\")");
        let watcher = DeviceInformation::CreateWatcherWithKindAqsFilterAndAdditionalProperties(
            &query, &properties(), DeviceInformationKind::AssociationEndpoint
        ).map_err(|e| error("Could not scan for devices", e))?;
        let weak = Arc::downgrade(&state.0);
        let key = session.to_owned();
        watcher.Added(&TypedEventHandler::<DeviceWatcher,DeviceInformation>::new(move |_, info| {
            if let (Some(inner),Some(info)) = (weak.upgrade(),info.as_ref()) {
                if let Ok(mut data) = inner.lock() {
                    if active(&data,&key).is_ok() && data.generation == generation {
                        if let Ok(id) = info.Id() { data.devices.insert(id.to_string(), info.clone()); }
                    }
                }
            }
            Ok(())
        })).map_err(|e| error("Could not watch for devices", e))?;
        let weak = Arc::downgrade(&state.0);
        let key = session.to_owned();
        watcher.Updated(&TypedEventHandler::<DeviceWatcher,DeviceInformationUpdate>::new(move |_, update| {
            if let (Some(inner),Some(update)) = (weak.upgrade(),update.as_ref()) {
                if let Ok(data) = inner.lock() {
                    if active(&data,&key).is_ok() && data.generation == generation {
                        if let Ok(id) = update.Id() {
                            if let Some(info) = data.devices.get(&id.to_string()) { let _ = info.Update(update); }
                        }
                    }
                }
            }
            Ok(())
        })).map_err(|e| error("Could not watch device changes", e))?;
        let weak = Arc::downgrade(&state.0);
        let key = session.to_owned();
        watcher.Removed(&TypedEventHandler::<DeviceWatcher,DeviceInformationUpdate>::new(move |_, update| {
            if let (Some(inner),Some(update)) = (weak.upgrade(),update.as_ref()) {
                if let Ok(mut data) = inner.lock() {
                    if active(&data,&key).is_ok() && data.generation == generation {
                        if let Ok(id) = update.Id() { data.devices.remove(&id.to_string()); }
                    }
                }
            }
            Ok(())
        })).map_err(|e| error("Could not watch removed devices", e))?;
        {
            let mut data = state.0.lock().map_err(|_| "Bluetooth is unavailable.")?;
            active(&data, session)?;
            data.watcher = Some(watcher.clone());
            data.scanning = true;
        }
        if let Err(e) = watcher.Start() { stop(state, session); return Err(error("Could not start Bluetooth discovery",e)); }
        let still_active = state.0.lock().map(|data| active(&data, session).is_ok() && data.generation == generation).unwrap_or(false);
        if !still_active {
            let _ = watcher.Stop();
            return Err("Bluetooth scan was cancelled.".into());
        }
        let timeout_state = state.clone();
        let key = session.to_owned();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(Duration::from_secs(30)).await;
            let _ = initialize();
            if let Ok(mut data) = timeout_state.0.lock() {
                if active(&data,&key).is_ok() && data.generation == generation {
                    data.scanning = false;
                    data.watcher.take();
                }
            }
            // Stop this exact watcher even if a newer scan replaced the session.
            let _ = watcher.Stop();
        });
        snapshot(state, session)
    }
    async fn pair(app: &tauri::AppHandle, state: State, session: String, id: String) -> Result<Value,String> {
        let info = {
            let data = state.0.lock().map_err(|_| "Bluetooth is unavailable.")?;
            active(&data,&session)?;
            if data.pairing.is_some() { return Err("Another pairing is already in progress.".into()); }
            data.devices.get(&id).cloned().ok_or("Device not found. Scan again.")?
        };
        let pairing = info.Pairing().map_err(|e| error("Could not read pairing information",e))?;
        if pairing.IsPaired().unwrap_or(false) { return snapshot(&state,&session); }
        if !pairing.CanPair().unwrap_or(false) { return Err("Put this device in pairing mode and scan again.".into()); }
        // Start on the UI thread so Windows can show its own trusted consent/PIN
        // dialog. No automatic PIN acceptance or profile-specific connections.
        let (sender,receiver) = tokio::sync::oneshot::channel();
        let start_state = state.clone();
        let start_session = session.clone();
        app.run_on_main_thread(move || {
            let result = (|| {
                let mut data = start_state.0.lock().map_err(|_| "Bluetooth is unavailable.")?;
                active(&data,&start_session)?;
                if data.pairing.is_some() { return Err("Another pairing is already in progress.".to_owned()); }
                let operation = pairing.PairAsync().map_err(|e| error("Could not start pairing. Keep the device nearby and in pairing mode",e))?;
                let cancel = operation.clone();
                data.pairing = Some(Box::new(move || { let _ = cancel.Cancel(); }));
                Ok(operation)
            })();
            let _ = sender.send(result);
        }).map_err(|e|e.to_string())?;
        let operation = receiver.await.map_err(|_| "Windows did not respond.")??;
        let cancel = operation.clone();
        let result = tokio::time::timeout(Duration::from_secs(90), operation).await;
        if result.is_err() { let _ = cancel.Cancel(); }
        {
            let mut data = state.0.lock().map_err(|_| "Bluetooth is unavailable.")?;
            active(&data,&session)?;
            data.pairing = None;
        }
        let status = result.map_err(|_| "Pairing timed out. Put the device in pairing mode and try again.")?
            .and_then(|r| r.Status()).map_err(|e| error("Pairing did not complete",e))?;
        if ![DevicePairingResultStatus::Paired,DevicePairingResultStatus::AlreadyPaired].contains(&status) {
            return Err(format!("Windows could not pair this device (status {}). Keep the device nearby and check its pairing mode.",status.0));
        }
        audio::invalidate();
        // Refresh pairing metadata without fabricating a connected state.
        tokio::task::spawn_blocking(move || {
            initialize()?;
            let fresh = DeviceInformation::CreateFromIdAsyncWithKindAndAdditionalProperties(
                &HSTRING::from(id.as_str()), &properties(), DeviceInformationKind::AssociationEndpoint
            ).and_then(|op| op.join()).map_err(|e| error("Paired; could not refresh the device",e))?;
            {
                let mut data = state.0.lock().map_err(|_| "Bluetooth is unavailable.")?;
                active(&data,&session)?;
                data.devices.insert(id,fresh);
            }
            snapshot(&state,&session)
        }).await.map_err(|_| "Could not refresh Bluetooth devices.".to_owned())?
    }
    async fn set_connection(state:State,session:String,id:String,enabled:bool)->Result<Value,String> {
        tokio::task::spawn_blocking(move || {
            initialize()?;
            let cancelled=Arc::new(std::sync::atomic::AtomicBool::new(false));
            let info={
                let mut data=state.0.lock().map_err(|_|"Bluetooth is unavailable.")?;
                active(&data,&session)?;
                if data.pairing.is_some() {return Err("Another Bluetooth operation is in progress.".into());}
                if !data.radios.iter().any(|r|r.State().ok()==Some(RadioState::On)) {return Err("Turn on Bluetooth first.".into());}
                let info=data.devices.get(&id).cloned().ok_or("Device not found. Scan again.")?;
                if !info.Pairing().and_then(|p|p.IsPaired()).unwrap_or(false) {return Err("Pair this device first.".into());}
                let cancel=cancelled.clone();
                data.pairing=Some(Box::new(move ||cancel.store(true,std::sync::atomic::Ordering::Release)));
                info
            };
            let result=(|| {
                let audio=audio::inventory().map_err(|_|"Could not read Bluetooth audio endpoints.")?;
                let container=audio::container(&info,&audio).ok_or("No supported Bluetooth audio connection was found for this device.")?;
                if cancelled.load(std::sync::atomic::Ordering::Acquire) {return Err("Bluetooth operation was cancelled.".into());}
                if audio::connection_state(container).ok().flatten()==Some(enabled) {return snapshot(&state,&session);}
                audio::set(&audio,container,enabled,&cancelled)?;
                // The KS request is asynchronous: success only means requested.
                // Keep the switch pending until the audio endpoints confirm it.
                for _ in 0..40 {
                    if cancelled.load(std::sync::atomic::Ordering::Acquire) {return Err("Bluetooth operation was cancelled.".into());}
                    if audio::connection_state(container).ok().flatten()==Some(enabled) {return snapshot(&state,&session);}
                    std::thread::sleep(Duration::from_millis(500));
                }
                Err(if enabled {"Windows did not confirm the connection. Turn on the device and keep it nearby."} else {"Windows did not confirm disconnection. The device may still be in use."}.into())
            })();
            if let Ok(mut data)=state.0.lock() {if active(&data,&session).is_ok() {data.pairing=None;}}
            result
        }).await.map_err(|_|"Bluetooth connection was interrupted.".to_owned())?
    }
    async fn unpair(app: &tauri::AppHandle, state: State, session: String, id: String) -> Result<Value,String> {
        let (sender,receiver) = tokio::sync::oneshot::channel();
        let start_state = state.clone();
        let start_session = session.clone();
        let target = id.clone();
        app.run_on_main_thread(move || {
            let result = (|| {
                let mut data = start_state.0.lock().map_err(|_| "Bluetooth is unavailable.")?;
                active(&data,&start_session)?;
                if data.pairing.is_some() { return Err("Another device operation is in progress.".to_owned()); }
                let info = data.devices.get(&target).ok_or("Device not found. Scan again.")?;
                let operation = info.Pairing().and_then(|p| p.UnpairAsync()).map_err(|e| error("Could not remove this device",e))?;
                let cancel = operation.clone();
                data.pairing = Some(Box::new(move || { let _ = cancel.Cancel(); }));
                Ok(operation)
            })();
            let _ = sender.send(result);
        }).map_err(|e|e.to_string())?;
        let operation = receiver.await.map_err(|_| "Windows did not respond.")??;
        let cancel = operation.clone();
        let result = tokio::time::timeout(Duration::from_secs(30), operation).await;
        if result.is_err() { let _ = cancel.Cancel(); }
        {
            let mut data = state.0.lock().map_err(|_| "Bluetooth is unavailable.")?;
            active(&data,&session)?;
            data.pairing = None;
        }
        let status = result.map_err(|_| "Removing the device timed out.")?
            .and_then(|r|r.Status()).map_err(|e|error("Could not remove this device",e))?;
        if ![DeviceUnpairingResultStatus::Unpaired,DeviceUnpairingResultStatus::AlreadyUnpaired].contains(&status) {
            return Err(format!("Windows could not remove this device (status {}).", status.0));
        }
        {
            let mut data = state.0.lock().map_err(|_| "Bluetooth is unavailable.")?;
            active(&data,&session)?;
            data.devices.remove(&id);
        }
        audio::invalidate();
        snapshot(&state,&session)
    }
    async fn set_enabled(app: &tauri::AppHandle,state: State,session: String,enabled: bool) -> Result<Value,String> {
        {
            let data=state.0.lock().map_err(|_| "Bluetooth is unavailable.")?;
            active(&data,&session)?;
            if data.pairing.is_some() { return Err("Finish or cancel pairing first.".into()); }
        }
        let (sender,receiver)=tokio::sync::oneshot::channel();
        app.run_on_main_thread(move || { let _=sender.send(Radio::RequestAccessAsync()); }).map_err(|e| e.to_string())?;
        let operation=receiver.await.map_err(|_| "Windows did not respond.")?.map_err(|e|error("Could not request Bluetooth access",e))?;
        tokio::task::spawn_blocking(move || {
            initialize()?;
            if operation.join().map_err(|e|error("Could not request Bluetooth access",e))? != RadioAccessStatus::Allowed {
                return Err("Windows denied Bluetooth access. Check privacy settings or your adapter's physical switch.".into());
            }
            let radios = {
                let data=state.0.lock().map_err(|_| "Bluetooth is unavailable.")?;
                active(&data,&session)?;
                data.radios.clone()
            };
            if radios.is_empty() { return Err("No Bluetooth adapter found.".into()); }
            for radio in radios {
                let status=radio.SetStateAsync(if enabled {RadioState::On} else {RadioState::Off}).and_then(|op|op.join())
                    .map_err(|e|error("Could not change Bluetooth",e))?;
                if status != RadioAccessStatus::Allowed { return Err("Windows blocked this Bluetooth change.".into()); }
            }
            // State changes can lag the completed SetState operation.
            for _ in 0..20 {
                let data=state.0.lock().map_err(|_| "Bluetooth is unavailable.")?;
                active(&data,&session)?;
                if data.radios.iter().any(|r|r.State().ok()==Some(RadioState::On))==enabled { break; }
                drop(data);
                std::thread::sleep(Duration::from_millis(100));
            }
            start(&state,&session)
        }).await.map_err(|_| "Bluetooth change was interrupted.".to_owned())?
    }
    pub async fn command(app:&tauri::AppHandle,command:&str,args:&Value)->Result<Value,String> {
        initialize()?;
        let state=app.state::<crate::AppState>().bluetooth.clone();
        let session=args["session"].as_str().filter(|s|s.len()==36 && s.bytes().all(|c|c.is_ascii_hexdigit()||c==b'-'))
            .ok_or("Invalid Bluetooth session.")?.to_owned();
        match command {
            "bluetooth_start" => tokio::task::spawn_blocking(move ||start(&state,&session)).await.map_err(|_|"Bluetooth scan was interrupted.".to_owned())?,
            "bluetooth_snapshot" => tokio::task::spawn_blocking(move ||snapshot(&state,&session)).await.map_err(|_|"Bluetooth refresh was interrupted.".to_owned())?,
            "bluetooth_stop" => { stop(&state,&session); Ok(Value::Null) },
            "bluetooth_pair" => pair(app,state,session,args["id"].as_str().filter(|id|id.len()<2048).ok_or("Invalid device.")?.into()).await,
            "bluetooth_set_enabled" => set_enabled(app,state,session,args["enabled"].as_bool().ok_or("Invalid Bluetooth state.")?).await,
            "bluetooth_set_connection" => set_connection(state,session,args["id"].as_str().filter(|id|id.len()<2048).ok_or("Invalid device.")?.into(),args["enabled"].as_bool().ok_or("Invalid connection state.")?).await,
            "bluetooth_unpair" => {
                if args["confirmed"].as_bool() != Some(true) { return Err("Confirm device removal first.".into()); }
                unpair(app,state,session,args["id"].as_str().filter(|id|id.len()<2048).ok_or("Invalid device.")?.into()).await
            },
            _ => Err("Unknown Bluetooth command.".into()),
        }
    }
}
#[cfg(windows)] pub use platform::{command,State};
#[cfg(not(windows))] #[derive(Default)] pub struct State;
#[cfg(not(windows))] pub async fn command(_: &tauri::AppHandle,_:&str,_:&serde_json::Value)->Result<serde_json::Value,String> {
    Err("Bluetooth is available in the Windows app.".into())
}
