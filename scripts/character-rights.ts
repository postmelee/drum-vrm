import { isDeepStrictEqual } from 'node:util';

// VRM 0.0 has no VRM 1.0 allowRedistribution flag. Pin each independently
// reviewed source and output. A similar title or license string never suffices.
type LegacyReview = {
  sourceSha256: string;
  sha256: string;
  licenseName: 'CC_BY' | 'CC0' | 'Other';
  process: 'unchanged' | 'textures-2048' | 'declare-vrm-0.0';
};
export const reviewedLegacy = new Map<string, LegacyReview>([
  ['jungle-pocket', {
    sourceSha256: '28162af48f7464513f1d6a7a0d16f73bd5753e799353bc9910445a6bee54c18e',
    sha256: '28162af48f7464513f1d6a7a0d16f73bd5753e799353bc9910445a6bee54c18e',
    licenseName: 'Other', process: 'unchanged',
  }],
  ['unity-chan-sporty', {
    sourceSha256: '8b3c06d3df341816d8ed0c074cdbb5498629005da57e0df74333bee5f797a8fb',
    sha256: '8b3c06d3df341816d8ed0c074cdbb5498629005da57e0df74333bee5f797a8fb',
    licenseName: 'Other', process: 'unchanged',
  }],
  ['godette', {
    sourceSha256: '0b008f60c808eb1c83781c650e654a70d512574932e3867f80609c62d7052c6c',
    sha256: '0b008f60c808eb1c83781c650e654a70d512574932e3867f80609c62d7052c6c',
    licenseName: 'CC_BY', process: 'unchanged',
  }],
  ['avatar-sample-a', {
    sourceSha256: '2a0ccd84880b03d7b65503d8b6287f7a97f3bb4fab70a5fd0a47b433c97827f5',
    sha256: '0ef62b3922f36fc2224fa9b59d1434261f8b090d706a31e81274dfa8f9d41223',
    licenseName: 'Other', process: 'textures-2048',
  }],
  ['avatar-sample-c', {
    sourceSha256: '6ad4acb74c2ea91b46a2c6755243efd9da4e0857635b659acd55d0de5832330a',
    sha256: '8e340f434c46f740ad77c8c0caa85f8c8cdc70294e3b5e561d32c4a146469d79',
    licenseName: 'Other', process: 'textures-2048',
  }],
  ['avatar-beta-3', {
    sourceSha256: 'f2bf78f28a24e2f75f5ca0b6c3b646654c394e4b03592dfaa0d0633ef0972b4d',
    sha256: 'bacd71145eb9a7859207c516d9a7dc158591a428f46f3d5055624c070c80d631',
    licenseName: 'CC0', process: 'declare-vrm-0.0',
  }],
  ['avatar-beta-4', {
    sourceSha256: 'b1372131bdbf233f46320146d565f342a7e4f6f4b8f2aefb301f1a283ec07e1e',
    sha256: 'b0a71610d9447dede306cda75e0ef375289eb05a60d497b78fd0a2cd595c4794',
    licenseName: 'CC0', process: 'declare-vrm-0.0',
  }],
]);

interface CharacterRecord {
  id: string;
  sha256: string;
  source?: string;
  sourceModelId?: string;
  creator?: string;
  credit?: string;
  licenseUrl?: string;
  files?: { file: string; sha256: string; source?: string }[];
  embeddedMetadata: Record<string, unknown>;
  creditRequired: boolean;
  licenseFile: string;
  additionalTermsUrl?: string;
  unmodifiedBinary: boolean;
  sourceEvidence?: { sourceBytes?: number; sourceSha256?: string; officialTerms?: string; identity: string };
  derivation?: { process: string; tool: string; changes: string };
}
interface VrmExtension { specVersion: string; meta: Record<string, unknown> }

