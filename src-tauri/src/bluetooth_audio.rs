//! Classic Bluetooth audio connection through Windows' documented KS properties.
//! https://learn.microsoft.com/windows-hardware/drivers/audio/ksproperty-oneshot-reconnect
//! All matching render/capture endpoints are controlled together. No driver or
//! service installation changes; no changes to pairing or the default output.
use std::{collections::{HashMap, HashSet}, sync::Mutex, time::{Duration, Instant}};
use windows::{core::{GUID, HSTRING, Interface}, Devices::Enumeration::{DeviceInformation, DeviceInformationKind}, Foundation::IPropertyValue,
    Win32::{Devices::FunctionDiscovery::{PKEY_Device_ContainerId, PKEY_Device_InstanceId}, Foundation::PROPERTYKEY,
        Media::{Audio::{IMMDevice, IMMDeviceEnumerator, MMDeviceEnumerator, IDeviceTopology, DEVICE_STATEMASK_ALL, DEVICE_STATE_ACTIVE, DEVICE_STATE_DISABLED, DEVICE_STATE_NOTPRESENT, eAll},
            KernelStreaming::{IKsControl, KSIDENTIFIER, KSIDENTIFIER_0, KSIDENTIFIER_0_0, KSPROPSETID_BtAudio, KSPROPERTY_TYPE_GET, KSPROPERTY_TYPE_BASICSUPPORT, KSPROPERTY_ONESHOT_RECONNECT, KSPROPERTY_ONESHOT_DISCONNECT}},
        System::Com::{CoCreateInstance, CoTaskMemFree, CLSCTX_ALL, STGM_READ, StructuredStorage::{PROPVARIANT, PropVariantClear, PropVariantToGUID, PropVariantToStringAlloc}}}};
use windows_collections::IIterable;

