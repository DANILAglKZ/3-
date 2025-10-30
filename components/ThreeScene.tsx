
import React, { useRef, useEffect, useState, useMemo, useCallback } from 'react';
import AiChatPanel from './AiChatPanel';

// Since Three.js is loaded from a CDN, we need to declare it to TypeScript
declare const THREE: any;

// FIX: Add TypeScript declarations for the THREE namespace to resolve errors
// with type annotations like THREE.Group, THREE.Mesh, etc.
declare namespace THREE {
  type Group = any;
  type MeshStandardMaterial = any;
  type Mesh = any;
  type GridHelper = any;
  type PointerLockControls = any;
  type BoxHelper = any;
  type Raycaster = any;
  type Vector2 = any;
  type Vector3 = any;
  type Euler = any;
  type TransformControls = any;
  type Line = any;
}

export interface SceneObject {
  id: string;
  type: 'door' | 'window' | 'wall' | 'sphere' | 'opening';
  position: THREE.Vector3;
  rotation: THREE.Euler;
  dimensions: { width: number; height: number; depth: number };
  color?: string;
}

export interface RoomDimensions {
  width: string;
  height: string;
  depth: string;
}

const EXTERIOR_WALL_THICKNESS = 0.2;

const PRESET_COLORS = [
    '#ffffff', '#c2c2c2', '#828282', '#000000',
    '#ff3d3d', '#ff9e3d', '#fffa3d', '#9eff3d',
    '#3dff4b', '#3dffdb', '#3dc2ff', '#3d4bff',
    '#9a3dff', '#ff3df8', '#ff3d94', '#944a00',
    '#f5deb3', '#8b4513'
];


/**
 * Loads the initial room dimensions from localStorage, falling back to defaults.
 * @returns The stored or default room dimensions.
 */
const getInitialDimensions = (): RoomDimensions => {
  try {
    const savedItem = window.localStorage.getItem('roomDimensions');
    if (savedItem) {
      const parsed = JSON.parse(savedItem);
      // Basic validation to ensure the loaded data is in the expected format
      if (parsed && typeof parsed.width !== 'undefined' && typeof parsed.height !== 'undefined' && typeof parsed.depth !== 'undefined') {
        return parsed;
      }
    }
  } catch (error)
    {
    console.error("Error reading room dimensions from localStorage:", error);
  }
  // Return default values if nothing is stored or if the data is invalid
  return { width: '5', height: '3', depth: '8' };
};

/**
 * Provides a default set of objects to populate the scene initially, based on user's last saved state.
 * @returns An array of SceneObject.
 */
const getInitialObjects = (): SceneObject[] => {
    // Start with an empty room to allow for fresh designs
    return [];
};