/** Caller verifies the shipped file hash before passing the parsed extensions. */
export function verifyCharacterRights(asset: CharacterRecord, extensions: { VRM?: VrmExtension; VRMC_vrm?: VrmExtension }) {
  const { VRM: legacy, VRMC_vrm: modern } = extensions;
  const reviewed = reviewedLegacy.get(asset.id);
  const mismatch = () => new Error(`Character rights metadata mismatch: ${asset.id}`);
  if (legacy === undefined) {
    if (reviewed || modern?.specVersion !== '1.0' || modern.meta?.allowRedistribution !== true
      || asset.unmodifiedBinary !== true) throw mismatch();
    const { thumbnailImage, ...metadata } = modern.meta;
    if (!isDeepStrictEqual(metadata, asset.embeddedMetadata)
      || (metadata.creditNotation === 'required' && asset.creditRequired !== true)
      || (metadata.otherLicenseUrl && !asset.additionalTermsUrl)) throw mismatch();
    return;
  }
  if (modern !== undefined || legacy?.specVersion !== '0.0' || !reviewed || reviewed.sha256 !== asset.sha256
    || !isDeepStrictEqual(legacy.meta, asset.embeddedMetadata)
    || legacy.meta.licenseName !== reviewed.licenseName || legacy.meta.allowedUserName !== 'Everyone') throw mismatch();
  if (reviewed.process === 'unchanged') {
    if (asset.unmodifiedBinary !== true || asset.sha256 !== reviewed.sourceSha256) throw mismatch();
  } else if (asset.unmodifiedBinary !== false || asset.sourceEvidence?.sourceSha256 !== reviewed.sourceSha256
    || !((asset.sourceEvidence.sourceBytes ?? 0) > 0) || !asset.sourceEvidence.officialTerms || !asset.sourceEvidence.identity
    || asset.derivation?.process !== reviewed.process || !asset.derivation.tool || !asset.derivation.changes) throw mismatch();
  if (asset.id === 'unity-chan-sporty') {
    // This Hub download is pinned by model ID and digest, not a Git commit.
    const packet = asset.files?.find(f => f.file === 'License/UCL3.0.zip');
    if (asset.sourceModelId !== '6509103605779193270'
      || asset.source !== 'https://hub.vroid.com/en/characters/4802476145633298032/models/6509103605779193270'
      || asset.creator !== '氷音 (@hyoune_ds)' || asset.creditRequired !== true
      || asset.credit !== '氷音 (@hyoune_ds) · © Unity Technologies Japan/UCL'
      || asset.licenseUrl !== 'https://unity3d.jp/unity-chan_contents/license.php?lang=ja'
      || asset.licenseFile !== 'License/UCL3.0.zip'
      || packet?.sha256 !== '661d4d03d4963906310e157c738832d16fb8bde5b91275749a80ab218f97a29c'
      || packet.source !== 'https://unity3d.jp/unity-chan_contents/download.php?id=UnityChanLicenseDoc&v=3.0') throw mismatch();
  }
  if (reviewed.licenseName === 'Other') {
    const ucl = asset.id === 'unity-chan-sporty';
    const jungle = asset.id === 'jungle-pocket';
    if (jungle && (asset.sourceModelId !== '6065850769869039752'
      || asset.source !== 'https://hub.vroid.com/en/characters/8662418909988554552/models/6065850769869039752'
      || asset.creator !== 'felix catux' || asset.creditRequired !== false
      || asset.licenseFile !== 'jungle-pocket-NOTICE.txt' || asset.licenseUrl !== asset.additionalTermsUrl
      || legacy.meta.commercialUssageName !== 'Disallow')) throw mismatch();
    if ((!ucl && !jungle && asset.licenseFile !== 'VRoid-Sample-Conditions.txt') || !asset.additionalTermsUrl
      || legacy.meta.otherLicenseUrl !== asset.additionalTermsUrl || legacy.meta.otherPermissionUrl !== asset.additionalTermsUrl) throw mismatch();
    const terms = new URL(asset.additionalTermsUrl);
    if (terms.origin !== 'https://hub.vroid.com' || terms.pathname !== '/license' || terms.searchParams.get('version') !== '1'
      || terms.searchParams.get('redistribution') !== 'allow' || terms.searchParams.get('modification') !== 'allow'
      || terms.searchParams.get('credit') !== (ucl ? 'necessary' : 'unnecessary')
      || (jungle && (terms.searchParams.get('personal_commercial_use') !== 'disallow'
        || terms.searchParams.get('corporate_commercial_use') !== 'disallow'))
      || ((ucl || jungle) && (terms.searchParams.get('sexual_expression') !== 'disallow'
        || terms.searchParams.get('violent_expression') !== 'disallow'))) throw mismatch();
  } else if (legacy.meta.otherLicenseUrl || legacy.meta.otherPermissionUrl
    || (reviewed.licenseName === 'CC_BY' && (asset.licenseFile !== 'CC-BY-3.0.txt' || asset.creditRequired !== true))
    || (reviewed.licenseName === 'CC0' && asset.licenseFile !== 'CC0-1.0.txt')) throw mismatch();
}
