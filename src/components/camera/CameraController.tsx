import React, { useRef, useEffect } from 'react';
import { useThree, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { useColony } from '../../context/ColonyContext';

export const CameraController: React.FC = () => {
  const { camera, gl } = useThree();
  const controlsRef = useRef<any>(null);
  const { targetCameraPosition, targetLookAt } = useColony();

  // Smooth lerping destination vectors
  const desiredCamPos = useRef(new THREE.Vector3(...targetCameraPosition));
  const desiredLookAt = useRef(new THREE.Vector3(...targetLookAt));
  const isMovingToTarget = useRef(false);

  useEffect(() => {
    desiredCamPos.current.set(...targetCameraPosition);
    desiredLookAt.current.set(...targetLookAt);
    // A selected district/building may move the camera once, but manual
    // orbiting must never be continuously pulled back to that viewpoint.
    isMovingToTarget.current = true;
  }, [targetCameraPosition, targetLookAt]);

  useFrame((_, delta) => {
    if (!controlsRef.current) return;

    if (!isMovingToTarget.current) return;

    // Smoothly fly to application-requested views, then hand control back
    // entirely to OrbitControls for free exploration.
    const lerpSpeed = Math.min(1, delta * 3.5);

    camera.position.lerp(desiredCamPos.current, lerpSpeed);
    controlsRef.current.target.lerp(desiredLookAt.current, lerpSpeed);
    controlsRef.current.update();

    if (
      camera.position.distanceToSquared(desiredCamPos.current) < 0.01 &&
      controlsRef.current.target.distanceToSquared(desiredLookAt.current) < 0.01
    ) {
      camera.position.copy(desiredCamPos.current);
      controlsRef.current.target.copy(desiredLookAt.current);
      controlsRef.current.update();
      isMovingToTarget.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      args={[camera, gl.domElement]}
      enableDamping
      dampingFactor={0.06}
      minDistance={6}
      maxDistance={340}
      // Strictly prevent dipping below the lunar surface
      maxPolarAngle={Math.PI / 2 - 0.05}
      minPolarAngle={0.05}
      rotateSpeed={0.7}
      zoomSpeed={0.85}
      panSpeed={1}
      screenSpacePanning
      touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }}
      onStart={() => {
        // A mouse drag or touch gesture takes ownership immediately.
        isMovingToTarget.current = false;
      }}
    />
  );
};
