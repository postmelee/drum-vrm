// Adapted from Songsterr Downloader (https://github.com/Metaphysics0/songsterr-downloader,
// commit d74a6d705419391502e4a1ca6c16e38473c77ad0), Copyright 2026 Ryan Roberts, MIT License.

import type { SelectedSong, SongsterrStateMetaCurrentTrack } from './types';

export const CDN_BASE_URL = 'https://dqsljvtekg760.cloudfront.net';
export const CDN_BASE_URL_2 = 'https://d3d3l6a6rcgkaf.cloudfront.net';

const MAX_TRACKS = 100;
const MAX_TEXT_LENGTH = 300;
const IMAGE_PATTERN = /^(?=.{1,100}$)[\w-]+(\.[\w-]+)*$/;

export class InvalidTabMetaError extends Error {
  constructor(reason: string) {
    super(`Invalid Songsterr tab data: ${reason}`);
    this.name = 'InvalidTabMetaError';
  }
}

export function buildRevisionJsonUrl({
  songId,
  revisionId,
  image,
  partId,
  cdnBaseUrl = CDN_BASE_URL,
}: {
  songId: number;
  revisionId: number;
  image: string;
  partId: number;
  cdnBaseUrl?: string;
}): string {
  return `${cdnBaseUrl}/${songId}/${revisionId}/${image}/${partId}.json`;
}

export function parseSelectedSong(input: unknown): SelectedSong {
  if (!isRecord(input)) throw new InvalidTabMetaError('not an object');

  const songId = positiveInteger(input.songId, 'songId');
  const revisionId = positiveInteger(input.revisionId, 'revisionId');

  if (typeof input.image !== 'string' || !IMAGE_PATTERN.test(input.image)) {
    throw new InvalidTabMetaError('image');
  }

  if (!Array.isArray(input.tracks) || input.tracks.length === 0) {
    throw new InvalidTabMetaError('tracks');
  }
  if (input.tracks.length > MAX_TRACKS) {
    throw new InvalidTabMetaError('too many tracks');
  }

  const song: SelectedSong = {
    songId,
    revisionId,
    image: input.image,
    title: text(input.title) || 'Song',
    artist: text(input.artist) || 'Unknown Artist',
    tracks: input.tracks.map(parseTrack),
  };

  if (Number.isSafeInteger(input.artistId) && (input.artistId as number) > 0) {
    song.artistId = input.artistId as number;
  }

  const byLinkUrl = text(input.byLinkUrl);
  if (byLinkUrl && /^https:\/\/www\.songsterr\.com\//.test(byLinkUrl)) {
    song.byLinkUrl = byLinkUrl;
  }

  return song;
}

function parseTrack(input: unknown): SongsterrStateMetaCurrentTrack {
  if (!isRecord(input)) throw new InvalidTabMetaError('track');

  const partId = input.partId;
  if (!Number.isSafeInteger(partId) || (partId as number) < 0 || (partId as number) > 1000) {
    throw new InvalidTabMetaError('track partId');
  }

  const instrumentId = input.instrumentId;
  if (!Number.isSafeInteger(instrumentId) || (instrumentId as number) < 0 || (instrumentId as number) > 1024) {
    throw new InvalidTabMetaError('track instrumentId');
  }

  const track: SongsterrStateMetaCurrentTrack = {
    partId: partId as number,
    instrumentId: instrumentId as number,
  };

  const title = text(input.title);
  if (title) track.title = title;
  const name = text(input.name);
  if (name) track.name = name;
  if (typeof input.isDrums === 'boolean') track.isDrums = input.isDrums;

  if (
    Array.isArray(input.tuning) &&
    input.tuning.length <= 12 &&
    input.tuning.every((note) => Number.isSafeInteger(note) && note >= 0 && note <= 127)
  ) {
    track.tuning = input.tuning as number[];
  }

  return track;
}

function positiveInteger(value: unknown, field: string): number {
  if (!Number.isSafeInteger(value) || (value as number) <= 0) {
    throw new InvalidTabMetaError(field);
  }
  return value as number;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, MAX_TEXT_LENGTH) : '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
