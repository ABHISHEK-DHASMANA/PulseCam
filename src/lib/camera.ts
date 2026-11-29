/**
 * Camera access utilities.
 * Handles getUserMedia, permission errors, and device enumeration.
 */

export type CameraFacing = 'user' | 'environment';

export interface CameraError {
  type: 'permission' | 'not-found' | 'unsupported' | 'unknown';
  message: string;
}

/** Request camera access and return a MediaStream. */
export async function startCamera(
  facing: CameraFacing = 'user',
  videoEl?: HTMLVideoElement
): Promise<{ stream: MediaStream; error?: never } | { stream?: never; error: CameraError }> {
  if (!navigator.mediaDevices?.getUserMedia) {
    return {
      error: {
        type: 'unsupported',
        message: 'Your browser does not support camera access. Please try Chrome, Firefox, or Safari.',
      },
    };
  }

  try {
    const constraints: MediaStreamConstraints = {
      video: {
        facingMode: facing,
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 30, min: 15 },
      },
      audio: false,
    };

    const stream = await navigator.mediaDevices.getUserMedia(constraints);

    if (videoEl) {
      videoEl.srcObject = stream;
      videoEl.play().catch(() => {/* autoplay blocked; user interaction will start it */});
    }

    return { stream };
  } catch (err: unknown) {
    if (err instanceof DOMException) {
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        return {
          error: {
            type: 'permission',
            message: 'Camera permission was denied. Please allow camera access in your browser settings and reload.',
          },
        };
      }
      if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        return {
          error: {
            type: 'not-found',
            message: 'No camera was found on this device.',
          },
        };
      }
    }
    return {
      error: {
        type: 'unknown',
        message: `Camera error: ${err instanceof Error ? err.message : String(err)}`,
      },
    };
  }
}

/** Stop all tracks of a media stream. */
export function stopCamera(stream: MediaStream | null): void {
  if (!stream) return;
  stream.getTracks().forEach((track) => track.stop());
}

/** List available video input devices. */
export async function listCameras(): Promise<MediaDeviceInfo[]> {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'videoinput');
  } catch {
    return [];
  }
}
