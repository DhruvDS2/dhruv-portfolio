import { useThree } from "@react-three/fiber"
import { useEffect } from "react"
import type { OrthographicCamera } from "three"

export function CameraRig({ reducedMotion: _reducedMotion }: { reducedMotion: boolean }) {
  const { camera } = useThree()
  useEffect(() => {
    // Isometric-ish angle: camera above and south-east of centre
    // lookAt targets midtown-to-downtown Manhattan, not just Times Square
    camera.position.set(800, 1000, 800)
    camera.lookAt(100, 80, -300)
    const ortho = camera as OrthographicCamera
    ortho.near = -20000
    ortho.far = 20000
    ortho.zoom = 0.42
    camera.updateProjectionMatrix()
  }, [camera])
  return null
}
