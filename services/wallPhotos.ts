// Wall photos: the small preview made once at upload (coach's Spray wall
// screen, and an athlete's own gym wall, docs/own-gym.md).
import { uploadPhoto } from "@/services/BoulderGraphService"
import { ImageManipulator, SaveFormat } from "expo-image-manipulator"

// Matches the size route-picker/list cards actually render at (see
// previewWidth on SprayWallViewer in workoutBlocks.tsx's RoutePickerModal).
// Shrinking here, once, at upload time is what lets those lists load a small
// file per card instead of everyone who ever opens the list downloading and
// decoding the full-resolution wall photo.
const WALL_PREVIEW_WIDTH = 600

// Best-effort: a wall still saves fine without a preview (routeImageSource
// falls back to the full photo), so a resize failure shouldn't block adding
// the wall.
export async function makeAndUploadPreview(localUri: string): Promise<string | undefined> {
  try {
    const context = ImageManipulator.manipulate(localUri)
    context.resize({ width: WALL_PREVIEW_WIDTH })
    const image = await context.renderAsync()
    const result = await image.saveAsync({ compress: 0.6, format: SaveFormat.JPEG })
    return await uploadPhoto(result.uri)
  } catch (e) {
    console.error("Could not build wall preview", e)
    return undefined
  }
}
