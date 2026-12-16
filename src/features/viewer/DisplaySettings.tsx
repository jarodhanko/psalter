export default function DisplaySettings({ experimentalRenderer, selectPreviewRenderer, printExperimental, screenWakeStatus }: {
  experimentalRenderer: boolean; selectPreviewRenderer: (value: boolean) => void; printExperimental: boolean;
  screenWakeStatus: 'starting' | 'active' | 'expired' | 'unavailable' | 'unsupported' | 'inactive';
}) {
  return <>
          <div>
            <h3>Score settings</h3>
            <div className="book-picker interface-appearance">
              <label htmlFor="preview-renderer">Score renderer</label>
              <select id="preview-renderer" value={experimentalRenderer ? 'abc2svg' : 'abcjs'} onChange={event => selectPreviewRenderer(event.target.value === 'abc2svg')} aria-describedby="preview-renderer-help">
                <option value="abcjs">Standard (abcjs)</option><option value="abc2svg">Experimental (abc2svg)</option>
              </select>
              <small id="preview-renderer-help">Unsupported layouts use Standard. Audio is unchanged. {printExperimental ? 'Print uses the new renderer where supported.' : 'Print uses Standard.'} <a href="/preview-renderer/abc2svg-1.22.1-source.zip" download>Renderer source</a></small>
            </div>
          </div>
          <p className="screen-wake-status" aria-live="polite">{{
            starting: 'Screen awake: starting…',
            active: 'Screen awake: on.',
            expired: 'Screen awake: 10 minutes finished. Normal screen timeout applies.',
            unavailable: 'Screen awake: unavailable. Your browser or device is using its normal timeout.',
            unsupported: 'Screen awake: not supported by this browser.',
            inactive: 'Screen awake: off.',
          }[screenWakeStatus]} Keeps your screen on for up to 10 minutes after opening or returning, when your browser and battery allow.</p>
  </>;
}
