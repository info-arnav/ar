import { useState, useEffect, useRef } from 'react';
import type { Artwork } from './types';

interface GallerySceneProps {
  artworks: Array<{
    artwork: Artwork;
    position: [number, number, number];
  }>;
}

interface Vector3D {
  x: number;
  y: number;
  z: number;
}

interface PlacedArtwork {
  artwork: Artwork;
  screenX: number; // Screen position at placement (0-100%)
  screenY: number; // Screen position at placement (0-100%)
  deviceAlphaAtPlacement: number; // Device yaw when placed
  deviceBetaAtPlacement: number; // Device pitch when placed
  deviceGammaAtPlacement: number; // Device roll when placed
  distance: number; // Distance from camera
}

export function GalleryScene({ artworks }: GallerySceneProps) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [placedArtworks, setPlacedArtworks] = useState<PlacedArtwork[]>([]);
  const [currentArtworkIndex, setCurrentArtworkIndex] = useState(0);
  const [deviceRotation, setDeviceRotation] = useState({ alpha: 0, beta: 90, gamma: 0 });
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [orientationSupported, setOrientationSupported] = useState(true);
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const fov = 60; // Field of view in degrees

  const requestOrientationPermission = async () => {
    if (typeof (DeviceOrientationEvent as any).requestPermission === 'function') {
      try {
        const permission = await (DeviceOrientationEvent as any).requestPermission();
        if (permission === 'granted') {
          setPermissionGranted(true);
          window.addEventListener('deviceorientation', handleOrientation, true);
        }
      } catch (error) {
        console.error('Orientation permission denied', error);
        setOrientationSupported(false);
      }
    } else {
      // Non-iOS devices - auto enable
      setPermissionGranted(true);
      window.addEventListener('deviceorientation', handleOrientation, true);
    }
  };

  const handleOrientation = (event: DeviceOrientationEvent) => {
    if (event.alpha !== null && event.beta !== null && event.gamma !== null) {
      // Smooth out jitter with low-pass filter
      setDeviceRotation(prev => ({
        alpha: prev.alpha + (event.alpha - prev.alpha) * 0.3,
        beta: prev.beta + (event.beta - prev.beta) * 0.3,
        gamma: prev.gamma + (event.gamma - prev.gamma) * 0.3,
      }));
    }
  };

  useEffect(() => {
    // Auto request on Android/non-iOS
    if (typeof (DeviceOrientationEvent as any).requestPermission !== 'function') {
      requestOrientationPermission();
    }

    // Start camera
    const startCamera = async () => {
      try {
        const mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { 
            facingMode: 'environment',
            width: { ideal: 1920 },
            height: { ideal: 1080 }
          },
          audio: false,
        });
        setStream(mediaStream);

        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
        }
      } catch (err) {
        console.error('Camera access denied:', err);
      }
    };

    startCamera();

    return () => {
      window.removeEventListener('deviceorientation', handleOrientation);
      if (stream) {
        stream.getTracks().forEach(track => track.stop());
      }
    };
  }, []);

  // Convert screen tap to 3D ray and place artwork
  const handleTapToPlace = (e: React.TouchEvent | React.MouseEvent) => {
    if (currentArtworkIndex >= artworks.length || !containerRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    const x = ('touches' in e ? e.touches[0].clientX : e.clientX) - rect.left;
    const y = ('touches' in e ? e.touches[0].clientY : e.clientY) - rect.top;

    // Normalize to -1 to 1
    const normalizedX = (x / rect.width) * 2 - 1;
    const normalizedY = -((y / rect.height) * 2 - 1);

    // Calculate ray direction in camera space
    const fovRad = (fov * Math.PI) / 180;
    const aspectRatio = rect.width / rect.height;
    
    // Ray direction from camera
    const rayDirX = normalizedX * Math.tan(fovRad / 2) * aspectRatio;
    const rayDirY = normalizedY * Math.tan(fovRad / 2);
    const rayDirZ = -1; // Forward into the scene

    // Place artwork at fixed distance (1.5 meters for better stability)
    const distance = 1.5;
    
    // Convert device rotation to radians
    const alphaRad = (deviceRotation.alpha * Math.PI) / 180;
    const betaRad = ((deviceRotation.beta - 90) * Math.PI) / 180; // Adjust beta reference
    const gammaRad = (deviceRotation.gamma * Math.PI) / 180;

    // Calculate world space position with proper rotation
    const cosAlpha = Math.cos(alphaRad);
    const sinAlpha = Math.sin(alphaRad);
    const cosBeta = Math.cos(betaRad);
    const sinBeta = Math.sin(betaRad);
    const cosGamma = Math.cos(gammaRad);
    const sinGamma = Math.sin(gammaRad);

    // Apply full 3D rotation (yaw->pitch->roll)
    let rotX = rayDirX;
    let rotY = rayDirY;
    let rotZ = rayDirZ;

    // Yaw (alpha - compass rotation)
    const tmpX = rotX * cosAlpha - rotZ * sinAlpha;
    rotZ = rotX * sinAlpha + rotZ * cosAlpha;
    rotX = tmpX;

    // Pitch (beta - tilt)
    const tmpY = rotY * cosBeta + rotZ * sinBeta;
    rotZ = -rotY * sinBeta + rotZ * cosBeta;
    rotY = tmpY;

    const worldX = rotX * distance;
    const worldY = rotY * distance;
    const worldZ = rotZ * distance;

    // Calculate surface normal (opposite of ray direction, normalized)
    const rayLength = Math.sqrt(worldX * worldX + worldY * worldY + worldZ * worldZ);
    const surfaceNormal = {
      x: -worldX / rayLength,
      y: -worldY / rayLength,
      z: -worldZ / rayLength,
    };

    // Calculate surface rotation angles from normal
    const surfaceYaw = Math.atan2(surfaceNormal.x, surfaceNormal.z) * (180 / Math.PI);
    const surfacePitch = Math.asin(-surfaceNormal.y) * (180 / Math.PI);
    const surfaceRoll = deviceRotation.gamma; // Maintain device roll

    const placed: PlacedArtwork = {
      artwork: artworks[currentArtworkIndex].artwork,
      position3D: { x: worldX, y: worldY, z: worldZ },
      distance: distance,
      surfaceNormal: surfaceNormal,
      surfaceRotation: { 
        pitch: surfacePitch, 
        yaw: surfaceYaw, 
        roll: surfaceRoll 
      },
    };

    setPlacedArtworks([...placedArtworks, placed]);
    setCurrentArtworkIndex(currentArtworkIndex + 1);
  };

  const handleReset = () => {
    setPlacedArtworks([]);
    setCurrentArtworkIndex(0);
  };

  // Project 3D position to 2D screen space
  const project3DTo2D = (placed: PlacedArtwork) => {
    if (!containerRef.current) return { x: 50, y: 50, scale: 1, visible: true, rotation: 0 };

    const rect = containerRef.current.getBoundingClientRect();
    
    // Convert device rotation to radians (inverse for camera transform)
    const alphaRad = (-deviceRotation.alpha * Math.PI) / 180;
    const betaRad = (-(deviceRotation.beta - 90) * Math.PI) / 180;
    const gammaRad = (-deviceRotation.gamma * Math.PI) / 180;

    const cosAlpha = Math.cos(alphaRad);
    const sinAlpha = Math.sin(alphaRad);
    const cosBeta = Math.cos(betaRad);
    const sinBeta = Math.sin(betaRad);

    // Transform world space to camera space (inverse of placement rotation)
    let camX = placed.position3D.x;
    let camY = placed.position3D.y;
    let camZ = placed.position3D.z;

    // Apply inverse pitch
    let tmpY = camY * cosBeta - camZ * sinBeta;
    camZ = camY * sinBeta + camZ * cosBeta;
    camY = tmpY;

    // Apply inverse yaw
    let tmpX = camX * cosAlpha - camZ * sinAlpha;
    camZ = camX * sinAlpha + camZ * cosAlpha;
    camX = tmpX;

    // Check if behind camera
    if (camZ > -0.1) {
      return { x: 50, y: 50, scale: 0, visible: false, rotation: 0 };
    }

    // Perspective projection
    const fovRad = (fov * Math.PI) / 180;
    const aspectRatio = rect.width / rect.height;
    
    const screenX = camX / (-camZ * Math.tan(fovRad / 2) * aspectRatio);
    const screenY = camY / (-camZ * Math.tan(fovRad / 2));

    // Convert from -1,1 range to percentage
    const x = ((screenX + 1) / 2) * 100;
    const y = ((1 - screenY) / 2) * 100;

    // Scale based on distance
    const scale = 1 / (-camZ / placed.distance);

    // Calculate artwork rotation in screen space based on surface normal
    // Account for viewing angle
    const viewAngleDiff = placed.surfaceRotation.yaw - deviceRotation.alpha;
    const tiltDiff = placed.surfaceRotation.pitch - (deviceRotation.beta - 90);
    
    // Apply perspective rotation
    const rotation = placed.surfaceRotation.roll + (viewAngleDiff * 0.1);

    // Check if on screen
    const visible = x >= -20 && x <= 120 && y >= -20 && y <= 120;

    return { x, y, scale, visible, rotation };
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      width: '100vw',
      height: '100vh',
      background: '#000',
      overflow: 'hidden',
      touchAction: 'none',
    }}>
      {/* Camera feed */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
        }}
      />

      {/* AR overlay container - tap to place */}
      <div
        ref={containerRef}
        onTouchStart={handleTapToPlace}
        onClick={handleTapToPlace}
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          cursor: 'crosshair',
        }}
      >
        {/* Placed artworks */}
        {placedArtworks.map((placed, index) => {
          const projection = project3DTo2D(placed);
          
          if (!projection.visible) return null;
          
          return (
            <div
              key={index}
              style={{
                position: 'absolute',
                left: `${projection.x}%`,
                top: `${projection.y}%`,
                transform: `translate(-50%, -50%) scale(${projection.scale}) rotate(${projection.rotation}deg)`,
                width: '200px',
                height: '200px',
                transition: 'all 0.15s cubic-bezier(0.25, 0.46, 0.45, 0.94)',
                willChange: 'transform',
                pointerEvents: 'none',
              }}
            >
            {/* Outer glow */}
            <div style={{
              position: 'absolute',
              inset: '-15px',
              background: `radial-gradient(circle, ${placed.artwork.glowColor}40 0%, transparent 70%)`,
              filter: 'blur(20px)',
              animation: 'pulse 2s ease-in-out infinite',
            }} />

            {/* Frame */}
            <div style={{
              position: 'relative',
              width: '100%',
              height: '100%',
              padding: '12px',
              background: `linear-gradient(135deg, ${placed.artwork.frameColor} 0%, #0a0a0f 100%)`,
              borderRadius: '8px',
              boxShadow: `
                0 0 20px ${placed.artwork.glowColor}80,
                0 0 40px ${placed.artwork.glowColor}40,
                inset 0 0 20px rgba(0,0,0,0.5)
              `,
              border: `2px solid ${placed.artwork.glowColor}`,
            }}>
              {/* Inner frame */}
              <div style={{
                width: '100%',
                height: '100%',
                background: '#1a1a2e',
                padding: '8px',
                borderRadius: '4px',
                boxShadow: 'inset 0 2px 10px rgba(0,0,0,0.8)',
              }}>
                {/* Artwork */}
                <img
                  src={placed.artwork.imageUrl}
                  alt={placed.artwork.title}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    borderRadius: '2px',
                    boxShadow: `0 0 15px ${placed.artwork.glowColor}60`,
                  }}
                />
              </div>
            </div>

            {/* Label */}
            <div style={{
              position: 'absolute',
              bottom: '-35px',
              left: '50%',
              transform: 'translateX(-50%)',
              background: 'rgba(0, 0, 0, 0.85)',
              color: placed.artwork.glowColor,
              padding: '6px 16px',
              borderRadius: '20px',
              fontSize: '13px',
              fontWeight: 'bold',
              whiteSpace: 'nowrap',
              border: `2px solid ${placed.artwork.glowColor}`,
              boxShadow: `0 0 10px ${placed.artwork.glowColor}80`,
            }}>
              {placed.artwork.title}
            </div>
          </div>
        );
        })}

        {/* Center crosshair when ready to place */}
        {currentArtworkIndex < artworks.length && (
          <div style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            width: '60px',
            height: '60px',
            border: `3px solid ${artworks[currentArtworkIndex].artwork.glowColor}`,
            borderRadius: '50%',
            boxShadow: `0 0 20px ${artworks[currentArtworkIndex].artwork.glowColor}`,
            pointerEvents: 'none',
            animation: 'ping 1.5s ease-in-out infinite',
          }}>
            <div style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              width: '4px',
              height: '20px',
              background: artworks[currentArtworkIndex].artwork.glowColor,
            }} />
            <div style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              width: '20px',
              height: '4px',
              background: artworks[currentArtworkIndex].artwork.glowColor,
            }} />
          </div>
        )}
      </div>

      {/* Orientation Permission Button */}
      {!permissionGranted && (
        <button
          onClick={requestOrientationPermission}
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            padding: '20px 40px',
            background: 'linear-gradient(135deg, #4da6ff 0%, #667eea 100%)',
            color: 'white',
            border: 'none',
            borderRadius: '30px',
            fontSize: '18px',
            fontWeight: 'bold',
            cursor: 'pointer',
            boxShadow: '0 4px 20px rgba(77, 166, 255, 0.5)',
            zIndex: 1001,
          }}
        >
          📱 Enable Motion Tracking
        </button>
      )}

      {/* Instructions */}
      <div style={{
        position: 'absolute',
        top: '20px',
        left: '50%',
        transform: 'translateX(-50%)',
        background: 'rgba(0, 0, 0, 0.85)',
        color: 'white',
        padding: '12px 24px',
        borderRadius: '25px',
        fontSize: '14px',
        fontWeight: 'bold',
        zIndex: 1000,
        border: '2px solid rgba(255, 255, 255, 0.3)',
        textAlign: 'center',
      }}>
        {!permissionGranted 
          ? '⚠️ Enable motion tracking first'
          : currentArtworkIndex < artworks.length
          ? `📍 Tap to place "${artworks[currentArtworkIndex].artwork.title}" (${currentArtworkIndex + 1}/${artworks.length})`
          : '✅ All artworks placed!'}
      </div>

      {/* Debug info */}
      {permissionGranted && (
        <div style={{
          position: 'absolute',
          bottom: '100px',
          left: '10px',
          background: 'rgba(0, 0, 0, 0.7)',
          color: '#0f0',
          padding: '8px',
          borderRadius: '5px',
          fontSize: '10px',
          fontFamily: 'monospace',
          zIndex: 1000,
        }}>
          α:{deviceRotation.alpha.toFixed(0)}° β:{deviceRotation.beta.toFixed(0)}° γ:{deviceRotation.gamma.toFixed(0)}°
        </div>
      )}

      {/* Reset button */}
      {placedArtworks.length > 0 && (
        <button
          onClick={handleReset}
          style={{
            position: 'absolute',
            bottom: '30px',
            right: '30px',
            padding: '12px 24px',
            background: 'rgba(255, 255, 255, 0.2)',
            color: 'white',
            border: '2px solid white',
            borderRadius: '25px',
            fontSize: '14px',
            fontWeight: 'bold',
            cursor: 'pointer',
            backdropFilter: 'blur(10px)',
            zIndex: 1000,
          }}
        >
          🔄 Reset
        </button>
      )}

      {/* Animations */}
      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 0.6; transform: scale(1); }
          50% { opacity: 1; transform: scale(1.1); }
        }
        @keyframes ping {
          0%, 100% { transform: translate(-50%, -50%) scale(1); opacity: 1; }
          50% { transform: translate(-50%, -50%) scale(1.2); opacity: 0.7; }
        }
      `}</style>
    </div>
  );
}
