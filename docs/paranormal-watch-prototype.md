# Paranormal Watch — courthouse proof of concept

Status: **development-only; not published**.

Branch: `feature/paranormal-watch-courthouse-prototype`

Component: `src/components/ParanormalWatchCourthousePrototype.tsx`

## Scope
- Single planned camera: Historic Chester County Courthouse view, operated by FOX 29.
- Public source page: https://www.fox29.com/west-chester-webcam
- No camera feed is embedded, scraped, proxied, recorded, or analyzed.
- Local test-video file picker enables actual client-side pixel-difference motion analysis.
- Displays motion-region bounding boxes, motion coverage, sensitivity, and scan controls.
- Video stays in the browser: no network upload, backend storage, or user submissions.
- No public navigation or imports. The production app is unchanged.

## How to test before permission
1. On a development checkout of this branch, temporarily import and render `ParanormalWatchCourthousePrototype` in a private test view (do not commit the public route).
2. Select a video file stored on the device; play it.
3. Move a person or object across the test footage and confirm boxes appear. Adjust sensitivity.
4. Test Android Chrome and desktop browsers. Verify controls, pause, and cleanup.
5. Remove the temporary test import before merging any unrelated changes.

## Before going live
1. Obtain written authorization from FOX 29 for embedding/redistribution **and automated frame analysis**, and clarify recording/retention rights.
2. Identify an approved stream or frame source; confirm its access controls, CORS/canvas origin-clean behavior, mobile compatibility, and uptime.
3. Integrate an authorized feed adapter. Do not bypass access restrictions or scrape stream endpoints.
4. If frame access is not permitted, display viewing-only mode without detection claims.
5. Add accessibility, camera offline state, privacy/rights attribution, and cross-browser QA.
6. Review performance and bandwidth; avoid server-side video relaying unless explicitly authorized.
7. Add an explicit feature flag and a public navigation entry **only after authorization and testing**.

## Scientific accuracy
The tracker measures frame-to-frame pixel differences. It does not detect ghosts or paranormal phenomena. Weather, lighting, shadows, insects, vehicles, people, compression, and camera motion can all cause detections.
