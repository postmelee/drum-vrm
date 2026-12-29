// Adapted from Songsterr Downloader (https://github.com/Metaphysics0/songsterr-downloader,
// commit d74a6d705419391502e4a1ca6c16e38473c77ad0), Copyright 2026 Ryan Roberts, MIT License.

export interface ConversionWarning {
  code: string;
  message: string;
  location?: string;
}

export interface SongsterrStateMetaCurrentTrack {
  partId: number;
  instrumentId: number;
  title?: string;
  name?: string;
  isDrums?: boolean;
  tuning?: number[];
}

export interface SongsterrStateMetaCurrent {
  songId: number;
  revisionId: number;
  image: string;
  title: string;
  artist: string;
  artistId?: number;
  byLinkUrl?: string;
  tracks: SongsterrStateMetaCurrentTrack[];
}

export type SelectedSong = SongsterrStateMetaCurrent;

export interface SongsterrRevisionNotePayload {
  fret?: number;
  string?: number;
  rest?: boolean;
  tie?: boolean;
  dead?: boolean;
  ghost?: boolean;
  hp?: boolean;
  staccato?: boolean;
  accentuated?: boolean;
  wideVibrato?: boolean;
  vibrato?: boolean;
  slide?: string;
  harmonic?: string;
  harmonicFret?: number;
  bend?: {
    tone: number;
    points: { position: number; tone: number }[];
  };
}

export interface SongsterrRevisionBeatPayload {
  rest?: boolean;
  duration?: [number, number];
  dots?: number;
  type?: number;
  tuplet?: number;
  graceNote?: string;
  velocity?: string;
  pickStroke?: string;
  palmMute?: boolean;
  wideVibrato?: boolean;
  vibratoWithTremoloBar?: boolean;
  vibrato?: boolean;
  text?: string | { text?: string };
  notes?: SongsterrRevisionNotePayload[];
}

export interface SongsterrRevisionVoicePayload {
  rest?: boolean;
  beats?: SongsterrRevisionBeatPayload[];
}

export interface SongsterrRevisionMeasurePayload {
  signature?: [number, number];
  marker?: string | { text: string; width?: number };
  repeatStart?: boolean;
  repeat?: number;
  repeatCount?: number;
  alternateEnding?: number | number[];
  doubleBarline?: boolean;
  voices?: SongsterrRevisionVoicePayload[];
}

export interface SongsterrRevisionAutomationTempoPoint {
  measure: number;
  bpm: number;
  position: number;
  type?: number;
}

export interface SongsterrRevisionTrackPayload {
  instrumentId?: number;
  name?: string;
  tuning?: number[];
  measures?: SongsterrRevisionMeasurePayload[];
  automations?: {
    tempo?: SongsterrRevisionAutomationTempoPoint[];
  };
}
