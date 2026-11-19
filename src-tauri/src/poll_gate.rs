use std::{sync::Mutex, time::{Duration, Instant}};

#[derive(Default)]
struct State { generation: u64, pending: Option<(u64, Instant)> }

#[derive(Default)]
pub struct PollGate(Mutex<State>);

impl PollGate {
    pub fn begin(&self) -> Option<u64> { self.begin_at(Instant::now()) }
    fn begin_at(&self, now: Instant) -> Option<u64> {
        let mut state = self.0.lock().ok()?;
        if state.pending.is_some_and(|(_, started)| now.saturating_duration_since(started) < Duration::from_secs(4)) { return None; }
        state.generation = state.generation.wrapping_add(1);
        let generation = state.generation;
        state.pending = Some((generation, now));
        Some(generation)
    }
    pub fn finish(&self, generation: u64) -> bool {
        let Ok(mut state) = self.0.lock() else { return false; };
        if state.pending.is_some_and(|(current, _)| current == generation) { state.pending = None; true } else { false }
    }
    pub fn reset(&self) { if let Ok(mut state) = self.0.lock() { state.pending = None; } }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_lost_callback_expires_and_a_late_reply_cannot_replace_the_new_result() {
        let gate = PollGate::default(); let now = Instant::now();
        let old = gate.begin_at(now).unwrap();
        assert!(gate.begin_at(now + Duration::from_secs(1)).is_none());
        let current = gate.begin_at(now + Duration::from_secs(5)).unwrap();
        assert!(!gate.finish(old)); assert!(gate.finish(current));
        assert!(gate.begin_at(now + Duration::from_secs(6)).is_some());
    }
    #[test]
    fn navigation_invalidates_the_old_page_without_waiting_for_its_callback() {
        let gate = PollGate::default(); let old = gate.begin().unwrap(); gate.reset();
        let new = gate.begin().unwrap(); assert!(!gate.finish(old)); assert!(gate.finish(new));
    }
}
