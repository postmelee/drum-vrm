//! Shared rendered/checking dimensions, in metres. This is an engineering
//! approximation with a point terminal and a faceted bead.
use std::sync::OnceLock;

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct StickProfile {
    pub butt_length: f64,
    /// Index of the widest station of the bead in the terminal profile.
    pub bead_station: usize,
    /// Increasing distance back from the contact tip, and the radial extent.
    pub terminal: Vec<[f64; 2]>,
}

pub fn profile() -> &'static StickProfile {
    static PROFILE: OnceLock<StickProfile> = OnceLock::new();
    PROFILE.get_or_init(|| {
        serde_json::from_str(include_str!("../../../shared/stick-profile.json"))
            .expect("valid shared stick dimensions")
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn shared_terminal_has_ordered_stations_and_a_bounded_bead() {
        let p = profile();
        assert!(p.butt_length > 0.);
        assert_eq!(p.terminal[0], [0., 0.]);
        assert!(p.terminal.windows(2).all(|pair| pair[0][0] < pair[1][0]));
        let i = p.bead_station;
        let [back, radius] = p.terminal[i];
        assert!(back < 0.020 && radius > p.terminal[i - 1][1] && radius > p.terminal[i + 1][1]);
        let max_radius = p.terminal.last().unwrap()[1];
        assert!(p.terminal.iter().all(|s| s[1] <= max_radius));
        assert!(p
            .terminal
            .iter()
            .flatten()
            .all(|n| n.is_finite() && *n >= 0.));
    }
}
