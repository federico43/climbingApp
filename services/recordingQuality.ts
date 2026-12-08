import type { VideoCodec } from "expo-camera"
import { Platform } from "react-native"

// How big recorded clips are. With no bitrate set, each phone records 720p
// at its own default: about 13 Mbps on iPhone (Expo's test: a 1-minute
// 720p clip was 97 MB, 9.2 MB at 1 Mbps), which is what made clips slow to
// open for the coach and slow to upload. Recorded at these rates instead:
//  - an athlete's clip: about 19 MB a minute, sharp enough to see feet and
//    body position on a 720p frame;
//  - the coach's feedback bubble (a small face in a corner): about 7.5 MB a
//    minute.
// If clips look soft on a real phone, raise ATHLETE_CLIP_BITRATE (3-4 Mbps).
export const ATHLETE_CLIP_BITRATE = 2_500_000
export const COACH_BUBBLE_BITRATE = 1_000_000

// iOS only applies CameraView's videoBitrate when recordAsync names a codec
// (expo-camera sets the bitrate together with it). H.264 so every phone,
// Android included, can play the clip. Android ignores this option and uses
// the bitrate on its own.
export const RECORDING_CODEC: VideoCodec | undefined = Platform.OS === "ios" ? "avc1" : undefined