const ThreeScene: React.FC = () => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [instructionsVisible, setInstructionsVisible] = useState(true);
  const [isDataPanelVisible, setIsDataPanelVisible] = useState(false);
  const [copyButtonText, setCopyButtonText] = useState('Копировать');
  const [isAiPanelVisible, setIsAiPanelVisible] = useState(true);
  const [isPropertiesPanelOpen, setIsPropertiesPanelOpen] = useState(false);


  // Movement state refs
  const velocity = useRef(new THREE.Vector3());
  const direction = useRef(new THREE.Vector3());
  const moveForward = useRef(false);
  const moveBackward = useRef(false);
  const moveLeft = useRef(false);
  const moveRight = useRef(false);
  const moveUp = useRef(false);
  const moveDown = useRef(false);
  const prevTime = useRef(performance.now());
  const keyUnlockInProgress = useRef(false);
  const justFinishedDragging = useRef(false);

  // Room dimensions state, now loaded from localStorage on initialization
  const [roomDimensions, setRoomDimensions] = useState<RoomDimensions>(getInitialDimensions);
  const heightRef = useRef<number>(Math.max(1, parseFloat(roomDimensions.height) || 0));

  // Scene objects state, now with a default layout
  const [objects, setObjects] = useState<SceneObject[]>(getInitialObjects);
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [transformMode, setTransformMode] = useState<'translate' | 'rotate' | null>(null);

  // Derived state for the selected object
  const selectedObject = useMemo(() => {
    return objects.find(obj => obj.id === selectedObjectId) || null;
  }, [objects, selectedObjectId]);

  // Refs for Three.js objects
  const sceneRef = useRef<any>(null);
  const cameraRef = useRef<any>(null);
  const rendererRef = useRef<any>(null);
  const roomGroupRef = useRef<THREE.Group | null>(null);
  const objectsGroupRef = useRef<THREE.Group | null>(null);
  const selectionBoxRef = useRef<THREE.BoxHelper | null>(null);
  const wallMaterialRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const ceilingMaterialRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const groundRef = useRef<THREE.Mesh | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const controlsRef = useRef<THREE.PointerLockControls | null>(null);
  const transformControlsRef = useRef<THREE.TransformControls | null>(null);
  const compassRef = useRef<HTMLDivElement>(null);
  const angleDisplayRef = useRef<HTMLSpanElement>(null);
  const cameraAngleRef = useRef(0);
  
  // Refs for raycasting
  const raycaster = useRef(new THREE.Raycaster());
  const pointer = useRef(new THREE.Vector2());
  
  const handleRemoveSelected = useCallback(() => {
    setSelectedObjectId(currentId => {
        if (currentId) {
            setObjects(prevObjs => prevObjs.filter(obj => obj.id !== currentId));
        }
        return null;
    });
  }, []);

  // Main setup effect
  useEffect(() => {
    if (!mountRef.current) return;

    const currentMount = mountRef.current;
    let animationFrameId: number;

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    scene.background = new THREE.Color(0x87ceeb);
    scene.fog = new THREE.Fog(0x87ceeb, 0, 750);

    const camera = new THREE.PerspectiveCamera(75, currentMount.clientWidth / currentMount.clientHeight, 1, 1000);
    cameraRef.current = camera;
    camera.position.y = 0;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    rendererRef.current = renderer;
    renderer.setSize(currentMount.clientWidth, currentMount.clientHeight);
    renderer.setPixelRatio(window.devicePixelRatio);
    currentMount.appendChild(renderer.domElement);
    
    const controls = new THREE.PointerLockControls(camera, renderer.domElement);
    controlsRef.current = controls;
    scene.add(controls.getObject());

    const onLock = () => {
        setInstructionsVisible(false);
        setSelectedObjectId(null);
    };
    const onUnlock = () => {
        if (keyUnlockInProgress.current) {
            keyUnlockInProgress.current = false;
        } else {
            setInstructionsVisible(true);
        }
    };
    controls.addEventListener('lock', onLock);
    controls.addEventListener('unlock', onUnlock);
    
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
          return;
      }
      
      if (event.code === 'Delete' || event.code === 'Backspace') {
          event.preventDefault();
          handleRemoveSelected();
          return;
      }

      if (event.code === 'Tab' || event.code === 'Backquote') {
        event.preventDefault();
        if (controls.isLocked) {
          keyUnlockInProgress.current = true;
          controls.unlock();
        } else {
          controls.lock();
        }
        return;
      }
      switch (event.code) {
        case 'ArrowUp': case 'KeyW': moveForward.current = true; break;
        case 'ArrowLeft': case 'KeyA': moveLeft.current = true; break;
        case 'ArrowDown': case 'KeyS': moveBackward.current = true; break;
        case 'ArrowRight': case 'KeyD': moveRight.current = true; break;
        case 'KeyQ': moveUp.current = true; break;
        case 'KeyE': moveDown.current = true; break;
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      switch (event.code) {
        case 'ArrowUp': case 'KeyW': moveForward.current = false; break;
        case 'ArrowLeft': case 'KeyA': moveLeft.current = false; break;
        case 'ArrowDown': case 'KeyS': moveBackward.current = false; break;
        case 'ArrowRight': case 'KeyD': moveRight.current = false; break;
        case 'KeyQ': moveUp.current = false; break;
        case 'KeyE': moveDown.current = false; break;
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);

    const onPointerClick = (event: MouseEvent) => {
      if (justFinishedDragging.current) {
        justFinishedDragging.current = false;
        return;
      }
      
      if (controls.isLocked || event.shiftKey) return;
      if (!objectsGroupRef.current || !controlsRef.current) return;
      if (event.target !== renderer.domElement) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      
      raycaster.current.setFromCamera(pointer.current, camera);
      const intersects = raycaster.current.intersectObjects(objectsGroupRef.current.children, true);

      if (intersects.length > 0) {
        let intersectedObject = intersects[0].object;
        while (intersectedObject.parent && !intersectedObject.userData.id) {
          intersectedObject = intersectedObject.parent;
        }

        if (intersectedObject.userData.id) {
          const clickedObjectId = intersectedObject.userData.id;
          const clickedObject = objects.find(obj => obj.id === clickedObjectId);
          
          setSelectedObjectId(clickedObjectId);
          setTransformMode('translate');
          
          if (clickedObject && clickedObject.type !== 'sphere') {
              setIsPropertiesPanelOpen(true);
          } else {
              setIsPropertiesPanelOpen(false);
          }
        }
      } else {
        setSelectedObjectId(null);
        setIsPropertiesPanelOpen(false);
      }
    };
    currentMount.addEventListener('click', onPointerClick);
    
    const onDoubleClick = (event: MouseEvent) => {
        if (controls.isLocked || event.shiftKey) return;
        if (!objectsGroupRef.current || !controlsRef.current) return;
        if (event.target !== renderer.domElement) return;

        const rect = renderer.domElement.getBoundingClientRect();
        pointer.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        
        raycaster.current.setFromCamera(pointer.current, camera);
        const intersects = raycaster.current.intersectObjects(objectsGroupRef.current.children, true);

        if (intersects.length > 0) {
            let intersectedObject = intersects[0].object;
            while (intersectedObject.parent && !intersectedObject.userData.id) {
                intersectedObject = intersectedObject.parent;
            }
            if (intersectedObject.userData.id) {
                const clickedObjectId = intersectedObject.userData.id;
                const clickedObject = objects.find(obj => obj.id === clickedObjectId);
                if (clickedObject && clickedObject.type === 'sphere') {
                    setSelectedObjectId(clickedObjectId);
                    setIsPropertiesPanelOpen(true);
                }
            }
        }
    };
    currentMount.addEventListener('dblclick', onDoubleClick);
    
    const onPointerDown = (event: MouseEvent) => {
        if (controls.isLocked || !event.shiftKey || event.button !== 0) return;
        if (event.target !== renderer.domElement) return;

        const rect = renderer.domElement.getBoundingClientRect();
        pointer.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

        raycaster.current.setFromCamera(pointer.current, camera);
        
        const intersectableObjects = [...(roomGroupRef.current?.children || []), groundRef.current].filter(Boolean) as THREE.Mesh[];
        const intersects = raycaster.current.intersectObjects(intersectableObjects, false);

        if (intersects.length > 0) {
            const intersectionPoint = intersects[0].point;
            const diameter = 0.5;

            if (intersects[0].face?.normal) {
              const offset = intersects[0].face.normal.clone().multiplyScalar(diameter / 2);
              intersectionPoint.add(offset);
            }
            
            const newSphere: SceneObject = {
                id: `obj_${Date.now()}`,
                type: 'sphere',
                position: intersectionPoint,
                rotation: new THREE.Euler(0, 0, 0),
                dimensions: { width: diameter, height: diameter, depth: diameter },
                color: '#ffff00' // Default to yellow
            };

            setObjects(prev => [...prev, newSphere]);
        }
    };
    currentMount.addEventListener('pointerdown', onPointerDown);


    const groundGeometry = new THREE.PlaneGeometry(1000, 1000);
    const groundMaterial = new THREE.MeshStandardMaterial({ color: 0x444444, side: THREE.DoubleSide });
    const ground = new THREE.Mesh(groundGeometry, groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);
    groundRef.current = ground;
    
    const gridHelper = new THREE.GridHelper(1000, 1000);
    scene.add(gridHelper);
    gridRef.current = gridHelper;

    wallMaterialRef.current = new THREE.MeshStandardMaterial({ color: 0xcccccc, side: THREE.DoubleSide, metalness: 0.1, roughness: 0.9 });
    ceilingMaterialRef.current = new THREE.MeshStandardMaterial({ color: 0xcccccc, side: THREE.FrontSide, metalness: 0.1, roughness: 0.9 });

    const roomGroup = new THREE.Group();
    roomGroupRef.current = roomGroup;
    scene.add(roomGroup);

    const objectsGroup = new THREE.Group();
    objectsGroupRef.current = objectsGroup;
    scene.add(objectsGroup);
    
    const selectionBox = new THREE.BoxHelper(new THREE.Mesh(), 0xffff00);
    selectionBox.visible = false;
    selectionBoxRef.current = selectionBox;
    scene.add(selectionBox);

    const transformControls = new THREE.TransformControls(camera, renderer.domElement);
    
    const onDraggingChanged = (event: any) => {
        if (!event.value) {
            justFinishedDragging.current = true;
            const attachedObject = transformControls.object;
            if (attachedObject && attachedObject.userData.id) {
                const objectId = attachedObject.userData.id;
                setObjects(prev => prev.map(obj => 
                    obj.id === objectId 
                    ? { ...obj, position: attachedObject.position.clone(), rotation: attachedObject.rotation.clone() } 
                    : obj
                ));
            }
        }
    };

    transformControls.addEventListener('dragging-changed', onDraggingChanged);
    transformControlsRef.current = transformControls;
    scene.add(transformControls);

    const hemiLight = new THREE.HemisphereLight(0x87ceeb, 0x444444, 0.8);
    scene.add(hemiLight);

    const pointLight = new THREE.PointLight(0xffffff, 1, 100);
    scene.add(pointLight);

    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);
      const time = performance.now();

      if (controls.isLocked === true) {
        const delta = (time - prevTime.current) / 1000;
        velocity.current.x -= velocity.current.x * 10.0 * delta;
        velocity.current.z -= velocity.current.z * 10.0 * delta;
        velocity.current.y -= velocity.current.y * 10.0 * delta;
        direction.current.z = Number(moveForward.current) - Number(moveBackward.current);
        direction.current.x = Number(moveRight.current) - Number(moveLeft.current);
        direction.current.normalize();
        const moveSpeed = 80.0;
        if (moveForward.current || moveBackward.current) velocity.current.z -= direction.current.z * moveSpeed * delta;
        if (moveLeft.current || moveRight.current) velocity.current.x -= direction.current.x * moveSpeed * delta;
        if (moveUp.current || moveDown.current) velocity.current.y -= (Number(moveUp.current) - Number(moveDown.current)) * moveSpeed * delta;
        controls.moveRight(-velocity.current.x * delta);
        controls.moveForward(-velocity.current.z * delta);
        controls.getObject().position.y -= velocity.current.y * delta;
        
        const floorY = -(heightRef.current / 2);
        const playerEyeHeight = 1.75;
        if (controls.getObject().position.y < floorY + playerEyeHeight) {
          controls.getObject().position.y = floorY + playerEyeHeight;
          velocity.current.y = 0;
        }
      }

      // Compass update logic
      if (cameraRef.current && compassRef.current && angleDisplayRef.current) {
        const direction = new THREE.Vector3();
        cameraRef.current.getWorldDirection(direction);
        const angleRad = Math.atan2(direction.x, direction.z);
        const roseRotationRad = angleRad - Math.PI;
        compassRef.current.style.transform = `rotate(${roseRotationRad}rad)`;
        let displayAngleDeg = (-THREE.MathUtils.radToDeg(angleRad) + 180 + 360) % 360;
        angleDisplayRef.current.textContent = `${displayAngleDeg.toFixed(0)}°`;
        cameraAngleRef.current = displayAngleDeg;
      }

      prevTime.current = time;
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
        if (!currentMount) return;
        const width = currentMount.clientWidth;
        const height = currentMount.clientHeight;
        renderer.setSize(width, height);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      currentMount.removeEventListener('click', onPointerClick);
      currentMount.removeEventListener('dblclick', onDoubleClick);
      currentMount.removeEventListener('pointerdown', onPointerDown);
      controls.removeEventListener('lock', onLock);
      controls.removeEventListener('unlock', onUnlock);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('keyup', onKeyUp);
      transformControls.removeEventListener('dragging-changed', onDraggingChanged);
      
      cancelAnimationFrame(animationFrameId);
      controls.dispose();
      transformControls.dispose();
      if (currentMount && renderer.domElement) {
        currentMount.removeChild(renderer.domElement);
      }
      groundGeometry.dispose();
      groundMaterial.dispose();
      wallMaterialRef.current?.dispose();
      ceilingMaterialRef.current?.dispose();
    };
  }, []); // Keep dependencies minimal

  // Effect to update room geometry
  useEffect(() => {
    const roomGroup = roomGroupRef.current;
    const wallMaterial = wallMaterialRef.current;
    const ceilingMaterial = ceilingMaterialRef.current;
    const ground = groundRef.current;
    const grid = gridRef.current;

    if (!roomGroup || !wallMaterial || !ceilingMaterial || !ground || !grid) return;

    const width = Math.max(0, parseFloat(roomDimensions.width) || 0);
    const height = Math.max(1, parseFloat(roomDimensions.height) || 0);
    const depth = Math.max(0, parseFloat(roomDimensions.depth) || 0);
    const T = EXTERIOR_WALL_THICKNESS;
    heightRef.current = height;

    ground.position.y = -height / 2;
    grid.position.y = -height / 2 + 0.01;

    while (roomGroup.children.length > 0) {
        const mesh = roomGroup.children[0] as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        roomGroup.remove(mesh);
    }
    
    const wallOpenings = objects.filter(o => o.type === 'door' || o.type === 'window' || o.type === 'opening');

    // --- BACK WALL (Z-) ---
    const backWallOpenings = wallOpenings
        .filter(o => Math.abs(o.position.z - (-depth / 2)) < T)
        .sort((a, b) => a.position.x - b.position.x);

    let currentX = -width / 2;
    if (backWallOpenings.length === 0) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(width + 2 * T, height, T), wallMaterial);
        wall.position.set(0, 0, -depth / 2 - T / 2);
        roomGroup.add(wall);
    } else {
        // Add left corner piece if needed for full wall
        const leftCorner = new THREE.Mesh(new THREE.BoxGeometry(T, height, T), wallMaterial);
        leftCorner.position.set(-width / 2 - T/2, 0, -depth / 2 - T/2);
        roomGroup.add(leftCorner);

        backWallOpenings.forEach(o => {
            const oLeft = o.position.x - o.dimensions.width / 2;
            const oRight = o.position.x + o.dimensions.width / 2;
            if (oLeft > currentX) {
                const segWidth = oLeft - currentX;
                const seg = new THREE.Mesh(new THREE.BoxGeometry(segWidth, height, T), wallMaterial);
                seg.position.set(currentX + segWidth / 2, 0, -depth / 2 - T / 2);
                roomGroup.add(seg);
            }
            const oBottom = o.position.y - o.dimensions.height / 2;
            const oTop = o.position.y + o.dimensions.height / 2;
            if (oBottom > -height / 2) {
                const segHeight = oBottom - (-height / 2);
                const seg = new THREE.Mesh(new THREE.BoxGeometry(o.dimensions.width, segHeight, T), wallMaterial);
                seg.position.set(o.position.x, -height / 2 + segHeight / 2, -depth / 2 - T / 2);
                roomGroup.add(seg);
            }
            if (oTop < height / 2) {
                const segHeight = height / 2 - oTop;
                const seg = new THREE.Mesh(new THREE.BoxGeometry(o.dimensions.width, segHeight, T), wallMaterial);
                seg.position.set(o.position.x, height / 2 - segHeight / 2, -depth / 2 - T / 2);
                roomGroup.add(seg);
            }
            currentX = oRight;
        });
        if (currentX < width / 2) {
            const segWidth = width / 2 - currentX;
            const seg = new THREE.Mesh(new THREE.BoxGeometry(segWidth, height, T), wallMaterial);
            seg.position.set(currentX + segWidth / 2, 0, -depth / 2 - T / 2);
            roomGroup.add(seg);
        }

        const rightCorner = new THREE.Mesh(new THREE.BoxGeometry(T, height, T), wallMaterial);
        rightCorner.position.set(width / 2 + T/2, 0, -depth / 2 - T/2);
        roomGroup.add(rightCorner);
    }

    // --- FRONT WALL (Z+) ---
    const frontWallOpenings = wallOpenings
        .filter(o => Math.abs(o.position.z - (depth / 2)) < T)
        .sort((a, b) => a.position.x - b.position.x);

    currentX = -width / 2;
    if (frontWallOpenings.length === 0) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(width + 2 * T, height, T), wallMaterial);
        wall.position.set(0, 0, depth / 2 + T / 2);
        roomGroup.add(wall);
    } else {
        const leftCorner = new THREE.Mesh(new THREE.BoxGeometry(T, height, T), wallMaterial);
        leftCorner.position.set(-width / 2 - T/2, 0, depth / 2 + T/2);
        roomGroup.add(leftCorner);

        frontWallOpenings.forEach(o => {
            const oLeft = o.position.x - o.dimensions.width / 2;
            const oRight = o.position.x + o.dimensions.width / 2;
            if (oLeft > currentX) {
                const segWidth = oLeft - currentX;
                const seg = new THREE.Mesh(new THREE.BoxGeometry(segWidth, height, T), wallMaterial);
                seg.position.set(currentX + segWidth / 2, 0, depth / 2 + T / 2);
                roomGroup.add(seg);
            }
            const oBottom = o.position.y - o.dimensions.height / 2;
            const oTop = o.position.y + o.dimensions.height / 2;
            if (oBottom > -height / 2) {
                const segHeight = oBottom - (-height / 2);
                const seg = new THREE.Mesh(new THREE.BoxGeometry(o.dimensions.width, segHeight, T), wallMaterial);
                seg.position.set(o.position.x, -height / 2 + segHeight / 2, depth / 2 + T / 2);
                roomGroup.add(seg);
            }
            if (oTop < height / 2) {
                const segHeight = height / 2 - oTop;
                const seg = new THREE.Mesh(new THREE.BoxGeometry(o.dimensions.width, segHeight, T), wallMaterial);
                seg.position.set(o.position.x, height / 2 - segHeight / 2, depth / 2 + T / 2);
                roomGroup.add(seg);
            }
            currentX = oRight;
        });
        if (currentX < width / 2) {
            const segWidth = width / 2 - currentX;
            const seg = new THREE.Mesh(new THREE.BoxGeometry(segWidth, height, T), wallMaterial);
            seg.position.set(currentX + segWidth / 2, 0, depth / 2 + T / 2);
            roomGroup.add(seg);
        }

        const rightCorner = new THREE.Mesh(new THREE.BoxGeometry(T, height, T), wallMaterial);
        rightCorner.position.set(width / 2 + T/2, 0, depth / 2 + T/2);
        roomGroup.add(rightCorner);
    }
    
    // --- LEFT WALL (X-) ---
    const leftWallOpenings = wallOpenings
        .filter(o => Math.abs(o.position.x - (-width / 2)) < T)
        .sort((a, b) => a.position.z - b.position.z);
    
    let currentZ = -depth / 2;
    if (leftWallOpenings.length === 0) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(T, height, depth), wallMaterial);
        wall.position.set(-width / 2 - T / 2, 0, 0);
        roomGroup.add(wall);
    } else {
         leftWallOpenings.forEach(o => {
            const oBack = o.position.z - o.dimensions.width / 2;
            const oFront = o.position.z + o.dimensions.width / 2;
            if (oBack > currentZ) {
                const segDepth = oBack - currentZ;
                const seg = new THREE.Mesh(new THREE.BoxGeometry(T, height, segDepth), wallMaterial);
                seg.position.set(-width / 2 - T / 2, 0, currentZ + segDepth / 2);
                roomGroup.add(seg);
            }
            const oBottom = o.position.y - o.dimensions.height / 2;
            const oTop = o.position.y + o.dimensions.height / 2;
            if (oBottom > -height / 2) {
                const segHeight = oBottom - (-height / 2);
                const seg = new THREE.Mesh(new THREE.BoxGeometry(T, segHeight, o.dimensions.width), wallMaterial);
                seg.position.set(-width / 2 - T / 2, -height / 2 + segHeight / 2, o.position.z);
                roomGroup.add(seg);
            }
            if (oTop < height / 2) {
                const segHeight = height / 2 - oTop;
                const seg = new THREE.Mesh(new THREE.BoxGeometry(T, segHeight, o.dimensions.width), wallMaterial);
                seg.position.set(-width / 2 - T / 2, height / 2 - segHeight / 2, o.position.z);
                roomGroup.add(seg);
            }
            currentZ = oFront;
        });
        if (currentZ < depth / 2) {
            const segDepth = depth / 2 - currentZ;
            const seg = new THREE.Mesh(new THREE.BoxGeometry(T, height, segDepth), wallMaterial);
            seg.position.set(-width / 2 - T / 2, 0, currentZ + segDepth / 2);
            roomGroup.add(seg);
        }
    }
    
    // --- RIGHT WALL (X+) ---
    const rightWallOpenings = wallOpenings
        .filter(o => Math.abs(o.position.x - (width / 2)) < T)
        .sort((a, b) => a.position.z - b.position.z);

    currentZ = -depth / 2;
    if (rightWallOpenings.length === 0) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(T, height, depth), wallMaterial);
        wall.position.set(width / 2 + T / 2, 0, 0);
        roomGroup.add(wall);
    } else {
        rightWallOpenings.forEach(o => {
            const oBack = o.position.z - o.dimensions.width / 2;
            const oFront = o.position.z + o.dimensions.width / 2;
            if (oBack > currentZ) {
                const segDepth = oBack - currentZ;
                const seg = new THREE.Mesh(new THREE.BoxGeometry(T, height, segDepth), wallMaterial);
                seg.position.set(width / 2 + T / 2, 0, currentZ + segDepth / 2);
                roomGroup.add(seg);
            }
            const oBottom = o.position.y - o.dimensions.height / 2;
            const oTop = o.position.y + o.dimensions.height / 2;
            if (oBottom > -height / 2) {
                const segHeight = oBottom - (-height / 2);
                const seg = new THREE.Mesh(new THREE.BoxGeometry(T, segHeight, o.dimensions.width), wallMaterial);
                seg.position.set(width / 2 + T / 2, -height / 2 + segHeight / 2, o.position.z);
                roomGroup.add(seg);
            }
            if (oTop < height / 2) {
                const segHeight = height / 2 - oTop;
                const seg = new THREE.Mesh(new THREE.BoxGeometry(T, segHeight, o.dimensions.width), wallMaterial);
                seg.position.set(width / 2 + T / 2, height / 2 - segHeight / 2, o.position.z);
                roomGroup.add(seg);
            }
            currentZ = oFront;
        });
        if (currentZ < depth / 2) {
            const segDepth = depth / 2 - currentZ;
            const seg = new THREE.Mesh(new THREE.BoxGeometry(T, height, segDepth), wallMaterial);
            seg.position.set(width / 2 + T / 2, 0, currentZ + segDepth / 2);
            roomGroup.add(seg);
        }
    }

    const ceilingGeometry = new THREE.PlaneGeometry(width, depth);
    const ceiling = new THREE.Mesh(ceilingGeometry, ceilingMaterial);
    ceiling.position.set(0, height / 2, 0);
    ceiling.rotation.x = Math.PI / 2;
    roomGroup.add(ceiling);

  }, [roomDimensions, objects]);
  
  // Effect to sync objects state to Three.js scene
  useEffect(() => {
    const group = objectsGroupRef.current;
    if (!group) return;

    // Helper to properly dispose of an object's resources
    const disposeObject3D = (obj3d: any) => {
        if (!obj3d) return;
        obj3d.traverse((child: any) => {
            if (child.isMesh) {
                child.geometry?.dispose();
                if (child.material) {
                    if (Array.isArray(child.material)) {
                        child.material.forEach((m: any) => m.dispose());
                    } else {
                        child.material.dispose();
                    }
                }
            }
        });
    };

    const createDoorModel = (obj: SceneObject) => {
        const { width, height, depth } = obj.dimensions;
        const doorGroup = new THREE.Group();
        const frameMaterial = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.8, metalness: 0.2 });
        const doorMaterial = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.7, metalness: 0.1 });
        const frameThickness = 0.05;

        const topFrame = new THREE.Mesh(new THREE.BoxGeometry(width, frameThickness, depth), frameMaterial);
        topFrame.position.y = height / 2 - frameThickness / 2;
        doorGroup.add(topFrame);

        const leftFrame = new THREE.Mesh(new THREE.BoxGeometry(frameThickness, height - frameThickness, depth), frameMaterial);
        leftFrame.position.set(-width / 2 + frameThickness / 2, -frameThickness / 2, 0);
        doorGroup.add(leftFrame);

        const rightFrame = new THREE.Mesh(new THREE.BoxGeometry(frameThickness, height - frameThickness, depth), frameMaterial);
        rightFrame.position.set(width / 2 - frameThickness / 2, -frameThickness / 2, 0);
        doorGroup.add(rightFrame);

        const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(width - frameThickness * 2, height - frameThickness, depth * 0.5), doorMaterial);
        doorPanel.position.y = -frameThickness / 2;
        doorGroup.add(doorPanel);
        
        return doorGroup;
    };

    const createWindowModel = (obj: SceneObject) => {
        const { width, height, depth } = obj.dimensions;
        const windowGroup = new THREE.Group();
        const frameMaterial = new THREE.MeshStandardMaterial({ color: 0xded8c8, roughness: 0.9, metalness: 0.1 });
        const glassMaterial = new THREE.MeshStandardMaterial({ color: 0xadd8e6, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.3 });
        const frameThickness = 0.05;

        const topFrame = new THREE.Mesh(new THREE.BoxGeometry(width, frameThickness, depth), frameMaterial);
        topFrame.position.y = height / 2 - frameThickness / 2;
        windowGroup.add(topFrame);

        const bottomFrame = new THREE.Mesh(new THREE.BoxGeometry(width, frameThickness, depth), frameMaterial);
        bottomFrame.position.y = -height / 2 + frameThickness / 2;
        windowGroup.add(bottomFrame);

        const leftFrame = new THREE.Mesh(new THREE.BoxGeometry(frameThickness, height - frameThickness * 2, depth), frameMaterial);
        leftFrame.position.x = -width / 2 + frameThickness / 2;
        windowGroup.add(leftFrame);

        const rightFrame = new THREE.Mesh(new THREE.BoxGeometry(frameThickness, height - frameThickness * 2, depth), frameMaterial);
        rightFrame.position.x = width / 2 - frameThickness / 2;
        windowGroup.add(rightFrame);

        const glassPane = new THREE.Mesh(new THREE.BoxGeometry(width - frameThickness * 2, height - frameThickness * 2, depth * 0.2), glassMaterial);
        windowGroup.add(glassPane);
        
        return windowGroup;
    };

    const existingObjectIds = group.children.map(child => child.userData.id);
    const stateObjectIds = objects.map(obj => obj.id);

    // 1. Remove objects from scene that are no longer in state
    existingObjectIds.forEach(id => {
      if (!stateObjectIds.includes(id)) {
        const objectToRemove = group.children.find(child => child.userData.id === id);
        if (objectToRemove) {
          disposeObject3D(objectToRemove);
          group.remove(objectToRemove);
        }
      }
    });

    // 2. Add/update objects in the scene based on state
    objects.forEach(obj => {
      let object3d = group.children.find(child => child.userData.id === obj.id);
      const { width, height, depth } = obj.dimensions;

      let needsRecreation = !object3d;
      if (object3d) {
          const old = object3d.userData;
          const dimensionsChanged = old.dimensions?.width !== width || old.dimensions?.height !== height || old.dimensions?.depth !== depth;
          if (old.type !== obj.type) {
              needsRecreation = true;
          } else if (dimensionsChanged && (obj.type === 'door' || obj.type === 'window')) {
              needsRecreation = true;
          }
      }

      if (needsRecreation && object3d) {
          disposeObject3D(object3d);
          group.remove(object3d);
          object3d = undefined;
      }
      
      if (!object3d) {
        switch (obj.type) {
            case 'door': object3d = createDoorModel(obj); break;
            case 'window': object3d = createWindowModel(obj); break;
            case 'opening':
                object3d = new THREE.Mesh(
                    new THREE.BoxGeometry(width, height, depth),
                    // Invisible material that can still be raycasted for selection
                    new THREE.MeshStandardMaterial({ transparent: true, opacity: 0 })
                );
                break;
            case 'sphere':
                object3d = new THREE.Mesh(
                    new THREE.SphereGeometry(width / 2, 32, 16),
                    new THREE.MeshStandardMaterial({ color: obj.color || '#ffff00', roughness: 0.2, metalness: 0.5 })
                );
                break;
            case 'wall':
            default:
                object3d = new THREE.Mesh(
                    new THREE.BoxGeometry(width, height, depth),
                    new THREE.MeshStandardMaterial({ color: 0xaaaaaa, roughness: 0.8, metalness: 0.1 })
                );
                break;
        }
        group.add(object3d);
      } else {
        // Handle updates for objects that don't need full recreation
        if (obj.type === 'sphere') {
            const mesh = object3d as THREE.Mesh;
            if (mesh.geometry.parameters.radius !== width / 2) {
                mesh.geometry.dispose();
                mesh.geometry = new THREE.SphereGeometry(width / 2, 32, 16);
            }
            const material = mesh.material as THREE.MeshStandardMaterial;
            const newColor = new THREE.Color(obj.color || '#ffff00');
            if (!material.color.equals(newColor)) material.color.set(newColor);
        } else if (obj.type === 'wall' || obj.type === 'opening') {
            const mesh = object3d as THREE.Mesh;
            const geomParams = mesh.geometry.parameters;
            if (geomParams.width !== width || geomParams.height !== height || geomParams.depth !== depth) {
                mesh.geometry.dispose();
                mesh.geometry = new THREE.BoxGeometry(width, height, depth);
            }
        }
      }

      // Sync common properties
      object3d.userData = { id: obj.id, type: obj.type, dimensions: { ...obj.dimensions } };
      object3d.position.copy(obj.position);
      object3d.rotation.copy(obj.rotation);
    });
  }, [objects]);

  // Effect to handle selection highlighting and transform controls
  useEffect(() => {
    const selectionBox = selectionBoxRef.current;
    const transformControls = transformControlsRef.current;
    const group = objectsGroupRef.current;
    if (!selectionBox || !group || !transformControls) return;

    transformControls.detach();
    selectionBox.visible = false;
    
    if (!selectedObjectId) {
        setTransformMode(null);
        setIsPropertiesPanelOpen(false);
    }

    if (selectedObjectId) {
      const selectedMesh = group.children.find(child => child.userData.id === selectedObjectId);
      if (selectedMesh) {
        selectionBox.setFromObject(selectedMesh);
        selectionBox.visible = true;

        if (transformMode && !controlsRef.current?.isLocked) {
            transformControls.attach(selectedMesh);
            transformControls.setMode(transformMode);
        }
      }
    }
  }, [selectedObjectId, objects, transformMode]);


  const handleAddObject = (type: SceneObject['type']) => {
    let newObject: SceneObject;
    const commonProps = {
        id: `obj_${Date.now()}`,
        type,
        position: new THREE.Vector3(0, 0, 0),
        rotation: new THREE.Euler(0, 0, 0),
    };

    switch(type) {
        case 'door':
        case 'opening':
            newObject = {
                ...commonProps,
                position: new THREE.Vector3(0, -heightRef.current / 2 + 1.0, 0),
                dimensions: { width: 0.9, height: 2.0, depth: 0.15 }
            };
            break;
        case 'window':
            newObject = {
                ...commonProps,
                position: new THREE.Vector3(0, 0, 0),
                dimensions: { width: 1.5, height: 1.0, depth: 0.15 }
            };
            break;
        case 'wall':
            newObject = {
                ...commonProps,
                position: new THREE.Vector3(0, 0, 0),
                dimensions: { width: 2, height: heightRef.current, depth: 0.1 }
            };
            break;
        case 'sphere':
            newObject = {
                ...commonProps,
                type: 'sphere',
                position: new THREE.Vector3(0, -heightRef.current / 2 + 0.25, 0),
                dimensions: { width: 0.5, height: 0.5, depth: 0.5 },
                color: '#ffff00',
            };
            break;
    }
    
    setObjects(prev => [...prev, newObject]);
    setSelectedObjectId(newObject.id);
    setTransformMode('translate');
    if (type !== 'sphere') {
        setIsPropertiesPanelOpen(true);
    } else {
        setIsPropertiesPanelOpen(false);
    }
  };

  const handleUpdateSelectedObject = (prop: 'position' | 'rotation' | 'dimensions' | 'color', axis: 'x' | 'y' | 'z' | 'width' | 'height' | 'depth' | 'color', value: string) => {
    if (!selectedObjectId) return;
    const numericValue = parseFloat(value) || 0;

    setObjects(prev => prev.map(obj => {
      if (obj.id === selectedObjectId) {
        const updatedObj = { ...obj };
        if (prop === 'position' || prop === 'rotation') {
            updatedObj[prop] = obj[prop].clone();
            if (prop === 'rotation') {
              (updatedObj[prop] as any)[axis as 'x' | 'y' | 'z'] = THREE.MathUtils.degToRad(numericValue);
            } else {
              (updatedObj[prop] as any)[axis as 'x' | 'y' | 'z'] = numericValue;
            }
        } else if (prop === 'dimensions') {
            const newDimensions = { ...obj.dimensions, [axis]: numericValue };
            if (updatedObj.type === 'sphere') {
                newDimensions.width = numericValue;
                newDimensions.height = numericValue;
                newDimensions.depth = numericValue;
            }
            updatedObj.dimensions = newDimensions;
        } else if (prop === 'color') {
            updatedObj.color = value;
        }
        return updatedObj;
      }
      return obj;
    }));
  };
  
  const handleSetTransformMode = (mode: 'translate' | 'rotate') => {
    setTransformMode(prev => (prev === mode ? null : mode));
  };
  
  const handleSaveDimensions = () => {
    try {
      window.localStorage.setItem('roomDimensions', JSON.stringify(roomDimensions));
      alert('Размеры комнаты сохранены!');
    } catch (error) {
      console.error("Error saving room dimensions to localStorage:", error);
      alert('Не удалось сохранить размеры.');
    }
  };

  const sceneDataJson = useMemo(() => {
    const replacer = (key: string, value: any) => {
        if (value instanceof THREE.Euler) {
            return { _x: value.x, _y: value.y, _z: value.z, };
        }
        return value;
    };
    return JSON.stringify({ roomDimensions, objects }, replacer, 2);
  }, [objects, roomDimensions]);

  const handleCopyData = () => {
    navigator.clipboard.writeText(sceneDataJson).then(() => {
        setCopyButtonText('Скопировано!');
        setTimeout(() => setCopyButtonText('Копировать'), 2000);
    }).catch(err => {
        console.error('Failed to copy text: ', err);
        alert('Не удалось скопировать данные.');
    });
  };

  const getSelectedObjectTitle = () => {
    if (!selectedObject) return '';
    switch(selectedObject.type) {
        case 'door': return 'Дверь';
        case 'window': return 'Окно';
        case 'wall': return 'Стена';
        case 'sphere': return 'Шарик';
        case 'opening': return 'Проем';
        default: return 'Объект';
    }
  }

  return (
    <div ref={mountRef} className="w-full h-full relative" tabIndex={-1}>
      {instructionsVisible && (
        <div 
          className="absolute inset-0 bg-black bg-opacity-60 flex flex-col items-center justify-center text-white text-center p-4 cursor-pointer"
          onClick={() => controlsRef.current?.lock()}
        >
          <h1 className="text-4xl font-bold mb-4">Нажмите, чтобы исследовать</h1>
          <p className="text-lg">Используйте W, A, S, D для передвижения</p>
          <p className="text-lg">Используйте Q для подъема, E для спуска</p>
          <p className="text-lg">Двигайте мышью, чтобы осмотреться</p>
          <p className="text-lg mt-4">Нажмите TAB или Ё, чтобы освободить курсор для редактирования</p>
          <p className="text-lg mt-2">Удерживайте SHIFT и кликайте, чтобы добавлять шары</p>
           <p className="text-sm mt-2">Нажмите `Delete` или `Backspace` для удаления выбранного объекта</p>
        </div>
      )}

      {/* --- UI Panels --- */}
      <div className="absolute top-4 left-4 pointer-events-auto z-10">
        <div className="flex items-center gap-2">
            <button
              onClick={() => setIsAiPanelVisible(v => !v)}
              className="bg-purple-700 bg-opacity-80 hover:bg-opacity-100 text-white font-bold py-2 px-4 rounded transition-colors"
              title="Показать/Скрыть чат с ИИ"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 8h2a2 2 0 012 2v6a2 2 0 01-2 2h-2v4l-4-4H9a2 2 0 01-2-2V10a2 2 0 012-2h8z" /></svg>
            </button>
            <button 
                onClick={() => setIsDataPanelVisible(v => !v)}
                className="bg-gray-900 bg-opacity-70 hover:bg-opacity-90 text-white font-bold py-2 px-4 rounded transition-colors"
            >
                {isDataPanelVisible ? 'Скрыть данные' : 'Показать данные'}
            </button>
        </div>
      </div>

      <AiChatPanel
        isVisible={isAiPanelVisible}
        objects={objects}
        setObjects={setObjects}
        roomDimensions={roomDimensions}
        setRoomDimensions={setRoomDimensions}
        cameraAngleRef={cameraAngleRef}
      />


      {isDataPanelVisible && (
        <div className="absolute top-16 left-4 bg-gray-900 bg-opacity-80 text-white p-4 rounded-lg space-y-2 pointer-events-auto w-80 h-[calc(100vh-10rem)] flex flex-col z-10" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-1">
                <h2 className="text-lg font-bold">Данные сцены</h2>
                <button
                    onClick={handleCopyData}
                    className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-1 px-3 rounded text-sm transition-colors"
                >
                    {copyButtonText}
                </button>
            </div>
            <p className="text-xs text-gray-400">Скопируйте этот текст для сохранения изменений в коде.</p>
            <textarea
                readOnly
                className="w-full flex-grow bg-gray-800 text-gray-200 font-mono text-xs p-2 rounded border border-gray-600 resize-none mt-2"
                value={sceneDataJson}
            />
        </div>
      )}

      {/* --- Right side UI Panels --- */}
      <div className="absolute top-4 right-4 flex flex-col items-end gap-4 pointer-events-none z-10">
          {/* Dimensions Panel */}
          <div className="bg-gray-900 bg-opacity-70 text-white p-4 rounded-lg space-y-2 pointer-events-auto" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold text-center">Внутренние размеры (м)</h2>
            <div className="flex items-center justify-between">
              <label htmlFor="width" className="mr-2">Ширина:</label>
              <input type="number" id="width" value={roomDimensions.width} onChange={(e) => setRoomDimensions(d => ({ ...d, width: e.target.value }))} className="bg-gray-700 w-24 p-1 rounded" min="0" />
            </div>
            <div className="flex items-center justify-between">
              <label htmlFor="height" className="mr-2">Высота:</label>
              <input type="number" id="height" value={roomDimensions.height} onChange={(e) => setRoomDimensions(d => ({ ...d, height: e.target.value }))} className="bg-gray-700 w-24 p-1 rounded" min="1" />
            </div>
            <div className="flex items-center justify-between">
              <label htmlFor="depth" className="mr-2">Длина:</label>
              <input type="number"id="depth" value={roomDimensions.depth} onChange={(e) => setRoomDimensions(d => ({ ...d, depth: e.target.value }))} className="bg-gray-700 w-24 p-1 rounded" min="0" />
            </div>
            <button 
              onClick={handleSaveDimensions} 
              className="w-full mt-2 bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-4 rounded transition-colors"
            >
              Сохранить
            </button>
          </div>

          {/* Compass */}
          <div className="w-32 h-32 flex items-center justify-center relative pointer-events-auto">
              {/* Static Pointer */}
              <div className="absolute top-0 w-0 h-0 
                  border-l-8 border-l-transparent
                  border-r-8 border-r-transparent
                  border-b-12 border-b-red-500 z-20"
                  style={{ transform: 'translateY(-6px)' }}
              ></div>
              
              {/* Rotating Compass Rose */}
              <div 
                ref={compassRef}
                className="w-full h-full bg-gray-900 bg-opacity-80 rounded-full flex items-center justify-center text-white font-bold text-lg shadow-lg relative"
              >
                {/* Cardinal Directions */}
                <span className="absolute top-1 text-red-500">N</span>
                <span className="absolute bottom-1">S</span>
                <span className="absolute left-3.5">W</span>
                <span className="absolute right-3.5">E</span>

                {/* Degree Markings */}
                {Array.from({ length: 12 }).map((_, i) => {
                  const angle = i * 30;
                  const isCardinal = angle % 90 === 0;
                  return (
                    <div
                      key={i}
                      className="absolute w-full h-full"
                      style={{ transform: `rotate(${angle}deg)` }}
                    >
                      <div className={`absolute top-0 left-1/2 w-0.5 ${isCardinal ? 'h-4 bg-white' : 'h-2 bg-gray-400'}`}
                           style={{ transform: 'translateX(-50%)' }}
                      ></div>
                    </div>
                  );
                })}
              </div>
              
              {/* Angle Display */}
              <div className="absolute -bottom-5 bg-gray-900 bg-opacity-80 text-white px-2 py-0.5 rounded text-sm font-mono">
                  <span ref={angleDisplayRef}>0°</span>
              </div>
          </div>
      </div>
      
      <div className="absolute bottom-4 right-4 flex flex-col-reverse md:flex-row gap-4 pointer-events-none">
        {/* Object controls panel */}
        {selectedObject && isPropertiesPanelOpen && (
          <div className="bg-gray-900 bg-opacity-70 text-white p-4 rounded-lg space-y-2 pointer-events-auto w-64" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold text-center capitalize">{getSelectedObjectTitle()}</h2>
            
            <div className="flex justify-around items-center pt-2">
                <button onClick={() => handleSetTransformMode('translate')} className={`px-4 py-2 rounded font-semibold transition-colors ${transformMode === 'translate' ? 'bg-blue-500' : 'bg-gray-600 hover:bg-gray-500'}`}>
                    Переместить
                </button>
                {selectedObject.type !== 'sphere' &&
                  <button onClick={() => handleSetTransformMode('rotate')} className={`px-4 py-2 rounded font-semibold transition-colors ${transformMode === 'rotate' ? 'bg-blue-500' : 'bg-gray-600 hover:bg-gray-500'}`}>
                      Повернуть
                  </button>
                }
            </div>

            {selectedObject.type === 'sphere' ? (
              <>
                <h3 className="font-semibold mt-2 text-sm">Диаметр (м)</h3>
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="dimW" className="w-12">Диаметр:</label>
                  <input type="number" id="dimW" value={selectedObject.dimensions.width.toFixed(2)} onChange={e => handleUpdateSelectedObject('dimensions', 'width', e.target.value)} className="bg-gray-700 w-28 p-1 rounded" step="0.1"/>
                </div>

                <h3 className="font-semibold mt-2 text-sm">Цвет</h3>
                <div className="grid grid-cols-6 gap-2 mt-1">
                    {PRESET_COLORS.map(color => (
                        <button
                            key={color}
                            onClick={() => handleUpdateSelectedObject('color', 'color', color)}
                            className={`w-8 h-8 rounded-full border-2 ${selectedObject.color === color ? 'border-white' : 'border-transparent'}`}
                            style={{ backgroundColor: color }}
                            title={color}
                        />
                    ))}
                </div>
              </>
            ) : (
              <>
                <h3 className="font-semibold mt-2 text-sm">Поворот (°‎)</h3>
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="rotY" className="w-4">Y:</label>
                  <input type="number" id="rotY" value={THREE.MathUtils.radToDeg(selectedObject.rotation.y).toFixed(0)} onChange={e => handleUpdateSelectedObject('rotation', 'y', e.target.value)} className="bg-gray-700 w-40 p-1 rounded" />
                </div>

                <h3 className="font-semibold mt-2 text-sm">Размеры (м)</h3>
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="dimW" className="w-12">Ширина:</label>
                  <input type="number" id="dimW" value={selectedObject.dimensions.width.toFixed(2)} onChange={e => handleUpdateSelectedObject('dimensions', 'width', e.target.value)} className="bg-gray-700 w-28 p-1 rounded" step="0.1"/>
                </div>
                 <div className="flex items-center justify-between text-sm">
                  <label htmlFor="dimH" className="w-12">Высота:</label>
                  <input type="number" id="dimH" value={selectedObject.dimensions.height.toFixed(2)} onChange={e => handleUpdateSelectedObject('dimensions', 'height', e.target.value)} className="bg-gray-700 w-28 p-1 rounded" step="0.1"/>
                </div>
                 <div className="flex items-center justify-between text-sm">
                  <label htmlFor="dimD" className="w-12">Толщина:</label>
                  <input type="number" id="dimD" value={selectedObject.dimensions.depth.toFixed(2)} onChange={e => handleUpdateSelectedObject('dimensions', 'depth', e.target.value)} className="bg-gray-700 w-28 p-1 rounded" step="0.1"/>
                </div>
              </>
            )}

            <button onClick={handleRemoveSelected} className="w-full mt-3 bg-red-600 hover:bg-red-700 text-white font-bold py-2 px-4 rounded">
              Удалить
            </button>
          </div>
        )}

        {/* Add objects panel */}
        <div className="bg-gray-900 bg-opacity-70 text-white p-4 rounded-lg space-y-2 pointer-events-auto" onClick={(e) => e.stopPropagation()}>
          <h2 className="text-lg font-bold text-center">Добавить</h2>
          <div className="flex justify-around gap-2 mt-2">
            <button onClick={() => handleAddObject('door')} className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded">
              Дверь
            </button>
            <button onClick={() => handleAddObject('window')} className="bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-4 rounded">
              Окно
            </button>
            <button onClick={() => handleAddObject('wall')} className="bg-gray-600 hover:bg-gray-700 text-white font-bold py-2 px-4 rounded">
              Стена
            </button>
             <button onClick={() => handleAddObject('sphere')} className="bg-yellow-600 hover:bg-yellow-700 text-white font-bold py-2 px-4 rounded">
              Шарик
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ThreeScene;