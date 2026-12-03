import { memo, useEffect } from 'react';
import { DeferredFeature } from '../DeferredFeature';
import { usePlaybackTracking } from './usePlaybackTracking';

const loadSelectionStatus = () => import('./PlaybackSelectionStatus').then(module => module.PlaybackSelectionStatus);


export type PlaybackTrackingControllerValue = ReturnType<typeof usePlaybackTracking>;

/** Optional tracking loads independently; static booklet copies never mount it. */
export const PlaybackTrackingController = memo(function PlaybackTrackingController({ song, abc, voices, allParts, busy, deferred, onChange }: {
  song: string; abc: string; allParts: boolean; voices: readonly { id: string; name?: string }[]; busy: boolean; deferred: boolean; onChange: (controller: PlaybackTrackingControllerValue) => void;
}) {
  const controller = usePlaybackTracking(song, abc, true, busy, voices, allParts);
  useEffect(() => { onChange(controller); }, [controller, onChange]);
  if (!controller.pending && !controller.notice && !controller.overlapping.length && !(busy && deferred)) return null;
  return <DeferredFeature load={loadSelectionStatus} featureProps={{controller,busy,deferred}} label="note selection" />;
});