pub struct Endpoint { pub container: GUID, filter: String, pub connected: bool }
pub struct Audio { pub endpoints: Vec<Endpoint>, pub addresses: HashMap<String,GUID> }
static CONTAINERS: Mutex<Option<(Instant,HashMap<String,GUID>)>> = Mutex::new(None);
struct Property(PROPVARIANT);
impl Drop for Property { fn drop(&mut self) { let _=unsafe {PropVariantClear(&mut self.0)}; } }
unsafe fn property(device:&IMMDevice,key:&PROPERTYKEY)->windows::core::Result<Property> {
    Ok(Property(unsafe {device.OpenPropertyStore(STGM_READ)?.GetValue(key)?}))
}
unsafe fn text(device:&IMMDevice,key:&PROPERTYKEY)->windows::core::Result<String> {
    let value=unsafe {property(device,key)?};
    let string=unsafe {PropVariantToStringAlloc(&value.0)?};
    let result=unsafe {string.to_string()};
    unsafe {CoTaskMemFree(Some(string.0.cast()))};
    Ok(result?)
}
fn request(id:u32,flags:u32)->KSIDENTIFIER {
    KSIDENTIFIER { Anonymous:KSIDENTIFIER_0 { Anonymous:KSIDENTIFIER_0_0 {Set:KSPROPSETID_BtAudio,Id:id,Flags:flags} } }
}
unsafe fn supports(control:&IKsControl,id:u32)->bool {
    let mut flags=0u32; let mut returned=0u32;
    unsafe {control.KsProperty(&request(id,KSPROPERTY_TYPE_BASICSUPPORT),size_of::<KSIDENTIFIER>() as u32,
        (&mut flags as *mut u32).cast(),size_of::<u32>() as u32,&mut returned)}.is_ok()
        && returned>=4 && flags & KSPROPERTY_TYPE_GET != 0
}
pub fn invalidate() { if let Ok(mut data)=CONTAINERS.lock() { *data=None; } }
fn containers()->HashMap<String,GUID> {
    let Ok(mut cache)=CONTAINERS.lock() else {return HashMap::new()};
    if let Some((at,values))=cache.as_ref() { if at.elapsed()<Duration::from_secs(10) {return values.clone();} }
    let mut result=HashMap::new();
    let props:IIterable<HSTRING>=vec![HSTRING::from("System.Devices.ContainerId")].into();
    let nodes=DeviceInformation::FindAllAsyncWithKindAqsFilterAndAdditionalProperties(
        &HSTRING::from("System.Devices.EnumeratorName:=\"BTHENUM\""),&props,DeviceInformationKind::Device).and_then(|op|op.join());
    if let Ok(nodes)=nodes {
        for i in 0..nodes.Size().unwrap_or(0) {
            let Ok(node)=nodes.GetAt(i) else {continue};
            let Ok(id)=node.Id() else {continue};
            // Match the physical Classic Bluetooth devnode, never a friendly name.
            let upper=id.to_string().to_ascii_uppercase();
            let Some(address)=upper.strip_prefix("BTHENUM\\DEV_").and_then(|s|s.split('\\').next()) else {continue};
            if address.len()!=12 || !address.bytes().all(|b|b.is_ascii_hexdigit()) {continue;}
            if let Some(guid)=guid(&node,"System.Devices.ContainerId") { result.insert(address.into(),guid); }
        }
    }
    *cache=Some((Instant::now(),result.clone()));
    result
}
pub fn guid(info:&DeviceInformation,key:&str)->Option<GUID> {
    info.Properties().ok()?.Lookup(&HSTRING::from(key)).ok()?.cast::<IPropertyValue>().ok()?.GetGuid().ok()
        .filter(|g| *g!=GUID::zeroed())
}
pub fn container(info:&DeviceInformation,audio:&Audio)->Option<GUID> {
    let address=info.Properties().ok().and_then(|p|p.Lookup(&HSTRING::from("System.Devices.Aep.DeviceAddress")).ok())
        .and_then(|p|p.cast::<IPropertyValue>().ok()).and_then(|p|p.GetString().ok())
        .map(|s|s.to_string().replace([':', '-'], "").to_ascii_uppercase());
    [guid(info,"System.Devices.Aep.ContainerId"),guid(info,"System.Devices.ContainerId"),
        address.as_ref().and_then(|a|audio.addresses.get(a).copied())]
        .into_iter().flatten().find(|id|audio.endpoints.iter().any(|e|e.container==*id))
}
pub fn inventory()->windows::core::Result<Audio> { unsafe {
    let enumerator:IMMDeviceEnumerator=CoCreateInstance(&MMDeviceEnumerator,None,CLSCTX_ALL)?;
    let collection=enumerator.EnumAudioEndpoints(eAll,windows::Win32::Media::Audio::DEVICE_STATE(DEVICE_STATEMASK_ALL))?;
    let mut endpoints=Vec::new(); let mut seen=HashSet::new();
    for i in 0..collection.GetCount()? {
        let Ok(endpoint)=collection.Item(i) else {continue};
        let Ok(state)=endpoint.GetState() else {continue};
        if state.0 & (DEVICE_STATE_DISABLED.0 | DEVICE_STATE_NOTPRESENT.0)!=0 {continue;}
        let Ok(value)=property(&endpoint,&PKEY_Device_ContainerId) else {continue};
        let Ok(container)=PropVariantToGUID(&value.0) else {continue};
        if container==GUID::zeroed() {continue;}
        let Ok(topology)=endpoint.Activate::<IDeviceTopology>(CLSCTX_ALL,None) else {continue};
        let Ok(connector)=topology.GetConnector(0) else {continue};
        let Ok(filter_id)=connector.GetDeviceIdConnectedTo() else {continue};
        let id=filter_id.to_string(); CoTaskMemFree(Some(filter_id.0.cast()));
        let Ok(id)=id else {continue};
        let Ok(filter)=enumerator.GetDevice(&HSTRING::from(id.as_str())) else {continue};
        let instance=text(&filter,&PKEY_Device_InstanceId).unwrap_or_else(|_|id.clone()).to_ascii_uppercase();
        if !instance.starts_with("BTHENUM\\") && !instance.starts_with("BTHHFENUM\\")
            && !instance.starts_with("\\\\?\\BTHENUM#") && !instance.starts_with("\\\\?\\BTHHFENUM#") {continue;}
        let Ok(control)=filter.Activate::<IKsControl>(CLSCTX_ALL,None) else {continue};
        if !supports(&control,KSPROPERTY_ONESHOT_RECONNECT.0 as u32) || !supports(&control,KSPROPERTY_ONESHOT_DISCONNECT.0 as u32) {continue;}
        // Distinct filters can expose stereo, voice output and microphone.
        // Retain active state across duplicate entries of the same filter.
        if seen.insert(id.clone()) { endpoints.push(Endpoint {container,filter:id,connected:state==DEVICE_STATE_ACTIVE}); }
        else if state==DEVICE_STATE_ACTIVE { if let Some(e)=endpoints.iter_mut().find(|e|e.filter==id) {e.connected=true;} }
    }
    let addresses=if endpoints.is_empty() {HashMap::new()} else {containers()};
    Ok(Audio {endpoints,addresses})
} }
pub fn set(audio:&Audio,container:GUID,connected:bool,cancelled:&std::sync::atomic::AtomicBool)->Result<(),String> { unsafe {
    let targets:Vec<_>=audio.endpoints.iter().filter(|e|e.container==container).collect();
    if targets.is_empty() {return Err("This device does not expose a supported Bluetooth audio connection.".into());}
    let enumerator:IMMDeviceEnumerator=CoCreateInstance(&MMDeviceEnumerator,None,CLSCTX_ALL).map_err(|_|"Windows audio is unavailable.")?;
    let mut failures=0;
    for endpoint in targets {
        if cancelled.load(std::sync::atomic::Ordering::Acquire) {return Err("Bluetooth operation was cancelled.".into());}
        let result=(||->windows::core::Result<()> {
            let filter=enumerator.GetDevice(&HSTRING::from(endpoint.filter.as_str()))?;
            let control=filter.Activate::<IKsControl>(CLSCTX_ALL,None)?;
            let property=request(if connected {KSPROPERTY_ONESHOT_RECONNECT.0 as u32} else {KSPROPERTY_ONESHOT_DISCONNECT.0 as u32},KSPROPERTY_TYPE_GET);
            let mut returned=0u32;
            control.KsProperty(&property,size_of::<KSIDENTIFIER>() as u32,std::ptr::null_mut(),0,&mut returned)
        })();
        if result.is_err() {failures+=1;}
    }
    if failures>0 {Err("Windows rejected one or more Bluetooth audio connection requests. Refresh and check the device state.".into())} else {Ok(())}
} }

/// Read actual render/capture states, without sending driver requests.
pub fn connection_state(container:GUID)->windows::core::Result<Option<bool>> { unsafe {
    let enumerator:IMMDeviceEnumerator=CoCreateInstance(&MMDeviceEnumerator,None,CLSCTX_ALL)?;
    let collection=enumerator.EnumAudioEndpoints(eAll,windows::Win32::Media::Audio::DEVICE_STATE(DEVICE_STATEMASK_ALL))?;
    let mut found=false; let mut active=false;
    for i in 0..collection.GetCount()? {
        let Ok(endpoint)=collection.Item(i) else {continue};
        let Ok(value)=property(&endpoint,&PKEY_Device_ContainerId) else {continue};
        if PropVariantToGUID(&value.0).ok()!=Some(container) {continue;}
        found=true;
        active |= endpoint.GetState().ok()==Some(DEVICE_STATE_ACTIVE);
    }
    Ok(found.then_some(active))
} }
