import * as ImagePicker from 'expo-image-picker';
import { PickedVideo } from './api';

/** Opens the camera roll for videos. Returns [] if the person cancels. */
export async function pickVideos(limit: number): Promise<PickedVideo[]> {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['videos'],
    allowsMultipleSelection: true,
    selectionLimit: limit,
    quality: 1,
  });
  if (res.canceled) return [];
  return res.assets.slice(0, limit).map((a, i) => {
    const ext = (a.fileName?.split('.').pop() || a.mimeType?.split('/').pop() || 'mp4').toLowerCase().replace('quicktime', 'mov');
    return {
      uri: a.uri,
      name: a.fileName || `clip_${i + 1}.${ext}`,
      type: a.mimeType || (ext === 'mov' ? 'video/quicktime' : 'video/mp4'),
    };
  });
}
