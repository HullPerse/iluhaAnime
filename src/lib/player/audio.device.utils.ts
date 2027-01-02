import { invokeValidated } from "@/lib/core/system/invoke.utils";
import { AudioDeviceListSchema } from "@/schemas/player.schema";

export async function readAudioDevices() {
  return invokeValidated("player_audio_devices", AudioDeviceListSchema);
}
