//! While one hand leads a close pair of soft snare hits, the elbow can
//! change swivel bins repeatedly around an otherwise quiet wrist. Use a
//! single bend plane through the cluster, leaving the grip entirely alone.
use super::{add, crash_follow::preserves_motion, distance, mul, Bridge, Guide, Motion, Vec3};

const RATE: f64 = 3840.;
const FRAME: usize = 32; // 120 Hz
const PAD: usize = 8 * FRAME;
const MAX_RADIUS: usize = 7 * FRAME;
const MAX_PAIRS: usize = 64;
const MAX_CHECKS: usize = 4;

fn interval(a: &super::Hit, b: &super::Hit) -> Option<(f64, f64)> {
    if a.piece_id != b.piece_id
        || b.articulation != "center"
        || !(140_000..=400_000).contains(&a.time_us.abs_diff(b.time_us))
    {
        return None;
    }
    Some((a.time.min(b.time) + 0.040, a.time.max(b.time) - 0.040))
}

fn reversal(a: Vec3, b: Vec3, c: Vec3) -> f64 {
    distance(add(a, c), mul(b, 2.))
}

#[test]
fn snare_return_leaves_contact_room_on_both_sides() {
    let mut a = crate::motion::inspection_tests::two_strokes().plan.hits[0].clone();
    a.articulation = "center".into();
    a.time_us = 1_000_000;
    a.time = 1.;
    let mut b = a.clone();
    b.time_us += 200_000;
    b.time += 0.20;
    assert_eq!(interval(&a, &b), Some((a.time + 0.04, b.time - 0.04)));
    assert_eq!(interval(&a, &b), interval(&b, &a));
    b.articulation = "sideStick".into();
    assert_eq!(interval(&a, &b), None);
    b.articulation = "center".into();
    for delta in [139_999, 400_001] {
        b.time_us = a.time_us + delta;
        b.time = b.time_us as f64 / 1e6;
        assert_eq!(interval(&a, &b), None);
    }
}

impl Motion {
    fn snare_peak(&self, l: usize, from: f64, to: f64) -> Option<(f64, f64)> {
        let profile = self.profile.as_ref()?;
        // Rank elbow reversals in excess of wrist motion, in metres.
        let mut best = (0.002, 0.);
        let at = |i: i32| {
            let t = from + f64::from(i) / super::HZ;
            let p = profile.turned(crate::body_motion::at(&self.body_turns, t));
            self.scan_hands(t, &p, [l == 0, l == 1])[l]
        };
        let (mut a, mut b) = (at(0)?, at(1)?);
        for i in 2..=((to - from) * super::HZ) as i32 {
            let c = at(i)?;
            let score = reversal(a.middle, b.middle, c.middle) - reversal(a.end, b.end, c.end);
            if score > best.0 {
                best = (score, from + f64::from(i - 1) / super::HZ);
            }
            (a, b) = (b, c);
        }
        (best.1 > 0.).then_some(best)
    }

    fn snare_guide(&self, l: usize, t: f64) -> Option<Bridge> {
        let center = PAD + MAX_RADIUS;
        let samples = (0..=2 * center)
            .map(|i| self.arm_sample(t + (i as f64 - center as f64) / RATE))
            .collect::<Option<Vec<_>>>()?;
        let mut path: Vec<_> = samples.iter().map(|s| [s.hands[l].middle; 2]).collect();
        let mut best = None;
        let mut score = f64::INFINITY;
        // Include two 30 Hz frames on each side when checking the joins.
        for radius in [MAX_RADIUS, 5 * FRAME, 3 * FRAME] {
            let (a, b) = (center - radius, center + radius);
            let (start, end) = (samples[a].time, samples[b].time);
            if self.arm_bridges[l]
                .iter()
                .any(|g| g.start < end && g.end > start)
                || (l == 1 && self.overlaps_recovery(start, end))
                || self
                    .plan
                    .hits
                    .get(self.plan.hits.partition_point(|h| h.time <= start))
                    .is_some_and(|h| h.time < end)
            {
                continue;
            }
            // Only move the pole outwards. No guide crosses a source hit, even
            // an off-grid strike by the opposite hand or a pedal.
            'trial: for swivel in [0., 0.05, 0.10, 0.15] {
                let bridge = Bridge {
                    start,
                    end,
                    poles: [a, b].map(|i| samples[i].hands[l].middle),
                    guide: Guide::Arc {
                        pivot: None,
                        swivel: if l == 0 { -swivel } else { swivel },
                        weight: 1.,
                    },
                };
                let check = |s: &super::Sample| {
                    let h = bridge.at(l, s.time, &s.profile, s.hands[l])?;
                    (!self.count_in.is_active(s.time) && self.accepts_arm(s, l, h))
                        .then_some(h.middle)
                };
                for i in a + 1..b {
                    let Some(middle) = check(&samples[i]) else {
                        continue 'trial;
                    };
                    path[i][1] = middle;
                }
                let window = &path[a - PAD..=b + PAD];
                let peak = |k: usize, n: usize| {
                    window
                        .windows(2 * n + 1)
                        .map(|w| reversal(w[0][k], w[n][k], w[2 * n][k]))
                        .fold(0., f64::max)
                };
                let fine = peak(1, 1);
                let coarse = peak(1, FRAME);
                let cost = fine + coarse;
                if cost < score
                    && fine < peak(0, 1) * 0.5
                    && coarse < peak(0, FRAME) * 0.9
                    && preserves_motion(window)
                {
                    score = cost;
                    best = Some(bridge);
                }
            }
            for point in &mut path[a..=b] {
                point[1] = point[0];
            }
        }
        best
    }

    pub(super) fn ease_snare_exchanges(&mut self) {
        let mut hands = self
            .plan
            .hits
            .iter()
            .filter(|h| matches!(h.limb, Some(0 | 1)))
            .peekable();
        let mut peaks = Vec::new();
        let mut pairs = 0;
        while let Some(h) = hands.next() {
            if !hands
                .peek()
                .is_some_and(|next| super::super::snare_roll::roll_pair(h, next))
            {
                continue;
            }
            pairs += 1;
            if pairs > MAX_PAIRS {
                break;
            }
            let l = h.limb.unwrap();
            let hand = &self.limbs[l];
            let i = hand.partition_point(|&id| self.plan.hits[id].time < h.time);
            for &id in i
                .checked_sub(1)
                .and_then(|j| hand.get(j))
                .into_iter()
                .chain(hand.get(i + 1))
            {
                let other = &self.plan.hits[id];
                let Some((from, to)) = interval(h, other) else {
                    continue;
                };
                if let Some((peak, t)) = self.snare_peak(l, from, to) {
                    peaks.push((peak, t, l));
                }
            }
        }
        peaks.sort_by(|a, b| b.0.total_cmp(&a.0));
        for (_, t, l) in peaks.into_iter().take(MAX_CHECKS) {
            if let Some(bridge) = self.snare_guide(l, t) {
                self.arm_bridges[l].push(bridge);
                self.arm_bridges[l].sort_by(|a, b| a.start.total_cmp(&b.start));
            }
        }
    }
}
